import { ForbiddenException, Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRedis, Redis } from '@nestjs-modules/ioredis';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import config from '../config';
import { errorCode } from '../constants/errorCode';
import { dJobStatus } from '../constants/status';
import { userType } from '../constants/user';
import { IErrorData } from '../interfaces/IErrorData';
import { IUserInfo } from '../interfaces/IUserInfo';
import { OrganisationContextService } from '../organisations/organisation-context.service';
import {
  ONLINE_THRESHOLD_SECONDS,
  actionFromMethod,
  activitySummary,
  clientMetaFromRequest,
  directedActivitySummary,
  isQuietActivityPath,
  hashToken,
  joinActivityNames,
  moduleFromPath,
  newSessionId,
  pageLimit,
  rangeBounds,
  sanitiseRecord,
} from './activity-audit.util';

@Injectable()
export class ActivityAuditService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly organisations: OrganisationContextService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  async organisationIdForUser(userId?: number | null): Promise<number | null> {
    if (userId) {
      const rows = await this.dataSource.query(
        `SELECT organisation_id FROM public.organisation_memberships
         WHERE user_id = $1 AND status = 'active' ORDER BY organisation_id LIMIT 1`,
        [userId],
      );
      if (rows[0]?.organisation_id) return Number(rows[0].organisation_id);
    }
    const orgs = await this.dataSource.query(
      `SELECT id FROM public.organisations WHERE status = 'active' ORDER BY id LIMIT 1`,
    );
    return orgs[0]?.id ? Number(orgs[0].id) : null;
  }

  createSessionId() {
    return newSessionId();
  }

  jwtExpiresAt(): Date {
    const seconds = parseFloat(String(config.JWT_EXPIRES_IN || '2592000s').replace('s', '')) || 2592000;
    return new Date(Date.now() + seconds * 1000);
  }

  async findUserByLogin(username: string): Promise<{ id: number } | null> {
    const login = String(username || '').trim();
    if (!login) return null;
    const rows = await this.dataSource.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($1) ORDER BY id LIMIT 1`,
      [login],
    );
    return rows[0]?.id ? { id: Number(rows[0].id) } : null;
  }

  async requireAdminOrganisation(user: IUserInfo): Promise<number> {
    if (+user?.type !== userType.ADMIN) throw new ForbiddenException('Administrator access required');
    return this.organisations.requireOrganisationId(user);
  }

  async userHasTrackedSession(userId: number): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM user_sessions WHERE user_id = $1 LIMIT 1`,
      [userId],
    );
    return Boolean(rows[0]);
  }

  async latestActiveSession(userId: number): Promise<string | null> {
    const rows = await this.dataSource.query(
      `SELECT id FROM user_sessions WHERE user_id = $1 AND status = 'active' AND expires_at > NOW()
       ORDER BY last_active_at DESC LIMIT 1`,
      [userId],
    );
    return rows[0]?.id || null;
  }

  async recordLoginSuccess(user: { id: number }, req: any, sessionId: string, accessToken: string, expiresAt: Date) {
    const meta = clientMetaFromRequest(req);
    const organisationId = await this.organisationIdForUser(user.id);
    await this.dataSource.query(
      `INSERT INTO user_login_history
        (organisation_id, user_id, success, ip_address, user_agent, browser, operating_system, device_type, platform)
       VALUES ($1,$2,true,$3,$4,$5,$6,$7,$8)`,
      [organisationId, user.id, meta.ipAddress, meta.userAgent, meta.browser, meta.operatingSystem, meta.deviceType, meta.platform],
    );
    await this.dataSource.query(
      `INSERT INTO user_sessions
        (id, organisation_id, user_id, token_hash, ip_address, user_agent, browser, operating_system, device_type, platform, expires_at, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active')`,
      [sessionId, organisationId, user.id, hashToken(accessToken), meta.ipAddress, meta.userAgent, meta.browser, meta.operatingSystem, meta.deviceType, meta.platform, expiresAt],
    );
    await this.touchPresence(user.id, sessionId);
    await this.recordActivity({
      organisationId, userId: user.id, sessionId, module: 'Authentication', action: 'login', summary: 'Signed in', ipAddress: meta.ipAddress,
    });
  }

  async recordLoginFailure(username: string, reason: string, req: any) {
    const meta = clientMetaFromRequest(req);
    const found = await this.findUserByLogin(username);
    const organisationId = await this.organisationIdForUser(found?.id);
    await this.dataSource.query(
      `INSERT INTO user_login_history
        (organisation_id, user_id, username, success, failure_reason, ip_address, user_agent, browser, operating_system, device_type, platform)
       VALUES ($1,$2,$3,false,$4,$5,$6,$7,$8,$9,$10)`,
      [organisationId, found?.id || null, String(username || '').slice(0, 200), reason, meta.ipAddress, meta.userAgent, meta.browser, meta.operatingSystem, meta.deviceType, meta.platform],
    );
    await this.recordSecurity({
      organisationId, userId: found?.id || null, eventType: 'failed_login', severity: 'medium',
      summary: 'Failed login attempt', ipAddress: meta.ipAddress, details: { reason, username: String(username || '').slice(0, 80) },
    });
    const recent = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM user_login_history
       WHERE success = false AND created_at > NOW() - INTERVAL '15 minutes'
         AND (ip_address = $1 OR LOWER(username) = LOWER($2))`,
      [meta.ipAddress, String(username || '')],
    );
    if (Number(recent[0]?.n || 0) >= 5) {
      await this.recordSecurity({
        organisationId, userId: found?.id || null, eventType: 'suspicious_login_failures', severity: 'high',
        summary: 'Repeated failed login attempts', ipAddress: meta.ipAddress, details: { count: recent[0].n },
      });
    }
  }

  async recordLogout(user: IUserInfo, sessionId?: string | null) {
    if (sessionId) await this.revokeSessionById(sessionId, Number(user.userId), 'logout');
    await this.recordActivity({
      organisationId: await this.organisationIdForUser(Number(user.userId)),
      userId: Number(user.userId), sessionId: sessionId || null, module: 'Authentication', action: 'logout', summary: 'Signed out',
    });
  }

  async assertSessionActive(sessionId: string, userId: number): Promise<boolean> {
    const cached = await this.redis.get(`ActivitySession:${sessionId}`).catch(() => null);
    if (cached === 'revoked') return false;
    const rows = await this.dataSource.query(
      `SELECT status, expires_at FROM user_sessions WHERE id = $1 AND user_id = $2 LIMIT 1`,
      [sessionId, userId],
    );
    const row = rows[0];
    if (!row || row.status !== 'active' || new Date(row.expires_at).getTime() <= Date.now()) {
      await this.redis.set(`ActivitySession:${sessionId}`, 'revoked', 'EX', 86400).catch(() => undefined);
      return false;
    }
    return true;
  }

  async touchPresence(userId: number, sessionId?: string | null) {
    await this.redis.set(`ActivityPresence:${userId}`, sessionId || '1', 'EX', ONLINE_THRESHOLD_SECONDS).catch(() => undefined);
    if (sessionId) {
      await this.dataSource.query(`UPDATE user_sessions SET last_active_at = NOW() WHERE id = $1 AND status = 'active'`, [sessionId]).catch(() => undefined);
    }
  }

  async heartbeat(user: IUserInfo, sessionId?: string | null) {
    await this.touchPresence(Number(user.userId), sessionId);
    return { ...errorCode.SUCCESS, data: { ok: true, thresholdSeconds: ONLINE_THRESHOLD_SECONDS } };
  }

  async recordRequest(user: IUserInfo | undefined, req: any, result: 'success' | 'denied' | 'error') {
    const path = String(req?.routerPath || req?.url || '');
    if (!path || path.includes('/activity-audit/heartbeat') || path.includes('/activity-audit/logout') || path.includes('/auth/signIn')) return;
    const meta = clientMetaFromRequest(req);
    const userId = user?.userId ? Number(user.userId) : null;
    const organisationId = await this.organisationIdForUser(userId);
    const sessionId = (user as any)?.sid || req?.user?.sid || null;
    if (userId) await this.touchPresence(userId, sessionId);
    if (path.includes('/activity-audit')) return;
    if (path.includes('/library')) return;
    if (isQuietActivityPath(path)) return;
    const method = String(req?.method || 'GET').toUpperCase();
    if (result === 'denied') {
      await this.recordSecurity({
        organisationId, userId, eventType: 'unauthorised_access', severity: 'high',
        summary: 'Unauthorised API access', ipAddress: meta.ipAddress, details: { method, path: path.slice(0, 180) },
      });
      return;
    }
    if (method === 'GET' && !/download|pdf|export|preview|zip/i.test(path)) return;
    const moduleName = moduleFromPath(path);
    const action = actionFromMethod(method, path);
    const directed = await this.directedRequestSummary(user, req, path).catch(() => null);
    await this.recordActivity({
      organisationId, userId, sessionId, module: moduleName, action,
      summary: directed?.summary || activitySummary(action, moduleName, path),
      recordType: directed?.recordType || null,
      recordId: directed?.recordId || (req?.params?.id ? String(req.params.id) : null),
      ipAddress: meta.ipAddress, result,
    });
    await this.recordAudit({
      organisationId, userId, module: moduleName, action,
      recordType: directed?.recordType || null,
      recordId: directed?.recordId || (req?.params?.id ? String(req.params.id) : null),
      result, newValues: (sanitiseRecord(req?.body) || {}) as Record<string, unknown>, ipAddress: meta.ipAddress,
    });
  }

  private requestUrl(req: any): string {
    return String(req?.url || req?.raw?.url || req?.routerPath || '').split('?')[0];
  }

  private requestId(req: any, path: string): number {
    const fromParams = Number(req?.params?.id || 0);
    if (fromParams > 0) return fromParams;
    const match = String(path || '').match(/\/(\d+)\/?$/);
    return match ? Number(match[1]) : 0;
  }

  private async userName(userId?: number | null): Promise<string> {
    const id = Number(userId || 0);
    if (!id) return '';
    const rows = await this.dataSource.query(
      `SELECT full_name, username FROM users WHERE id = $1 LIMIT 1`,
      [id],
    );
    return String(rows[0]?.full_name || rows[0]?.username || '').trim();
  }

  private async userNames(userIds: number[]): Promise<string[]> {
    const ids = [...new Set(userIds.map((id) => Number(id)).filter((id) => id > 0))];
    if (!ids.length) return [];
    const rows = await this.dataSource.query(
      `SELECT id, full_name, username FROM users WHERE id = ANY($1::int[])`,
      [ids],
    );
    const byId = new Map<number, string>(rows.map((row: any) => [Number(row.id), String(row.full_name || row.username || '').trim()]));
    return ids.map((id) => byId.get(id) || '').filter(Boolean);
  }

  private async directedRequestSummary(user: IUserInfo | undefined, req: any, routerPath: string): Promise<{ summary: string; recordType: string; recordId: string | null } | null> {
    const path = `${routerPath} ${this.requestUrl(req)}`.toLowerCase();
    const sender = String(user?.fullName || '').trim() || await this.userName(user?.userId);
    if (path.includes('/messages/send')) {
      const recipient = await this.messageRecipientLabel(user, req?.body || {});
      return {
        summary: directedActivitySummary(sender, 'sent a message to', recipient || 'Servicelink Support'),
        recordType: 'message',
        recordId: req?.body?.userTaskId ? String(req.body.userTaskId) : (req?.body?.customerId || req?.body?.staffId || req?.body?.peerStaffId ? String(req.body.customerId || req.body.staffId || req.body.peerStaffId) : null),
      };
    }
    if (
      path.includes('/user-tasks/updatereport')
      || path.includes('/user-tasks/createcustomerreports')
      || path.includes('/user-tasks/updatecustomerreports')
    ) {
      const report = await this.reportRecipient(user, req, path);
      if (!report) return null;
      return {
        summary: directedActivitySummary(sender, report.phrase, report.recipient),
        recordType: 'report',
        recordId: report.recordId,
      };
    }
    return null;
  }

  private async messageRecipientLabel(user: IUserInfo | undefined, body: any): Promise<string> {
    const type = Number(user?.type || 0);
    const names: string[] = [];
    if (type === userType.CUSTOMER) {
      names.push('Servicelink Support');
    } else if (type === userType.STAFF) {
      if (Number(body?.peerStaffId) > 0) names.push(await this.userName(Number(body.peerStaffId)));
      else names.push('Servicelink Support');
    } else if (Number(body?.staffId) > 0) {
      names.push(await this.userName(Number(body.staffId)));
    } else if (Number(body?.customerId) > 0) {
      names.push(await this.userName(Number(body.customerId)));
    } else if (Number(body?.userTaskId) > 0) {
      const task = await this.taskParties(Number(body.userTaskId));
      names.push(task?.customerName || task?.staffName || '');
    } else if (Number(body?.reportFaultId) > 0) {
      names.push(await this.faultRecipientName(Number(body.reportFaultId)));
    } else if (Number(body?.consumableDeliveryId) > 0) {
      names.push(await this.deliveryRecipientName(Number(body.consumableDeliveryId)));
    }
    const ccIds = Array.isArray(body?.ccCustomerIds) ? body.ccCustomerIds.map((id: unknown) => Number(id)).filter((id: number) => id > 0) : [];
    if (ccIds.length) names.push(...await this.userNames(ccIds));
    return joinActivityNames(names) || 'Servicelink Support';
  }

  private async reportRecipient(user: IUserInfo | undefined, req: any, path: string): Promise<{ phrase: string; recipient: string; recordId: string | null } | null> {
    const body = req?.body || {};
    const creating = path.includes('/createcustomerreports');
    const updatingCustomer = path.includes('/updatecustomerreports');
    const taskId = creating ? 0 : this.requestId(req, this.requestUrl(req));
    const task = taskId ? await this.taskParties(taskId) : null;
    const customerId = Number(body?.customerId || task?.customerId || 0);
    const staffId = Number(body?.staffId || task?.staffId || 0);
    const customerName = String(body?.customerName || '').trim()
      || task?.customerName
      || await this.userName(customerId);
    const staffName = task?.staffName || await this.userName(staffId);
    const senderId = Number(user?.userId || 0);
    let recipient = customerName;
    if (customerId && customerId === senderId) recipient = 'Servicelink';
    else if (!recipient && staffId && staffId !== senderId) recipient = staffName;
    if (!recipient) recipient = String(body?.siteName || task?.siteName || task?.taskName || '').trim();
    if (!recipient) return null;
    const draft = Number(body?.status) === dJobStatus.INPROGRESS && (creating || updatingCustomer);
    const phrase = draft
      ? 'saved a draft report for'
      : creating
        ? 'sent a report to'
        : 'uploaded a report for';
    return { phrase, recipient, recordId: taskId ? String(taskId) : null };
  }

  private async taskParties(taskId: number): Promise<{ customerId: number; staffId: number; customerName: string; staffName: string; taskName: string; siteName: string } | null> {
    if (!taskId) return null;
    const rows = await this.dataSource.query(
      `SELECT ut.customer_id, ut.staff_id, ut.customer_name, ut.task_name, ut.site_name,
              customer.full_name AS customer_user_name, staff.full_name AS staff_name
       FROM user_tasks ut
       LEFT JOIN users customer ON customer.id = ut.customer_id
       LEFT JOIN users staff ON staff.id = ut.staff_id
       WHERE ut.id = $1
       LIMIT 1`,
      [taskId],
    );
    if (!rows[0]) return null;
    return {
      customerId: Number(rows[0].customer_id || 0),
      staffId: Number(rows[0].staff_id || 0),
      customerName: String(rows[0].customer_user_name || rows[0].customer_name || '').trim(),
      staffName: String(rows[0].staff_name || '').trim(),
      taskName: String(rows[0].task_name || '').trim(),
      siteName: String(rows[0].site_name || '').trim(),
    };
  }

  private async faultRecipientName(faultId: number): Promise<string> {
    const rows = await this.dataSource.query(
      `SELECT f.customer_id, f.customer_name, f.created_by, creator.type AS creator_type, creator.full_name AS creator_name, customer.full_name AS customer_user_name
       FROM report_faults f
       LEFT JOIN users creator ON creator.id = f.created_by
       LEFT JOIN users customer ON customer.id = f.customer_id
       WHERE f.id = $1
       LIMIT 1`,
      [faultId],
    );
    if (!rows[0]) return '';
    if (Number(rows[0].creator_type) === userType.STAFF) return String(rows[0].creator_name || '').trim();
    return String(rows[0].customer_user_name || rows[0].customer_name || '').trim();
  }

  private async deliveryRecipientName(deliveryId: number): Promise<string> {
    const rows = await this.dataSource.query(
      `SELECT d.customer_id, d.customer_name, u.full_name
       FROM consumable_deliveries d
       LEFT JOIN users u ON u.id = d.customer_id
       WHERE d.id = $1 AND d.deleted_at IS NULL
       LIMIT 1`,
      [deliveryId],
    );
    return String(rows[0]?.full_name || rows[0]?.customer_name || '').trim();
  }

  async recordLibraryEvent(organisationId: number, userId: number, action: string, itemId: number | null, details: Record<string, unknown>) {
    await this.recordActivity({
      organisationId, userId, module: 'Library', action, summary: activitySummary(action, 'Library'),
      recordId: itemId != null ? String(itemId) : null,
    });
    await this.recordAudit({
      organisationId, userId, module: 'Library', action, recordId: itemId != null ? String(itemId) : null, newValues: (sanitiseRecord(details) || {}) as Record<string, unknown>,
    });
  }

  async recordActivity(row: {
    organisationId?: number | null; userId?: number | null; sessionId?: string | null; module: string; action: string;
    recordType?: string | null; recordId?: string | null; summary?: string | null; ipAddress?: string | null; result?: string;
  }) {
    if (!row.organisationId && row.userId) row.organisationId = await this.organisationIdForUser(row.userId);
    await this.dataSource.query(
      `INSERT INTO user_activity_logs
        (organisation_id, user_id, session_id, module, action, record_type, record_id, summary, ip_address, result)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [row.organisationId || null, row.userId || null, row.sessionId || null, row.module, row.action, row.recordType || null, row.recordId || null, row.summary || null, row.ipAddress || null, row.result || 'success'],
    ).catch(() => undefined);
  }

  async recordAudit(row: {
    organisationId?: number | null; userId?: number | null; module: string; action: string; recordType?: string | null;
    recordId?: string | null; previousValues?: Record<string, unknown>; newValues?: Record<string, unknown>; result?: string; ipAddress?: string | null;
  }) {
    if (!row.organisationId && row.userId) row.organisationId = await this.organisationIdForUser(row.userId);
    await this.dataSource.query(
      `INSERT INTO audit_logs
        (organisation_id, user_id, module, action, record_type, record_id, previous_values, new_values, result, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10)`,
      [row.organisationId || null, row.userId || null, row.module, row.action, row.recordType || null, row.recordId || null,
        row.previousValues ? JSON.stringify(row.previousValues) : null, row.newValues ? JSON.stringify(row.newValues) : null, row.result || 'success', row.ipAddress || null],
    ).catch(() => undefined);
  }

  async recordSecurity(row: {
    organisationId?: number | null; userId?: number | null; eventType: string; severity: string; summary: string;
    ipAddress?: string | null; details?: Record<string, unknown>;
  }) {
    if (!row.organisationId && row.userId) row.organisationId = await this.organisationIdForUser(row.userId);
    if (!row.organisationId) row.organisationId = await this.organisationIdForUser(null);
    await this.dataSource.query(
      `INSERT INTO security_events
        (organisation_id, user_id, event_type, severity, summary, ip_address, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
      [row.organisationId || null, row.userId || null, row.eventType, row.severity, row.summary, row.ipAddress || null, JSON.stringify(sanitiseRecord(row.details) || {})],
    ).catch(() => undefined);
  }

  async revokeSessionById(sessionId: string, userId: number, reason: string) {
    await this.dataSource.query(
      `UPDATE user_sessions SET status = 'revoked', revoked_at = NOW(), revoked_reason = $3
       WHERE id = $1 AND user_id = $2 AND status = 'active'`,
      [sessionId, userId, reason],
    );
    await this.redis.set(`ActivitySession:${sessionId}`, 'revoked', 'EX', 86400).catch(() => undefined);
    await this.redis.del(`ActivityPresence:${userId}`).catch(() => undefined);
  }
}
