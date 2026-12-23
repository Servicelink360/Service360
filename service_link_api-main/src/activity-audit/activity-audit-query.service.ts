import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRedis, Redis } from '@nestjs-modules/ioredis';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { errorCode } from '../constants/errorCode';
import { userType } from '../constants/user';
import { IUserInfo } from '../interfaces/IUserInfo';
import { ActivityAuditService } from './activity-audit.service';
import { ONLINE_THRESHOLD_SECONDS, displayActivitySummary, displayAuditValues, pageLimit, rangeBounds } from './activity-audit.util';

const USER_SORT: Record<string, string> = {
  id: 'u.id',
  name: 'u.full_name',
  type: `CASE u.type WHEN 3 THEN 'Admin' WHEN 2 THEN 'Staff' WHEN 1 THEN 'Customer' ELSE 'User' END`,
  lastLogin: 'u.last_login',
  lastActive: 'last_active',
  lastActivity: `COALESCE(act.summary, '')`,
  logins: 'login_count',
  activity: 'activity_count',
  status: `CASE WHEN GREATEST(sess.last_seen, act.last_activity) > NOW() - ($2::int * INTERVAL '1 second') THEN 'Recently active' ELSE 'Inactive' END`,
};

@Injectable()
export class ActivityAuditQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: ActivityAuditService,
    @InjectRedis() private readonly redis: Redis,
  ) {}

  private recordHref(moduleName: string, recordId?: string | null) {
    const id = String(recordId || '').trim();
    if (!id) return null;
    if (moduleName === 'Reports' && /^\d+$/.test(id)) return `/new-reports?reportId=${id}`;
    if (moduleName === 'Library') return '/library';
    if (moduleName === 'Tasks') return '/schedule-tasks';
    if (moduleName === 'Messages') return '/messages';
    return null;
  }

  private presentActivity(row: any) {
    const recordName = String(row.record_name || '').trim() || null;
    return {
      id: row.id,
      userId: row.user_id || null,
      userName: row.full_name || null,
      userType: row.type != null ? this.typeLabel(row.type) : null,
      module: row.module,
      action: row.action,
      summary: displayActivitySummary(row.summary, row.action, row.module),
      result: row.result,
      createdAt: row.created_at,
      created_at: row.created_at,
      recordId: row.record_id || null,
      record_id: row.record_id || null,
      recordName,
      record_name: recordName,
      recordHref: this.recordHref(row.module, row.record_id),
      previousValues: row.previous_values ? displayAuditValues(row.previous_values) : null,
      newValues: row.new_values ? displayAuditValues(row.new_values) : null,
    };
  }

  private recordNameSql(auditAlias = 'aud') {
    return `COALESCE(
      NULLIF(li.name, ''),
      NULLIF(ut.task_name, ''),
      NULLIF(${auditAlias}.new_values->>'name', ''),
      NULLIF(${auditAlias}.new_values->>'to', ''),
      NULLIF(${auditAlias}.previous_values->>'name', ''),
      NULLIF(${auditAlias}.previous_values->>'from', '')
    )`;
  }

  private activityFromSql() {
    return `
      FROM user_activity_logs a
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN library_items li ON a.module = 'Library' AND li.organisation_id = a.organisation_id AND li.id::text = a.record_id
      LEFT JOIN user_tasks ut ON a.module IN ('Tasks', 'Reports') AND ut.id::text = a.record_id
      LEFT JOIN LATERAL (
        SELECT previous_values, new_values
        FROM audit_logs al
        WHERE al.organisation_id = a.organisation_id
          AND al.user_id IS NOT DISTINCT FROM a.user_id
          AND al.module = a.module
          AND al.action = a.action
          AND (a.record_id IS NULL OR al.record_id IS NOT DISTINCT FROM a.record_id)
          AND al.created_at BETWEEN a.created_at - INTERVAL '8 seconds' AND a.created_at + INTERVAL '8 seconds'
        ORDER BY ABS(EXTRACT(EPOCH FROM (al.created_at - a.created_at)))
        LIMIT 1
      ) aud ON true`;
  }

  private typeLabel(type: number) {
    if (+type === userType.ADMIN) return 'Admin';
    if (+type === userType.STAFF) return 'Staff';
    if (+type === userType.CUSTOMER) return 'Customer';
    return 'User';
  }

  private async settings(organisationId: number) {
    await this.dataSource.query(
      `INSERT INTO activity_audit_settings (organisation_id) VALUES ($1) ON CONFLICT (organisation_id) DO NOTHING`,
      [organisationId],
    );
    const rows = await this.dataSource.query(`SELECT * FROM activity_audit_settings WHERE organisation_id = $1`, [organisationId]);
    return rows[0];
  }

  async overview(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const { from, to } = rangeBounds(query, settings.timezone || 'Australia/Sydney');
    const threshold = Number(settings.online_threshold_seconds || ONLINE_THRESHOLD_SECONDS);
    const recentLimit = Math.min(100, Math.max(24, Number(query.recentLimit) || 24));
    const [users, today, week, month, sessions, logins, events, byType, byModule, trends, recent, recentTotal] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n
         FROM users u
         WHERE u.status != 4
           AND EXISTS (
             SELECT 1 FROM organisation_memberships m
             WHERE m.user_id = u.id AND m.organisation_id = $1 AND m.status = 'active'
           )`,
        [organisationId],
      ),
      this.dataSource.query(
        `SELECT COUNT(DISTINCT user_id)::int AS n FROM user_activity_logs
         WHERE organisation_id = $1 AND created_at >= date_trunc('day', NOW())`,
        [organisationId],
      ),
      this.dataSource.query(
        `SELECT COUNT(DISTINCT user_id)::int AS n FROM user_activity_logs
         WHERE organisation_id = $1 AND created_at >= NOW() - INTERVAL '7 days'`,
        [organisationId],
      ),
      this.dataSource.query(
        `SELECT COUNT(DISTINCT user_id)::int AS n FROM user_activity_logs
         WHERE organisation_id = $1 AND created_at >= date_trunc('month', NOW())`,
        [organisationId],
      ),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM user_sessions
         WHERE organisation_id = $1 AND status = 'active' AND expires_at > NOW()`,
        [organisationId],
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*) FILTER (WHERE success)::int AS successful,
           COUNT(*) FILTER (WHERE NOT success)::int AS failed
         FROM user_login_history
         WHERE organisation_id = $1 AND created_at BETWEEN $2 AND $3`,
        [organisationId, from, to],
      ),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM user_activity_logs
         WHERE organisation_id = $1 AND created_at BETWEEN $2 AND $3`,
        [organisationId, from, to],
      ),
      this.dataSource.query(
        `SELECT u.type, COUNT(*)::int AS n
         FROM user_activity_logs a JOIN users u ON u.id = a.user_id
         WHERE a.organisation_id = $1 AND a.created_at BETWEEN $2 AND $3
         GROUP BY u.type`,
        [organisationId, from, to],
      ),
      this.dataSource.query(
        `SELECT module, COUNT(*)::int AS n FROM user_activity_logs
         WHERE organisation_id = $1 AND created_at BETWEEN $2 AND $3
         GROUP BY module ORDER BY n DESC LIMIT 8`,
        [organisationId, from, to],
      ),
      this.dataSource.query(
        `SELECT to_char(created_at AT TIME ZONE $4, 'YYYY-MM-DD') AS day,
                COUNT(*)::int AS n
         FROM user_activity_logs
         WHERE organisation_id = $1 AND created_at BETWEEN $2 AND $3
         GROUP BY 1 ORDER BY 1`,
        [organisationId, from, to, settings.timezone || 'Australia/Sydney'],
      ),
      this.dataSource.query(
        `SELECT a.id, a.user_id, a.module, a.action, a.summary, a.result, a.created_at, a.record_id, u.full_name, u.type,
                li.name AS record_name
         FROM user_activity_logs a
         LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN library_items li ON a.module = 'Library' AND li.organisation_id = a.organisation_id AND li.id::text = a.record_id
         WHERE a.organisation_id = $1
         ORDER BY a.created_at DESC LIMIT $2`,
        [organisationId, recentLimit],
      ),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM user_activity_logs WHERE organisation_id = $1`,
        [organisationId],
      ),
    ]);
    const timezone = settings.timezone || 'Australia/Sydney';
    const activityTrends = this.fillDays(from, to, timezone, trends);
    const typeCounts = { Staff: 0, Administrators: 0, Customers: 0 };
    for (const row of byType) {
      if (+row.type === userType.STAFF) typeCounts.Staff = row.n;
      else if (+row.type === userType.ADMIN) typeCounts.Administrators = row.n;
      else if (+row.type === userType.CUSTOMER) typeCounts.Customers = row.n;
    }
    const moduleTotal = Math.max(1, byModule.reduce((sum: number, row: any) => sum + Number(row.n || 0), 0));
    const mostUsedModules = byModule.map((row: any) => ({
      module: row.module,
      count: row.n,
      percent: Math.round((Number(row.n || 0) / moduleTotal) * 100),
    }));
    return {
      ...errorCode.SUCCESS,
      data: {
        timezone,
        onlineThresholdSeconds: threshold,
        totalUsers: users[0]?.n || 0,
        activeUsersToday: today[0]?.n || 0,
        activeUsersWeek: week[0]?.n || 0,
        activeUsersMonth: month[0]?.n || 0,
        activeSessions: sessions[0]?.n || 0,
        successfulLogins: logins[0]?.successful || 0,
        failedLogins: logins[0]?.failed || 0,
        activityEvents: events[0]?.n || 0,
        activityByUserType: [
          { type: 'Staff', count: typeCounts.Staff },
          { type: 'Administrators', count: typeCounts.Administrators },
          { type: 'Customers', count: typeCounts.Customers },
        ],
        activityByModule: mostUsedModules,
        mostUsedModules,
        activityTrends,
        loginTrends: activityTrends,
        recentActivity: recent.map((row: any) => ({
          id: row.id,
          userId: row.user_id,
          userName: row.full_name || 'Unknown user',
          userType: this.typeLabel(row.type),
          module: row.module,
          action: row.action,
          summary: displayActivitySummary(row.summary, row.action, row.module),
          result: row.result,
          createdAt: row.created_at,
          recordId: row.record_id || null,
          recordName: row.record_name || null,
        })),
        recentActivityHasMore: (recentTotal[0]?.n || 0) > recent.length,
      },
    };
  }

  private fillDays(from: Date, to: Date, timeZone: string, rows: Array<{ day: string; n: number }>) {
    const counts = new Map(rows.map((row) => [row.day, Number(row.n || 0)]));
    const days: Array<{ day: string; label: string; count: number }> = [];
    const cursor = new Date(from);
    cursor.setHours(12, 0, 0, 0);
    const end = new Date(to);
    end.setHours(12, 0, 0, 0);
    while (cursor <= end && days.length < 62) {
      const day = cursor.toLocaleDateString('en-CA', { timeZone });
      const label = cursor.toLocaleDateString('en-AU', { timeZone, weekday: 'short' });
      days.push({ day, label, count: counts.get(day) || 0 });
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }

  async users(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const threshold = Number(settings.online_threshold_seconds || ONLINE_THRESHOLD_SECONDS);
    const { page, limit, offset } = pageLimit(query);
    const search = String(query.search || '').trim();
    const type = query.type ? Number(query.type) : 0;
    const sort = USER_SORT[String(query.sort || '')] || 'last_active';
    const dir = String(query.dir || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const params: any[] = [organisationId, threshold];
    let where = `u.status != 4
      AND EXISTS (
        SELECT 1 FROM organisation_memberships m
        WHERE m.user_id = u.id AND m.organisation_id = $1 AND m.status = 'active'
      )`;
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR CAST(u.id AS TEXT) = $${params.length + 1})`;
      params.push(search);
    }
    if (type) {
      params.push(type);
      where += ` AND u.type = $${params.length}`;
    }
    const base = `
      FROM users u
      LEFT JOIN customers c ON c.user_id = u.id
      LEFT JOIN customer_companies cc ON cc.id = c.company_id
      LEFT JOIN organisations o ON o.id = $1
      LEFT JOIN LATERAL (
        SELECT MAX(last_active_at) AS last_seen FROM user_sessions s
        WHERE s.user_id = u.id AND s.organisation_id = $1
      ) sess ON true
      LEFT JOIN LATERAL (
        SELECT a.created_at AS last_activity, a.summary, a.action, a.module
        FROM user_activity_logs a
        WHERE a.user_id = u.id AND a.organisation_id = $1
        ORDER BY a.created_at DESC
        LIMIT 1
      ) act ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS n FROM user_login_history l
        WHERE l.user_id = u.id AND l.success = true AND l.organisation_id = $1
      ) logins ON true
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::int AS n FROM user_activity_logs a
        WHERE a.user_id = u.id AND a.organisation_id = $1
      ) acts ON true
      WHERE ${where}`;
    const countRows = await this.dataSource.query(`SELECT COUNT(*)::int AS n ${base} AND $2::int IS NOT NULL`, params);
    params.push(limit, offset);
    const rows = await this.dataSource.query(
      `SELECT u.id, u.full_name, u.type, u.email, u.last_login,
              COALESCE(cc.name, o.name) AS company,
              GREATEST(sess.last_seen, act.last_activity, u.last_login) AS last_active,
              COALESCE(logins.n, 0) AS login_count,
              COALESCE(acts.n, 0) AS activity_count,
              act.summary AS last_summary,
              act.action AS last_action,
              act.module AS last_module,
              CASE WHEN GREATEST(sess.last_seen, act.last_activity) > NOW() - ($2::int * INTERVAL '1 second') THEN 'Recently active' ELSE 'Inactive' END AS status
       ${base}
       ORDER BY ${sort} ${dir} NULLS LAST, u.id ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      ...errorCode.SUCCESS,
      data: {
        page, limit, total: countRows[0]?.n || 0, timezone: settings.timezone || 'Australia/Sydney',
        rows: rows.map((row: any) => ({
          id: row.id,
          name: row.full_name,
          email: row.email,
          type: this.typeLabel(row.type),
          typeId: row.type,
          company: row.company || '—',
          lastLogin: row.last_login,
          lastActive: row.last_active,
          loginCount: row.login_count,
          activityCount: row.activity_count,
          lastActivity: row.last_action || row.last_summary
            ? displayActivitySummary(row.last_summary, row.last_action, row.last_module)
            : null,
          lastActivityModule: row.last_module || null,
          status: row.status,
        })),
      },
    };
  }

  async exportUsers(user: IUserInfo, query: Record<string, string | undefined>) {
    const result = await this.users(user, { ...query, page: '1', limit: '100' });
    const rows = (result.data?.rows || []) as any[];
    const header = 'User ID,User name,User type,Company,Last login,Last active,Last activity,Logins,Activity,Status';
    const csv = [header, ...rows.map((row) => [row.id, row.name, row.type, row.company, row.lastLogin || '', row.lastActive || '', row.lastActivity || '', row.loginCount, row.activityCount, row.status]
      .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    return { ...errorCode.SUCCESS, data: { filename: 'user-activity.csv', csv } };
  }

  async userHistory(user: IUserInfo, userId: number, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const target = await this.dataSource.query(
      `SELECT u.id, u.full_name, u.type, u.email, u.last_login
       FROM users u
       WHERE u.id = $1
         AND EXISTS (
           SELECT 1 FROM organisation_memberships m
           WHERE m.user_id = u.id AND m.organisation_id = $2 AND m.status = 'active'
         )
       LIMIT 1`,
      [userId, organisationId],
    );
    if (!target[0]) return errorCode.NOT_FOUND;
    const { page, limit, offset } = pageLimit(query);
    const [countRows, activity, logins] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM user_activity_logs
         WHERE organisation_id = $1 AND user_id = $2
           AND COALESCE(summary, '') !~* 'mark(all)?[a-z]*(opened|unread|read)|staff-view|staff-acted'`,
        [organisationId, userId],
      ),
      this.dataSource.query(
        `SELECT a.id, a.user_id, a.module, a.action, a.summary, a.result, a.created_at, a.record_id, a.record_type,
                u.full_name, u.type,
                ${this.recordNameSql()} AS record_name,
                aud.previous_values, aud.new_values
         ${this.activityFromSql()}
         WHERE a.organisation_id = $1 AND a.user_id = $2
           AND COALESCE(a.summary, '') !~* 'mark(all)?[a-z]*(opened|unread|read)|staff-view|staff-acted'
         ORDER BY a.created_at DESC LIMIT $3 OFFSET $4`,
        [organisationId, userId, limit, offset],
      ),
      this.dataSource.query(
        `SELECT id, success, failure_reason, ip_address, browser, operating_system, device_type, platform, created_at
         FROM user_login_history WHERE user_id = $1 AND organisation_id = $2 ORDER BY created_at DESC LIMIT 20`,
        [userId, organisationId],
      ),
    ]);
    return {
      ...errorCode.SUCCESS,
      data: {
        user: { id: target[0].id, name: target[0].full_name, type: this.typeLabel(target[0].type), email: target[0].email, lastLogin: target[0].last_login },
        page, limit, total: countRows[0]?.n || 0,
        activity: activity.map((row: any) => this.presentActivity(row)),
        timezone: (await this.settings(organisationId)).timezone || 'Australia/Sydney',
        logins,
      },
    };
  }

  async logins(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const { from, to } = rangeBounds(query, settings.timezone || 'Australia/Sydney');
    const { page, limit, offset } = pageLimit(query);
    const params: any[] = [organisationId, from, to];
    let where = `l.organisation_id = $1 AND l.created_at BETWEEN $2 AND $3`;
    if (query.result === 'success') where += ` AND l.success = true`;
    if (query.result === 'failed') where += ` AND l.success = false`;
    if (query.userId) {
      params.push(Number(query.userId));
      where += ` AND l.user_id = $${params.length}`;
    }
    if (query.search) {
      params.push(`%${query.search}%`);
      where += ` AND (u.full_name ILIKE $${params.length} OR l.username ILIKE $${params.length} OR l.ip_address ILIKE $${params.length})`;
    }
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM user_login_history l LEFT JOIN users u ON u.id = l.user_id WHERE ${where}`,
      params,
    );
    params.push(limit, offset);
    const rows = await this.dataSource.query(
      `SELECT l.*, u.full_name, u.type FROM user_login_history l LEFT JOIN users u ON u.id = l.user_id
       WHERE ${where} ORDER BY l.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { ...errorCode.SUCCESS, data: { page, limit, total: countRows[0]?.n || 0, rows } };
  }

  async timeline(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const { from, to } = rangeBounds(query, settings.timezone || 'Australia/Sydney');
    const { page, limit, offset } = pageLimit(query);
    const groupWindowMinutes = Math.min(30, Math.max(1, Number(query.groupWindowMinutes) || 5));
    const params: any[] = [organisationId, from, to];
    let where = `a.organisation_id = $1 AND a.created_at BETWEEN $2 AND $3
      AND COALESCE(a.summary, '') !~* 'mark(all)?[a-z]*(opened|unread|read)|staff-view|staff-acted'`;
    if (query.userId) {
      params.push(Number(query.userId));
      where += ` AND a.user_id = $${params.length}`;
    }
    if (query.module) {
      params.push(query.module);
      where += ` AND a.module = $${params.length}`;
    }
    if (query.action) {
      params.push(query.action);
      where += ` AND a.action = $${params.length}`;
    }
    if (query.search) {
      params.push(`%${String(query.search).trim()}%`);
      where += ` AND (
        COALESCE(a.summary, '') ILIKE $${params.length}
        OR COALESCE(u.full_name, '') ILIKE $${params.length}
        OR COALESCE(a.module, '') ILIKE $${params.length}
        OR COALESCE(a.action, '') ILIKE $${params.length}
        OR COALESCE(${this.recordNameSql()}, '') ILIKE $${params.length}
        OR CAST(a.user_id AS TEXT) = $${params.length + 1}
      )`;
      params.push(String(query.search).trim());
    }
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n ${this.activityFromSql()} WHERE ${where}`,
      params,
    );
    params.push(limit, offset);
    const rows = await this.dataSource.query(
      `SELECT a.id, a.user_id, a.module, a.action, a.summary, a.result, a.created_at, a.record_id, a.record_type,
              u.full_name, u.type,
              ${this.recordNameSql()} AS record_name,
              aud.previous_values, aud.new_values
       ${this.activityFromSql()}
       WHERE ${where}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      ...errorCode.SUCCESS,
      data: {
        page,
        limit,
        total: countRows[0]?.n || 0,
        timezone: settings.timezone || 'Australia/Sydney',
        groupWindowMinutes,
        rows: rows.map((row: any) => this.presentActivity(row)),
      },
    };
  }

  async auditLog(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const { from, to } = rangeBounds(query, settings.timezone || 'Australia/Sydney');
    const { page, limit, offset } = pageLimit(query);
    const params: any[] = [organisationId, from, to];
    let where = `a.organisation_id = $1 AND a.created_at BETWEEN $2 AND $3`;
    if (query.module) { params.push(query.module); where += ` AND a.module = $${params.length}`; }
    if (query.action) { params.push(query.action); where += ` AND a.action = $${params.length}`; }
    const fromSql = `
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN library_items li ON a.module = 'Library' AND li.organisation_id = a.organisation_id AND li.id::text = a.record_id
      LEFT JOIN user_tasks ut ON a.module IN ('Tasks', 'Reports') AND ut.id::text = a.record_id`;
    if (query.search) {
      params.push(`%${String(query.search).trim()}%`);
      where += ` AND (
        COALESCE(u.full_name, '') ILIKE $${params.length}
        OR COALESCE(a.module, '') ILIKE $${params.length}
        OR COALESCE(a.action, '') ILIKE $${params.length}
        OR COALESCE(a.record_id, '') ILIKE $${params.length}
        OR COALESCE(${this.recordNameSql('a')}, '') ILIKE $${params.length}
      )`;
    }
    const countRows = await this.dataSource.query(`SELECT COUNT(*)::int AS n ${fromSql} WHERE ${where}`, params);
    params.push(limit, offset);
    const rows = await this.dataSource.query(
      `SELECT a.*, u.full_name, u.type,
              ${this.recordNameSql('a')} AS record_name
       ${fromSql}
       WHERE ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return {
      ...errorCode.SUCCESS,
      data: {
        page,
        limit,
        total: countRows[0]?.n || 0,
        timezone: settings.timezone || 'Australia/Sydney',
        rows: rows.map((row: any) => ({
          ...row,
          record_name: String(row.record_name || '').trim() || null,
          previous_values: row.previous_values ? displayAuditValues(row.previous_values) : null,
          new_values: row.new_values ? displayAuditValues(row.new_values) : null,
        })),
      },
    };
  }

  async sessions(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const threshold = Number(settings.online_threshold_seconds || ONLINE_THRESHOLD_SECONDS);
    const { page, limit, offset } = pageLimit(query);
    const params: any[] = [organisationId, threshold];
    let where = `s.organisation_id = $1 AND s.status = 'active' AND s.expires_at > NOW()`;
    if (query.search) {
      params.push(`%${query.search}%`);
      where += ` AND (u.full_name ILIKE $${params.length} OR s.ip_address ILIKE $${params.length})`;
    }
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE ${where} AND $2::int IS NOT NULL`,
      params,
    );
    params.push(limit, offset);
    const rows = await this.dataSource.query(
      `SELECT s.id, s.user_id, u.full_name, u.type, s.browser, s.operating_system, s.device_type, s.platform,
              s.ip_address, s.created_at, s.last_active_at, s.expires_at,
              CASE WHEN s.last_active_at > NOW() - ($2::int * INTERVAL '1 second') THEN 'online' ELSE 'idle' END AS presence
       FROM user_sessions s JOIN users u ON u.id = s.user_id
       WHERE ${where} ORDER BY s.last_active_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { ...errorCode.SUCCESS, data: { page, limit, total: countRows[0]?.n || 0, thresholdSeconds: threshold, rows } };
  }

  async revokeSession(user: IUserInfo, sessionId: string) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const rows = await this.dataSource.query(
      `SELECT id, user_id FROM user_sessions WHERE id = $1 AND organisation_id = $2 LIMIT 1`,
      [sessionId, organisationId],
    );
    if (!rows[0]) return errorCode.NOT_FOUND;
    await this.dataSource.query(
      `UPDATE user_sessions SET status = 'revoked', revoked_at = NOW(), revoked_by = $2, revoked_reason = 'admin_revoke'
       WHERE id = $1`,
      [sessionId, user.userId],
    );
    await this.redis.set(`ActivitySession:${sessionId}`, 'revoked', 'EX', 86400).catch(() => undefined);
    await this.audit.recordSecurity({
      organisationId, userId: Number(rows[0].user_id), eventType: 'session_revocation', severity: 'medium',
      summary: 'Administrator revoked a session', details: { sessionId, revokedBy: user.userId },
    });
    await this.audit.recordActivity({
      organisationId, userId: Number(user.userId), module: 'Security', action: 'session_revocation',
      summary: 'Revoked a session', recordId: sessionId,
    });
    await this.audit.recordAudit({
      organisationId, userId: Number(user.userId), module: 'Security', action: 'session_revocation', recordId: sessionId,
    });
    return errorCode.SUCCESS;
  }

  async revokeUserSessions(user: IUserInfo, targetUserId: number) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    if (!targetUserId || targetUserId === Number(user.userId)) {
      return { ...errorCode.FORBIDDEN, message: 'You cannot force sign out your own account' };
    }
    const member = await this.dataSource.query(
      `SELECT 1 FROM organisation_memberships
       WHERE organisation_id = $1 AND user_id = $2 AND status = 'active' LIMIT 1`,
      [organisationId, targetUserId],
    );
    if (!member[0]) return errorCode.NOT_FOUND;
    const rows = await this.dataSource.query(
      `SELECT id FROM user_sessions WHERE user_id = $1 AND organisation_id = $2 AND status = 'active'`,
      [targetUserId, organisationId],
    );
    for (const row of rows) {
      await this.revokeSession(user, row.id);
    }
    return { ...errorCode.SUCCESS, data: { revoked: rows.length } };
  }

  async security(user: IUserInfo, query: Record<string, string | undefined>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const settings = await this.settings(organisationId);
    const { from, to } = rangeBounds(query, settings.timezone || 'Australia/Sydney');
    const { page, limit, offset } = pageLimit(query);
    const params: any[] = [organisationId, from, to];
    let where = `e.organisation_id = $1 AND e.created_at BETWEEN $2 AND $3`;
    if (query.severity) { params.push(query.severity); where += ` AND e.severity = $${params.length}`; }
    if (query.eventType) { params.push(query.eventType); where += ` AND e.event_type = $${params.length}`; }
    const countRows = await this.dataSource.query(`SELECT COUNT(*)::int AS n FROM security_events e WHERE ${where}`, params);
    params.push(limit, offset);
    const rows = await this.dataSource.query(
      `SELECT e.*, u.full_name FROM security_events e LEFT JOIN users u ON u.id = e.user_id
       WHERE ${where} ORDER BY e.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { ...errorCode.SUCCESS, data: { page, limit, total: countRows[0]?.n || 0, rows } };
  }

  async getSettings(user: IUserInfo) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    return { ...errorCode.SUCCESS, data: await this.settings(organisationId) };
  }

  async updateSettings(user: IUserInfo, body: Record<string, unknown>) {
    const organisationId = await this.audit.requireAdminOrganisation(user);
    const current = await this.settings(organisationId);
    const next = {
      timezone: String(body.timezone || current.timezone || 'Australia/Sydney').slice(0, 64),
      usage: Math.max(7, Number(body.usageRetentionDays ?? current.usage_retention_days) || 90),
      login: Math.max(30, Number(body.loginRetentionDays ?? current.login_retention_days) || 365),
      audit: Math.max(90, Number(body.auditRetentionDays ?? current.audit_retention_days) || 730),
      security: Math.max(90, Number(body.securityRetentionDays ?? current.security_retention_days) || 730),
      threshold: Math.min(3600, Math.max(60, Number(body.onlineThresholdSeconds ?? current.online_threshold_seconds) || 300)),
    };
    await this.dataSource.query(
      `UPDATE activity_audit_settings SET timezone = $2, usage_retention_days = $3, login_retention_days = $4,
        audit_retention_days = $5, security_retention_days = $6, online_threshold_seconds = $7, updated_by = $8, updated_at = NOW()
       WHERE organisation_id = $1`,
      [organisationId, next.timezone, next.usage, next.login, next.audit, next.security, next.threshold, user.userId],
    );
    await this.audit.recordActivity({
      organisationId, userId: Number(user.userId), module: 'Settings', action: 'settings_change',
      summary: 'Updated Activity & Audit settings',
    });
    await this.audit.recordAudit({
      organisationId, userId: Number(user.userId), module: 'Settings', action: 'settings_change',
      previousValues: current, newValues: next,
    });
    return this.getSettings(user);
  }

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async purgeExpired() {
    const orgs = await this.dataSource.query(`SELECT organisation_id, usage_retention_days, login_retention_days, audit_retention_days, security_retention_days FROM activity_audit_settings`);
    for (const org of orgs) {
      await this.dataSource.query(`DELETE FROM user_activity_logs WHERE organisation_id = $1 AND created_at < NOW() - ($2::int * INTERVAL '1 day')`, [org.organisation_id, org.usage_retention_days]);
      await this.dataSource.query(`DELETE FROM daily_usage_statistics WHERE organisation_id = $1 AND stat_date < CURRENT_DATE - ($2::int)`, [org.organisation_id, org.usage_retention_days]);
      await this.dataSource.query(`DELETE FROM user_login_history WHERE organisation_id = $1 AND created_at < NOW() - ($2::int * INTERVAL '1 day')`, [org.organisation_id, org.login_retention_days]);
      await this.dataSource.query(`DELETE FROM audit_logs WHERE organisation_id = $1 AND created_at < NOW() - ($2::int * INTERVAL '1 day')`, [org.organisation_id, org.audit_retention_days]);
      await this.dataSource.query(`DELETE FROM security_events WHERE organisation_id = $1 AND created_at < NOW() - ($2::int * INTERVAL '1 day')`, [org.organisation_id, org.security_retention_days]);
    }
    await this.dataSource.query(`UPDATE user_sessions SET status = 'expired' WHERE status = 'active' AND expires_at <= NOW()`);
  }
}
