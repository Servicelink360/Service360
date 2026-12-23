import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';

/**
 * Idempotent DDL for environments where schema drifted ahead of DATABASE_SYNC=false.
 * Fixes: column items.required does not exist (relation alias `items` = report_template_items).
 */
@Injectable()
export class PostgresSchemaPatchService implements OnModuleInit {
  private readonly logger = new Logger(PostgresSchemaPatchService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    const opts = this.dataSource.options;
    if (opts.type !== 'postgres') return;

    try {
      await this.dataSource.query(`
        ALTER TABLE "report_template_items"
        ADD COLUMN IF NOT EXISTS "required" boolean NOT NULL DEFAULT false;
      `);
    } catch (e) {
      this.logger.warn(
        `report_template_items.required patch: ${(e as Error).message}`,
      );
    }

    try {
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'report_templates'
              AND column_name = 'category'
              AND udt_name = 'report_templates_category_enum'
          ) THEN
            ALTER TABLE "report_templates" ALTER COLUMN "category" DROP DEFAULT;
            ALTER TABLE "report_templates"
              ALTER COLUMN "category" TYPE VARCHAR(120) USING "category"::text;
            UPDATE "report_templates"
            SET "category" = 'GENERAL'
            WHERE "category" IS NULL OR TRIM("category") = '';
            ALTER TABLE "report_templates"
              ALTER COLUMN "category" SET DEFAULT 'GENERAL';
          END IF;
        END$$;
      `);
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'report_templates_category_enum') THEN
            DROP TYPE "report_templates_category_enum";
          END IF;
        END$$;
      `);
      this.logger.log('report_templates.category: enum converted to VARCHAR(120)');
    } catch (e) {
      this.logger.warn(
        `report_templates.category enum patch: ${(e as Error).message}`,
      );
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_templates
        ADD COLUMN IF NOT EXISTS assigned_staff_id INT NULL;
      `);
      this.logger.log('report_templates.assigned_staff_id column ensured');
    } catch (e) {
      this.logger.warn(
        `report_templates.assigned_staff_id patch: ${(e as Error).message}`,
      );
    }

    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS "report_template_categories" (
          "id" SERIAL PRIMARY KEY,
          "name" VARCHAR(120) NOT NULL UNIQUE,
          "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      this.logger.log('report_template_categories table ensured');
    } catch (e) {
      this.logger.warn(
        `report_template_categories patch: ${(e as Error).message}`,
      );
    }

    await this.ensureReportTemplateServicesTable();
    await this.ensureReportTemplateStaffsTable();
    await this.ensureFaultIssuesTables();
    await this.ensureRoofGutterFaultIssues();
    await this.ensureGroundMaintenanceFaultIssues();
    await this.ensureReportFaultToiletAreaColumn();
    await this.ensureCustomerPersonnelAndFaultDelegation();
    await this.ensureAdminPersonnelAndStaffDelegation();
    await this.ensureInvoicesTable();
    await this.ensureConsumablesTables();
    await this.ensurePpeTables();
    await this.ensureStaffCredentialsTables();
    await this.ensureStaffRatingOptionsTable();
    await this.ensureAssetsTable();
    await this.ensureAssetAndPpeCategoryTables();
    await this.ensureAssetOpsTables();
    await this.ensureTrainingTables();
    await this.ensureToolboxTables();
    await this.ensureMonthlyReportEdits();
    await this.ensureFieldPhotos();
    await this.ensureMeetings();
    await this.ensureOrganisationTables();
    await this.ensureLibraryTables();
    await this.ensureActivityAuditTables();
    await this.ensureReportTemplateSiteFields();
    await this.applyRenameDepartmentsToServices();

    try {
      const rows = await this.dataSource.query(
        `SELECT pg_get_serial_sequence('public.user_tasks', 'id') AS seq`,
      );
      const seq = rows?.[0]?.seq ?? rows?.[0]?.SEQ;
      if (seq) {
        await this.dataSource.query(
          `SELECT setval($1::regclass, GREATEST((SELECT COALESCE(MAX(id), 0) FROM public.user_tasks), 1), true)`,
          [String(seq)],
        );
        this.logger.log(`user_tasks.id sequence synced: ${seq}`);
      } else {
        this.logger.warn(
          'user_tasks.id: no pg serial sequence (explicit id inserts must be used).',
        );
      }
    } catch (e) {
      this.logger.warn(`user_tasks id sequence sync skipped: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.user_tasks
        ADD COLUMN IF NOT EXISTS admin_opened_at TIMESTAMP NULL;
      `);
    } catch (e) {
      this.logger.warn(`user_tasks.admin_opened_at patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS admin_opened_at TIMESTAMP NULL;
      `);
    } catch (e) {
      this.logger.warn(`report_faults.admin_opened_at patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.user_tasks
        ADD COLUMN IF NOT EXISTS customer_opened_at TIMESTAMP NULL;
      `);
    } catch (e) {
      this.logger.warn(`user_tasks.customer_opened_at patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS customer_opened_at TIMESTAMP NULL;
      `);
    } catch (e) {
      this.logger.warn(`report_faults.customer_opened_at patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS issue VARCHAR(120) NULL;
      `);
    } catch (e) {
      this.logger.warn(`report_faults.issue patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        DROP COLUMN IF EXISTS notes;
      `);
    } catch (e) {
      this.logger.warn(`report_faults.drop notes patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ALTER COLUMN site_id DROP NOT NULL;
      `);
    } catch (e) {
      this.logger.warn(`report_faults.site_id nullable patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.user_tasks
        ADD COLUMN IF NOT EXISTS staff_opened_at TIMESTAMP NULL;
      `);
    } catch (e) {
      this.logger.warn(`user_tasks.staff_opened_at patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.user_tasks
        ADD COLUMN IF NOT EXISTS media_required integer NOT NULL DEFAULT 2;
      `);
    } catch (e) {
      this.logger.warn(`user_tasks.media_required patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.user_tasks
        ALTER COLUMN report_template_id DROP NOT NULL;
      `);
    } catch (e) {
      this.logger.warn(`user_tasks.report_template_id nullable patch: ${(e as Error).message}`);
    }

    await this.applyDashboardBadgeDismissedColumns();
    await this.applyDashboardUnreadBaseline();
    await this.applyCustomerDashboardUnreadBaseline();
    await this.applyReportFaultCustomerReplyToAdminPatch();
    await this.ensureCustomerAdminMessagesTables();
    await this.ensureUserTaskCustomerVisibilityTable();
    await this.ensureAdminDashboardBadgeVisibilityTables();
    await this.ensureReportFaultCustomerVisibilityTable();
    await this.ensureTicketVisibilityTables();
    await this.applyCustomerOpenedAtBackfillFromLegacy();
    await this.applyCustomerEmailNotificationPrefs();
    await this.applyCustomerFaultNotificationSubtypes();
    await this.applyAdminEmailNotificationPrefs();
    await this.applyAdminEmailNotifyTicketsColumn();
    await this.repairCustomerReadStateFromLegacy();
    await this.ensureDashboardUnreadIndexes();

    for (const table of ['report_template_items', 'report_faults', 'report_fault_answers']) {
      try {
        await this.ensureIdSequence(table);
      } catch (e) {
        this.logger.warn(`${table} id sequence patch: ${(e as Error).message}`);
      }
    }

    await this.applyServicesNumericId();
    await this.ensureCoreTablePrimaryKeys();
    await this.ensureBusinessUniqueConstraints();
    await this.ensureDirectorySoftDeleteColumns();
    await this.ensureStaffRatingsVarchar();
  }

  /** Staff rating may be numeric (1–3) or a label such as Other. */
  private async ensureStaffRatingsVarchar(): Promise<void> {
    try {
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = 'staff'
              AND column_name = 'ratings'
              AND data_type IN ('integer', 'smallint', 'bigint', 'numeric', 'double precision', 'real')
          ) THEN
            ALTER TABLE public.staff
              ALTER COLUMN ratings TYPE VARCHAR(40)
              USING TRIM(ratings::text);
          END IF;
        END$$;
      `);
      this.logger.log('staff.ratings column ensured as VARCHAR(40)');
    } catch (e) {
      this.logger.warn(`staff.ratings varchar patch: ${(e as Error).message}`);
    }
  }

  /**
   * Assets-style soft delete for Directory pages (Companies, Services, Job sites).
   * Staff/Customers reuse users.status = 4; personnel reuse is_active = false.
   */
  private async ensureDirectorySoftDeleteColumns(): Promise<void> {
    for (const table of ['customer_companies', 'services', 'sites']) {
      try {
        await this.dataSource.query(`
          ALTER TABLE public.${table}
          ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
        `);
        await this.dataSource.query(`
          CREATE INDEX IF NOT EXISTS idx_${table}_deleted_at
            ON public.${table} (deleted_at);
        `);
        this.logger.log(`${table}.deleted_at column ensured`);
      } catch (e) {
        this.logger.warn(`${table}.deleted_at patch: ${(e as Error).message}`);
      }
    }
  }

  /** services.id: VARCHAR codes → INTEGER serial; updates site_items and related FKs. */
  private async applyServicesNumericId(): Promise<void> {
    const patchName = 'services_numeric_id_v1';
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.schema_patches_applied (
          name VARCHAR(128) PRIMARY KEY,
          applied_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      const done = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (done?.length) {
        return;
      }

      const col = await this.dataSource.query(`
        SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'services' AND column_name = 'id'
      `);
      const dt = String(col?.[0]?.data_type ?? '').toLowerCase();
      if (dt === 'integer' || dt === 'bigint' || dt === 'smallint') {
        await this.dataSource.query(
          `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
          [patchName],
        );
        return;
      }

      const candidates = [
        path.join(process.cwd(), 'database', 'migrations', '014_departments_numeric_id.sql'),
        path.join(__dirname, '..', '..', 'database', 'migrations', '014_departments_numeric_id.sql'),
      ];
      const sqlPath = candidates.find((p) => fs.existsSync(p));
      if (!sqlPath) {
        this.logger.warn('services numeric id: migration file not found');
        return;
      }
      const sql = fs.readFileSync(sqlPath, 'utf8');
      await this.dataSource.query(sql);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('services.id migrated to INTEGER (patch applied)');
    } catch (e) {
      this.logger.warn(`services numeric id patch: ${(e as Error).message}`);
    }
  }

  /** pg_dump side tables (`user_tasks1`, …) steal `*_pkey` index names from real tables. */
  private async dropLegacyShadowTables(): Promise<void> {
    for (const table of ['user_tasks1', 'user_task_reports1', 'report_fault_answers1']) {
      try {
        await this.dataSource.query(`DROP TABLE IF EXISTS public."${table}" CASCADE`);
      } catch (e) {
        this.logger.warn(`Drop shadow table ${table}: ${(e as Error).message}`);
      }
    }
  }

  /** Legacy pg_dump restores omitted PRIMARY KEY on several tables — enforce idempotent PKs. */
  private async ensureCoreTablePrimaryKeys(): Promise<void> {
    await this.dropLegacyShadowTables();
    const specs: { table: string; constraint: string }[] = [
      { table: 'services', constraint: 'services_pkey' },
      { table: 'sites', constraint: 'sites_pkey' },
      { table: 'site_items', constraint: 'site_items_pkey' },
      { table: 'site_item_staffs', constraint: 'site_item_staffs_pkey' },
      { table: 'site_item_staff_shifts', constraint: 'site_item_staff_shifts_pkey' },
      { table: 'user_tasks', constraint: 'user_tasks_pkey' },
      { table: 'user_task_reports', constraint: 'user_task_reports_pkey' },
      { table: 'user_roles', constraint: 'user_roles_pkey' },
      { table: 'report_faults', constraint: 'report_faults_pkey' },
      { table: 'report_fault_answers', constraint: 'report_fault_answers_pkey' },
      { table: 'tasks', constraint: 'tasks_pkey' },
      { table: 'task_shifts', constraint: 'task_shifts_pkey' },
      { table: 'task_shift_logs', constraint: 'task_shift_logs_pkey' },
    ];
    for (const { table, constraint } of specs) {
      try {
        await this.dataSource.query(
          `
          DO $$
          BEGIN
            IF EXISTS (
              SELECT 1 FROM information_schema.tables
              WHERE table_schema = 'public' AND table_name = '${table}'
            ) AND NOT EXISTS (
              SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.${table}'::regclass AND contype = 'p'
            ) THEN
              ALTER TABLE public."${table}" ADD CONSTRAINT "${constraint}" PRIMARY KEY (id);
            END IF;
          END$$;
          `,
        );
        await this.ensureIdSequence(table);
      } catch (e) {
        this.logger.warn(`${table} primary key patch: ${(e as Error).message}`);
      }
    }
  }

  /** One row per natural key (job site line, staff assignment, report field, role). */
  private async ensureBusinessUniqueConstraints(): Promise<void> {
    const uniques: { table: string; name: string; columns: string[] }[] = [
      {
        table: 'site_items',
        name: 'uq_site_items_site_svc_customer',
        columns: ['site_id', 'service_id', 'customer_id'],
      },
      {
        table: 'site_item_staffs',
        name: 'uq_site_item_staffs_item_staff',
        columns: ['site_item_id', 'staff_id'],
      },
      { table: 'user_roles', name: 'uq_user_roles_user_role', columns: ['user_id', 'role_id'] },
      {
        table: 'user_task_reports',
        name: 'uq_user_task_reports_task_name',
        columns: ['user_task_id', 'name'],
      },
    ];
    for (const { table, name, columns } of uniques) {
      try {
        const colList = columns.map((c) => `"${c}"`).join(', ');
        await this.dataSource.query(
          `
          DO $$
          BEGIN
            IF EXISTS (
              SELECT 1 FROM information_schema.tables
              WHERE table_schema = 'public' AND table_name = '${table}'
            ) AND NOT EXISTS (
              SELECT 1 FROM pg_constraint
              WHERE conrelid = 'public.${table}'::regclass AND conname = '${name}'
            ) THEN
              ALTER TABLE public."${table}"
                ADD CONSTRAINT "${name}" UNIQUE (${colList});
            END IF;
          END$$;
          `,
        );
      } catch (e) {
        this.logger.warn(`${name}: ${(e as Error).message}`);
      }
    }
  }

  /** Dashboard badge vs list read/unread use separate timestamp columns. */
  private async applyDashboardBadgeDismissedColumns(): Promise<void> {
    const patchName = 'dashboard_badge_dismissed_columns_v1';
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.schema_patches_applied (
          name VARCHAR(128) PRIMARY KEY,
          applied_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }

      for (const stmt of [
        `ALTER TABLE public.user_tasks ADD COLUMN IF NOT EXISTS admin_dashboard_dismissed_at TIMESTAMP NULL`,
        `ALTER TABLE public.user_tasks ADD COLUMN IF NOT EXISTS customer_dashboard_dismissed_at TIMESTAMP NULL`,
        `ALTER TABLE public.report_faults ADD COLUMN IF NOT EXISTS admin_dashboard_dismissed_at TIMESTAMP NULL`,
        `ALTER TABLE public.report_faults ADD COLUMN IF NOT EXISTS customer_dashboard_dismissed_at TIMESTAMP NULL`,
        `UPDATE public.user_tasks SET admin_dashboard_dismissed_at = COALESCE(admin_dashboard_dismissed_at, admin_opened_at, NOW()) WHERE admin_opened_at IS NOT NULL`,
        `UPDATE public.user_tasks SET customer_dashboard_dismissed_at = COALESCE(customer_dashboard_dismissed_at, customer_opened_at, NOW()) WHERE customer_opened_at IS NOT NULL`,
        `UPDATE public.report_faults SET admin_dashboard_dismissed_at = COALESCE(admin_dashboard_dismissed_at, admin_opened_at, NOW()) WHERE admin_opened_at IS NOT NULL`,
        `UPDATE public.report_faults SET customer_dashboard_dismissed_at = COALESCE(customer_dashboard_dismissed_at, customer_opened_at, NOW()) WHERE customer_opened_at IS NOT NULL`,
      ]) {
        await this.dataSource.query(stmt);
      }

      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1)`,
        [patchName],
      );
      this.logger.log('Dashboard badge dismissed columns applied.');
    } catch (e) {
      this.logger.warn(`Dashboard badge dismissed columns: ${(e as Error).message}`);
    }
  }

  /**
   * One-time: treat all existing staff reports/faults as already seen so dashboard badges start at 0.
   * Only rows created after this patch stay unopened until admin views them.
   */
  private async applyDashboardUnreadBaseline(): Promise<void> {
    const patchName = 'dashboard_unread_baseline_v1';
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.schema_patches_applied (
          name VARCHAR(128) PRIMARY KEY,
          applied_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }

      await this.dataSource.query(`
        UPDATE public.user_tasks
        SET admin_opened_at = NOW()
        WHERE type = 'CUSTOM'
          AND staff_id > 0
          AND admin_opened_at IS NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.report_faults
        SET admin_opened_at = NOW()
        WHERE staff_id > 0
          AND admin_opened_at IS NULL;
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1)`,
        [patchName],
      );
      this.logger.log('Dashboard unread baseline applied (existing reports marked as opened).');
    } catch (e) {
      this.logger.warn(`Dashboard unread baseline: ${(e as Error).message}`);
    }
  }

  private async applyCustomerDashboardUnreadBaseline(): Promise<void> {
    const patchName = 'dashboard_customer_unread_baseline_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }

      await this.dataSource.query(`
        UPDATE public.user_tasks
        SET customer_opened_at = NOW()
        WHERE type = 'CUSTOM'
          AND staff_id > 0
          AND customer_id > 0
          AND customer_opened_at IS NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.report_faults
        SET customer_opened_at = NOW()
        WHERE staff_id > 0
          AND customer_id > 0
          AND customer_opened_at IS NULL;
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1)`,
        [patchName],
      );
      this.logger.log('Customer dashboard unread baseline applied.');
    } catch (e) {
      this.logger.warn(`Customer dashboard unread baseline: ${(e as Error).message}`);
    }
  }

  /** In-progress faults where the customer replied last should wait for admin, not staff/customer again. */
  private async applyReportFaultCustomerReplyToAdminPatch(): Promise<void> {
    const patchName = 'report_fault_customer_reply_to_admin_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }

      await this.dataSource.query(`
        UPDATE public.report_faults rf
        SET sender = 3,
            admin_opened_at = NULL
        WHERE rf.status = 3
          AND rf.sender = 1
          AND EXISTS (
            SELECT 1
            FROM public.report_fault_answers a
            WHERE a.report_fault_id = rf.id
              AND a.type = 1
              AND a.id = (
                SELECT MAX(a2.id)
                FROM public.report_fault_answers a2
                WHERE a2.report_fault_id = rf.id
              )
          );
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1)`,
        [patchName],
      );
      this.logger.log('Report fault customer-reply routing patch applied.');
    } catch (e) {
      this.logger.warn(`Report fault customer-reply routing: ${(e as Error).message}`);
    }
  }

  private async ensureCustomerAdminMessagesTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.customer_admin_threads (
          id SERIAL PRIMARY KEY,
          customer_id INT NOT NULL UNIQUE,
          customer_last_read_at TIMESTAMP NULL,
          admin_last_read_at TIMESTAMP NULL,
          last_message_preview TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.customer_admin_messages (
          id SERIAL PRIMARY KEY,
          thread_id INT NOT NULL REFERENCES public.customer_admin_threads(id) ON DELETE CASCADE,
          sender_id INT NOT NULL,
          sender_type SMALLINT NOT NULL,
          body TEXT NOT NULL,
          report_fault_id INT NULL,
          report_reference TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_messages
        ADD COLUMN IF NOT EXISTS user_task_id INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_messages
        ADD COLUMN IF NOT EXISTS consumable_delivery_id INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_messages
        ADD COLUMN IF NOT EXISTS attach_files TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_messages
        ADD COLUMN IF NOT EXISTS cc_customer_ids TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_messages
        ADD COLUMN IF NOT EXISTS cc_emails TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_threads
        ALTER COLUMN customer_id DROP NOT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_threads
        ADD COLUMN IF NOT EXISTS staff_id INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_threads
        ADD COLUMN IF NOT EXISTS staff_last_read_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_admin_threads
        ADD COLUMN IF NOT EXISTS peer_staff_id INT NULL;
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_admin_threads_staff_peer
          ON public.customer_admin_threads (staff_id, peer_staff_id)
          WHERE staff_id IS NOT NULL AND peer_staff_id IS NOT NULL;
      `);
      try {
        await this.dataSource.query(`
          ALTER TABLE public.customer_admin_threads
          DROP CONSTRAINT IF EXISTS customer_admin_threads_customer_id_key;
        `);
      } catch {
        /* constraint name may differ */
      }
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_admin_threads_customer
          ON public.customer_admin_threads (customer_id)
          WHERE customer_id IS NOT NULL;
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_admin_threads_staff
          ON public.customer_admin_threads (staff_id)
          WHERE staff_id IS NOT NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_customer_admin_messages_thread
          ON public.customer_admin_messages (thread_id, created_at);
      `);
      this.logger.log('Customer–admin messages tables ensured.');
    } catch (e) {
      this.logger.warn(`Customer–admin messages tables: ${(e as Error).message}`);
    }
  }

  private async ensureUserTaskCustomerVisibilityTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.user_task_customer_visibility (
          id SERIAL PRIMARY KEY,
          user_task_id INTEGER NOT NULL REFERENCES public.user_tasks(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          hidden_at TIMESTAMP NULL,
          badge_dismissed_at TIMESTAMP NULL,
          opened_at TIMESTAMP NULL,
          UNIQUE (user_task_id, user_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.user_task_customer_visibility
        ADD COLUMN IF NOT EXISTS opened_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_utcv_user_id
          ON public.user_task_customer_visibility(user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_utcv_user_task_id
          ON public.user_task_customer_visibility(user_task_id);
      `);

      const hasDeletions = await this.dataSource.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'user_task_customer_deletions'
        LIMIT 1
      `);
      if (Array.isArray(hasDeletions) && hasDeletions.length > 0) {
        await this.dataSource.query(`
          INSERT INTO public.user_task_customer_visibility (user_task_id, user_id, hidden_at)
          SELECT d.user_task_id, d.user_id, d.deleted_at
          FROM public.user_task_customer_deletions d
          ON CONFLICT (user_task_id, user_id) DO UPDATE
            SET hidden_at = COALESCE(public.user_task_customer_visibility.hidden_at, EXCLUDED.hidden_at)
        `);
        await this.dataSource.query(`DROP TABLE IF EXISTS public.user_task_customer_deletions`);
      }

      const hasBadge = await this.dataSource.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'user_task_customer_badge_dismissals'
        LIMIT 1
      `);
      if (Array.isArray(hasBadge) && hasBadge.length > 0) {
        await this.dataSource.query(`
          INSERT INTO public.user_task_customer_visibility (user_task_id, user_id, badge_dismissed_at)
          SELECT b.user_task_id, b.user_id, b.dismissed_at
          FROM public.user_task_customer_badge_dismissals b
          ON CONFLICT (user_task_id, user_id) DO UPDATE
            SET badge_dismissed_at = COALESCE(
              public.user_task_customer_visibility.badge_dismissed_at,
              EXCLUDED.badge_dismissed_at
            )
        `);
        await this.dataSource.query(
          `DROP TABLE IF EXISTS public.user_task_customer_badge_dismissals`,
        );
      }

      this.logger.log('user_task_customer_visibility table ensured.');
    } catch (e) {
      this.logger.warn(`user_task_customer_visibility: ${(e as Error).message}`);
    }
  }

  private async ensureAdminDashboardBadgeVisibilityTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.user_task_admin_visibility (
          id SERIAL PRIMARY KEY,
          user_task_id INTEGER NOT NULL REFERENCES public.user_tasks(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          badge_dismissed_at TIMESTAMP NULL,
          UNIQUE (user_task_id, user_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_utav_user_id
          ON public.user_task_admin_visibility(user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_utav_user_task_id
          ON public.user_task_admin_visibility(user_task_id);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.report_fault_admin_visibility (
          id SERIAL PRIMARY KEY,
          report_fault_id INTEGER NOT NULL REFERENCES public.report_faults(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          badge_dismissed_at TIMESTAMP NULL,
          UNIQUE (report_fault_id, user_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_rfav_user_id
          ON public.report_fault_admin_visibility(user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_rfav_report_fault_id
          ON public.report_fault_admin_visibility(report_fault_id);
      `);
      this.logger.log('Admin dashboard badge visibility tables ensured.');
    } catch (e) {
      this.logger.warn(`Admin dashboard badge visibility: ${(e as Error).message}`);
    }
  }

  private async ensureTicketVisibilityTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ticket_admin_visibility (
          id SERIAL PRIMARY KEY,
          ticket_id INTEGER NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          badge_dismissed_at TIMESTAMP NULL,
          UNIQUE (ticket_id, user_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_tav_user_id
          ON public.ticket_admin_visibility(user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_tav_ticket_id
          ON public.ticket_admin_visibility(ticket_id);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ticket_customer_visibility (
          id SERIAL PRIMARY KEY,
          ticket_id INTEGER NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          badge_dismissed_at TIMESTAMP NULL,
          UNIQUE (ticket_id, user_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.ticket_customer_visibility
        ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_tcv_user_id
          ON public.ticket_customer_visibility(user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_tcv_ticket_id
          ON public.ticket_customer_visibility(ticket_id);
      `);
      this.logger.log('ticket visibility tables ensured.');
    } catch (e) {
      this.logger.warn(`ticket visibility tables: ${(e as Error).message}`);
    }
  }

  private async ensureReportFaultCustomerVisibilityTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.report_fault_customer_visibility (
          id SERIAL PRIMARY KEY,
          report_fault_id INTEGER NOT NULL REFERENCES public.report_faults(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          hidden_at TIMESTAMP NULL,
          badge_dismissed_at TIMESTAMP NULL,
          opened_at TIMESTAMP NULL,
          UNIQUE (report_fault_id, user_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_fault_customer_visibility
        ADD COLUMN IF NOT EXISTS badge_dismissed_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_fault_customer_visibility
        ADD COLUMN IF NOT EXISTS opened_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_rfcv_user_id
          ON public.report_fault_customer_visibility(user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_rfcv_report_fault_id
          ON public.report_fault_customer_visibility(report_fault_id);
      `);
      this.logger.log('report_fault_customer_visibility table ensured.');
    } catch (e) {
      this.logger.warn(`report_fault_customer_visibility: ${(e as Error).message}`);
    }
  }

  /** One-time: copy user_tasks/report_faults.customer_opened_at into per-login visibility.opened_at. */
  private async applyCustomerOpenedAtBackfillFromLegacy(): Promise<void> {
    const patchName = 'customer_opened_visibility_backfill_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }

      await this.dataSource.query(`
        INSERT INTO public.user_task_customer_visibility (user_task_id, user_id, opened_at)
        SELECT ut.id, c.user_id, ut.customer_opened_at
        FROM public.user_tasks ut
        INNER JOIN public.customers owner ON owner.user_id = ut.customer_id
        INNER JOIN public.customers c ON (
          c.user_id = ut.customer_id
          OR (
            owner.company_id IS NOT NULL
            AND c.company_id = owner.company_id
          )
          OR (
            owner.company_id IS NULL
            AND TRIM(COALESCE(owner.company_name, '')) <> ''
            AND LOWER(TRIM(c.company_name)) = LOWER(TRIM(owner.company_name))
          )
        )
        WHERE ut.type = 'CUSTOM'
          AND ut.customer_opened_at IS NOT NULL
        ON CONFLICT (user_task_id, user_id) DO UPDATE
        SET opened_at = COALESCE(
          public.user_task_customer_visibility.opened_at,
          EXCLUDED.opened_at
        )
      `);

      await this.dataSource.query(`
        INSERT INTO public.report_fault_customer_visibility (report_fault_id, user_id, opened_at)
        SELECT rf.id, c.user_id, rf.customer_opened_at
        FROM public.report_faults rf
        INNER JOIN public.customers owner ON owner.user_id = rf.customer_id
        INNER JOIN public.customers c ON (
          c.user_id = rf.customer_id
          OR (
            owner.company_id IS NOT NULL
            AND c.company_id = owner.company_id
          )
          OR (
            owner.company_id IS NULL
            AND TRIM(COALESCE(owner.company_name, '')) <> ''
            AND LOWER(TRIM(c.company_name)) = LOWER(TRIM(owner.company_name))
          )
        )
        WHERE rf.customer_opened_at IS NOT NULL
        ON CONFLICT (report_fault_id, user_id) DO UPDATE
        SET opened_at = COALESCE(
          public.report_fault_customer_visibility.opened_at,
          EXCLUDED.opened_at
        )
      `);

      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('customer_opened_at backfill into visibility tables applied.');
    } catch (e) {
      this.logger.warn(`customer_opened visibility backfill: ${(e as Error).message}`);
    }
  }

  private async applyCustomerEmailNotificationPrefs(): Promise<void> {
    const patchName = 'customer_email_notification_prefs_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }
      await this.dataSource.query(`
        ALTER TABLE public.customers
          ADD COLUMN IF NOT EXISTS email_notify_fault_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customers
          ADD COLUMN IF NOT EXISTS email_notify_urgent_faults_only BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customers
          ADD COLUMN IF NOT EXISTS email_notify_new_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customers
          ADD COLUMN IF NOT EXISTS email_notify_messages BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('customer email notification preference columns ensured.');
    } catch (e) {
      this.logger.warn(`customer email notification prefs: ${(e as Error).message}`);
    }
  }

  private async applyCustomerFaultNotificationSubtypes(): Promise<void> {
    const patchName = 'customer_fault_notification_subtypes_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }
      await this.dataSource.query(`
        ALTER TABLE public.customers
          ADD COLUMN IF NOT EXISTS email_notify_normal_fault_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customers
          ADD COLUMN IF NOT EXISTS email_notify_urgent_fault_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        UPDATE public.customers
        SET
          email_notify_normal_fault_reports = COALESCE(email_notify_fault_reports, FALSE)
            AND NOT COALESCE(email_notify_urgent_faults_only, FALSE),
          email_notify_urgent_fault_reports = COALESCE(email_notify_fault_reports, FALSE)
        WHERE COALESCE(email_notify_fault_reports, FALSE) = TRUE
          AND email_notify_normal_fault_reports = FALSE
          AND email_notify_urgent_fault_reports = FALSE;
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('customer fault notification normal/urgent subtypes applied.');
    } catch (e) {
      this.logger.warn(`customer fault notification subtypes: ${(e as Error).message}`);
    }
  }

  private async applyAdminEmailNotificationPrefs(): Promise<void> {
    const patchName = 'admin_email_notification_prefs_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }
      await this.dataSource.query(`
        ALTER TABLE public.users
          ADD COLUMN IF NOT EXISTS email_notify_normal_fault_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.users
          ADD COLUMN IF NOT EXISTS email_notify_urgent_fault_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.users
          ADD COLUMN IF NOT EXISTS email_notify_new_reports BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.users
          ADD COLUMN IF NOT EXISTS email_notify_messages BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('admin email notification preference columns ensured.');
    } catch (e) {
      this.logger.warn(`admin email notification prefs: ${(e as Error).message}`);
    }
  }

  private async applyAdminEmailNotifyTicketsColumn(): Promise<void> {
    const patchName = 'admin_email_notify_tickets_v1';
    try {
      const existing = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }
      await this.dataSource.query(`
        ALTER TABLE public.users
          ADD COLUMN IF NOT EXISTS email_notify_tickets BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('admin email_notify_tickets column ensured.');
    } catch (e) {
      this.logger.warn(`admin email_notify_tickets: ${(e as Error).message}`);
    }
  }

  /** Idempotent: sync visibility.opened_at from legacy row when badge-only rows hid real read state. */
  private async repairCustomerReadStateFromLegacy(): Promise<void> {
    try {
      await this.dataSource.query(`
        UPDATE public.user_task_customer_visibility v
        SET opened_at = ut.customer_opened_at
        FROM public.user_tasks ut
        WHERE v.user_task_id = ut.id
          AND ut.type = 'CUSTOM'
          AND ut.customer_opened_at IS NOT NULL
          AND v.opened_at IS NULL
      `);
      await this.dataSource.query(`
        UPDATE public.report_fault_customer_visibility v
        SET opened_at = rf.customer_opened_at
        FROM public.report_faults rf
        WHERE v.report_fault_id = rf.id
          AND rf.customer_opened_at IS NOT NULL
          AND v.opened_at IS NULL
      `);
      this.logger.log('customer read state repaired from legacy customer_opened_at columns.');
    } catch (e) {
      this.logger.warn(`customer read state repair: ${(e as Error).message}`);
    }
  }

  /** report_template_services: template ↔ Service mapping for New Report filtering. */
  private async ensureReportTemplateServicesTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.report_template_services (
          report_template_id INT NOT NULL,
          service_id INT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (report_template_id, service_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_report_template_services_service_id
          ON public.report_template_services (service_id);
      `);
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_rtd_report_template'
          ) THEN
            ALTER TABLE public.report_template_services
              ADD CONSTRAINT fk_rtd_report_template
              FOREIGN KEY (report_template_id)
              REFERENCES public.report_templates(id) ON DELETE CASCADE;
          END IF;
        END$$;
      `);
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_rts_service'
          ) THEN
            ALTER TABLE public.report_template_services
              ADD CONSTRAINT fk_rts_service
              FOREIGN KEY (service_id)
              REFERENCES public.services(id) ON DELETE CASCADE;
          END IF;
        END$$;
      `);
      this.logger.log('report_template_services table ensured');
    } catch (e) {
      this.logger.warn(
        `report_template_services patch: ${(e as Error).message}`,
      );
    }
  }

  /** report_template_staffs: multi staff assignment for New Report templates. */
  private async ensureReportTemplateStaffsTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.report_template_staffs (
          report_template_id INT NOT NULL,
          staff_id INT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (report_template_id, staff_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_report_template_staffs_staff_id
          ON public.report_template_staffs (staff_id);
      `);
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_rtstaff_report_template'
          ) THEN
            ALTER TABLE public.report_template_staffs
              ADD CONSTRAINT fk_rtstaff_report_template
              FOREIGN KEY (report_template_id)
              REFERENCES public.report_templates(id) ON DELETE CASCADE;
          END IF;
        END$$;
      `);
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_rtstaff_staff'
          ) THEN
            ALTER TABLE public.report_template_staffs
              ADD CONSTRAINT fk_rtstaff_staff
              FOREIGN KEY (staff_id)
              REFERENCES public.users(id) ON DELETE CASCADE;
          END IF;
        END$$;
      `);
      // Backfill single assigned_staff_id into junction (skip All=0 and null).
      await this.dataSource.query(`
        INSERT INTO public.report_template_staffs (report_template_id, staff_id)
        SELECT rt.id, rt.assigned_staff_id
        FROM public.report_templates rt
        WHERE rt.assigned_staff_id IS NOT NULL
          AND rt.assigned_staff_id > 0
        ON CONFLICT DO NOTHING
      `);
      this.logger.log('report_template_staffs table ensured');
    } catch (e) {
      this.logger.warn(
        `report_template_staffs patch: ${(e as Error).message}`,
      );
    }
  }

  /** Rename legacy departments tables/columns to services (migration 027). */
  private async applyRenameDepartmentsToServices(): Promise<void> {
    const patchName = 'rename_departments_to_services_v1';
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.schema_patches_applied (
          name VARCHAR(128) PRIMARY KEY,
          applied_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      const done = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (done?.length) {
        return;
      }

      const stillLegacy = await this.dataSource.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'departments'
        LIMIT 1
      `);
      if (!stillLegacy?.length) {
        await this.dataSource.query(
          `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
          [patchName],
        );
        return;
      }

      const candidates = [
        path.join(process.cwd(), 'database', 'migrations', '027_rename_departments_to_services.sql'),
        path.join(__dirname, '..', '..', 'database', 'migrations', '027_rename_departments_to_services.sql'),
      ];
      const sqlPath = candidates.find((p) => fs.existsSync(p));
      if (!sqlPath) {
        this.logger.warn('rename departments→services: migration file not found');
        return;
      }
      const sql = fs.readFileSync(sqlPath, 'utf8');
      await this.dataSource.query(sql);
      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('departments renamed to services (migration 027 applied)');
    } catch (e) {
      this.logger.warn(`rename departments→services: ${(e as Error).message}`);
    }
  }

  private async ensureDashboardUnreadIndexes(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_tasks_dashboard_badge_admin
          ON public.user_tasks (type, status, staff_id)
          WHERE admin_dashboard_dismissed_at IS NULL AND type = 'CUSTOM' AND staff_id > 0;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_report_faults_dashboard_badge_admin
          ON public.report_faults (status, staff_id)
          WHERE admin_dashboard_dismissed_at IS NULL AND staff_id > 0;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_tasks_dashboard_badge_customer
          ON public.user_tasks (customer_id, type, status)
          WHERE customer_dashboard_dismissed_at IS NULL AND type = 'CUSTOM' AND staff_id > 0;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_report_faults_dashboard_badge_customer
          ON public.report_faults (customer_id, status)
          WHERE customer_dashboard_dismissed_at IS NULL AND staff_id > 0;
      `);
      this.logger.log('Dashboard unread indexes ensured.');
    } catch (e) {
      this.logger.warn(`Dashboard unread indexes: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        DO $$
        DECLARE r record;
        BEGIN
          FOR r IN
            SELECT c.conname
            FROM pg_constraint c
            JOIN pg_class t ON t.oid = c.conrelid
            JOIN pg_namespace n ON n.oid = t.relnamespace
            WHERE n.nspname = 'public'
              AND t.relname = 'users'
              AND c.contype = 'u'
              AND pg_get_constraintdef(c.oid) ILIKE '%username%'
          LOOP
            EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT IF EXISTS %I', r.conname);
          END LOOP;
        END $$;
      `);
      await this.dataSource.query(`
        DROP INDEX IF EXISTS public.users_username_key;
        DROP INDEX IF EXISTS public."UQ_users_username";
      `);
      this.logger.log('users.username: unique constraints removed');
    } catch (e) {
      this.logger.warn(`users.username unique drop: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_active
          ON public.users (LOWER(TRIM(email)))
          WHERE status = 1
            AND email IS NOT NULL
            AND TRIM(email) <> '';
      `);
      this.logger.log('users.email: active-account unique index ensured');
    } catch (e) {
      this.logger.warn(`users.email unique index: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.customer_companies (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          normalized_name VARCHAR(255) NOT NULL UNIQUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customers
        ADD COLUMN IF NOT EXISTS company_id INT NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.customers
        SET company_name = TRIM(
          REGEXP_REPLACE(COALESCE(company_name, ''), '\\s*\\[C-\\d+\\]\\s*', ' ', 'gi')
        );
      `);
      await this.dataSource.query(`
        INSERT INTO public.customer_companies (name, normalized_name)
        SELECT DISTINCT TRIM(company_name), LOWER(TRIM(company_name))
        FROM public.customers
        WHERE TRIM(COALESCE(company_name, '')) <> ''
        ON CONFLICT (normalized_name) DO NOTHING;
      `);
      await this.dataSource.query(`
        UPDATE public.customers c
        SET company_id = cc.id
        FROM public.customer_companies cc
        WHERE LOWER(TRIM(c.company_name)) = cc.normalized_name
          AND TRIM(COALESCE(c.company_name, '')) <> '';
      `);
      await this.dataSource.query(`
        UPDATE public.users u SET type = 1
        WHERE u.type IS DISTINCT FROM 1 AND u.status != 4
          AND EXISTS (SELECT 1 FROM public.customers c WHERE c.user_id = u.id);
      `);
      await this.dataSource.query(`
        DELETE FROM public.staff s
        USING public.users u
        WHERE s.user_id = u.id AND u.type = 1;
      `);
      this.logger.log('customer_companies + company_id ensured; [C-id] tags removed from names');
    } catch (e) {
      this.logger.warn(`customer_companies patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.site_items
        ADD COLUMN IF NOT EXISTS company_id INT NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.site_items si
        SET company_id = c.company_id
        FROM public.customers c
        WHERE c.user_id = si.customer_id
          AND si.company_id IS NULL
          AND c.company_id IS NOT NULL;
      `);
      this.logger.log('site_items.company_id backfilled from customers');
    } catch (e) {
      this.logger.warn(`site_items.company_id patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.site_items
        ADD COLUMN IF NOT EXISTS frequency_count INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.site_items
        ADD COLUMN IF NOT EXISTS frequency_period VARCHAR(16) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.site_items
        ADD COLUMN IF NOT EXISTS frequency_times INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.site_items
        ADD COLUMN IF NOT EXISTS frequency_mode VARCHAR(16) NULL;
      `);
      this.logger.log('site_items frequency columns ensured');
    } catch (e) {
      this.logger.warn(`site_items frequency patch: ${(e as Error).message}`);
    }

    await this.ensureServiceFrequencyTypeColumn();
    await this.ensureSiteItemFrequencyTypeColumn();
    await this.ensureSiteItemActivityNameColumn();
    await this.ensureGroundMaintenanceScheduleConstraints();
  }

  private async ensureServiceFrequencyTypeColumn(): Promise<void> {
    try {
      await this.dataSource.query(`
        ALTER TABLE public.services
        ADD COLUMN IF NOT EXISTS frequency_type VARCHAR(16) NOT NULL DEFAULT 'simple';
      `);
      await this.dataSource.query(`
        UPDATE public.services SET frequency_type = 'detailed'
        WHERE LOWER(TRIM(name)) = 'ground maintenance'
          AND frequency_type = 'simple';
      `);
      await this.dataSource.query(`
        UPDATE public.services SET frequency_type = 'simple'
        WHERE LOWER(TRIM(name)) IN ('roof and gutter', 'roof and gutter cleaning')
          AND frequency_type <> 'simple';
      `);
      this.logger.log('services.frequency_type ensured');
    } catch (e) {
      this.logger.warn(`services frequency_type patch: ${(e as Error).message}`);
    }
  }

  private async ensureSiteItemFrequencyTypeColumn(): Promise<void> {
    try {
      await this.dataSource.query(`
        ALTER TABLE public.site_items
        ADD COLUMN IF NOT EXISTS frequency_type VARCHAR(16) NULL;
      `);
      this.logger.log('site_items.frequency_type ensured');
    } catch (e) {
      this.logger.warn(`site_items frequency_type patch: ${(e as Error).message}`);
    }
  }

  private async ensureSiteItemActivityNameColumn(): Promise<void> {
    try {
      const table = await this.dataSource.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'site_item_activity_schedules'
        LIMIT 1
      `);
      if (!table?.length) return;

      await this.dataSource.query(`
        ALTER TABLE public.site_item_activity_schedules
        ADD COLUMN IF NOT EXISTS activity_name VARCHAR(255) NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.site_item_activity_schedules s
        SET activity_name = a.name
        FROM public.service_activities a
        WHERE a.id = s.activity_id
          AND (s.activity_name IS NULL OR TRIM(s.activity_name) = '');
      `);
      await this.dataSource.query(`
        ALTER TABLE public.site_item_activity_schedules
        DROP CONSTRAINT IF EXISTS uq_site_item_activity_schedules;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.site_item_activity_schedules
        ALTER COLUMN activity_id DROP NOT NULL;
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_sias_site_item_activity_name
        ON public.site_item_activity_schedules (site_item_id, LOWER(TRIM(activity_name)))
        WHERE activity_name IS NOT NULL AND TRIM(activity_name) <> '';
      `);
      this.logger.log('site_item_activity_schedules.activity_name ensured');
    } catch (e) {
      this.logger.warn(`site item activity_name patch: ${(e as Error).message}`);
    }
  }

  /** weekly/monthly/fortnight/daily month cells — replaces legacy once-only checks. */
  private async ensureGroundMaintenanceScheduleConstraints(): Promise<void> {
    try {
      const table = await this.dataSource.query(`
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = 'site_item_activity_schedules'
        LIMIT 1
      `);
      if (!table?.length) return;

      for (let m = 1; m <= 12; m += 1) {
        const col = String(m).padStart(2, '0');
        await this.dataSource.query(
          `ALTER TABLE public.site_item_activity_schedules DROP CONSTRAINT IF EXISTS chk_sias_month_${col}`,
        );
      }

      await this.dataSource.query(`
        UPDATE public.site_item_activity_schedules SET
          month_01 = CASE month_01 WHEN 'once' THEN 'weekly' ELSE month_01 END,
          month_02 = CASE month_02 WHEN 'once' THEN 'weekly' ELSE month_02 END,
          month_03 = CASE month_03 WHEN 'once' THEN 'weekly' ELSE month_03 END,
          month_04 = CASE month_04 WHEN 'once' THEN 'weekly' ELSE month_04 END,
          month_05 = CASE month_05 WHEN 'once' THEN 'weekly' ELSE month_05 END,
          month_06 = CASE month_06 WHEN 'once' THEN 'weekly' ELSE month_06 END,
          month_07 = CASE month_07 WHEN 'once' THEN 'weekly' ELSE month_07 END,
          month_08 = CASE month_08 WHEN 'once' THEN 'weekly' ELSE month_08 END,
          month_09 = CASE month_09 WHEN 'once' THEN 'weekly' ELSE month_09 END,
          month_10 = CASE month_10 WHEN 'once' THEN 'weekly' ELSE month_10 END,
          month_11 = CASE month_11 WHEN 'once' THEN 'weekly' ELSE month_11 END,
          month_12 = CASE month_12 WHEN 'once' THEN 'weekly' ELSE month_12 END
      `);

      await this.dataSource.query(`
        ALTER TABLE public.site_item_activity_schedules
          ADD CONSTRAINT chk_sias_month_01 CHECK (month_01 IS NULL OR month_01 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_02 CHECK (month_02 IS NULL OR month_02 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_03 CHECK (month_03 IS NULL OR month_03 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_04 CHECK (month_04 IS NULL OR month_04 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_05 CHECK (month_05 IS NULL OR month_05 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_06 CHECK (month_06 IS NULL OR month_06 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_07 CHECK (month_07 IS NULL OR month_07 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_08 CHECK (month_08 IS NULL OR month_08 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_09 CHECK (month_09 IS NULL OR month_09 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_10 CHECK (month_10 IS NULL OR month_10 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_11 CHECK (month_11 IS NULL OR month_11 IN ('weekly', 'monthly', 'fortnight', 'daily')),
          ADD CONSTRAINT chk_sias_month_12 CHECK (month_12 IS NULL OR month_12 IN ('weekly', 'monthly', 'fortnight', 'daily'))
      `);
      this.logger.log('site_item_activity_schedules month constraints ensured (weekly/monthly/fortnight/daily)');
    } catch (e) {
      this.logger.warn(`ground maintenance schedule constraints patch: ${(e as Error).message}`);
    }
  }

  /** Attach a SERIAL default to id when the table was created without auto-increment. */
  private async ensureIdSequence(table: string): Promise<void> {
    const seqRows = await this.dataSource.query(
      `SELECT pg_get_serial_sequence($1, 'id') AS seq`,
      [`public.${table}`],
    );
    let seq = seqRows?.[0]?.seq ?? seqRows?.[0]?.SEQ;
    if (!seq) {
      const seqName = `${table}_id_seq`;
      await this.dataSource.query(`CREATE SEQUENCE IF NOT EXISTS public.${seqName}`);
      await this.dataSource.query(
        `ALTER TABLE public.${table} ALTER COLUMN id SET DEFAULT nextval('public.${seqName}')`,
      );
      seq = `public.${seqName}`;
      this.logger.log(`${table}.id: created sequence ${seqName}`);
    }
    await this.dataSource.query(
      `SELECT setval($1::regclass, GREATEST((SELECT COALESCE(MAX(id), 0) FROM public.${table}), 1), true)`,
      [String(seq)],
    );
    this.logger.log(`${table}.id sequence synced: ${seq}`);
  }

  /** fault_issues catalog + per-service links for report fault create. */
  private async ensureFaultIssuesTables(): Promise<void> {
    const patchName = 'fault_issues_v1';
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.schema_patches_applied (
          name VARCHAR(120) PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.fault_issues (
          id SERIAL PRIMARY KEY,
          label VARCHAR(200) NOT NULL,
          sort_order INT NOT NULL DEFAULT 0,
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_fault_issues_label UNIQUE (label)
        );
      `);

      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.service_fault_issues (
          service_id INT NOT NULL,
          fault_issue_id INT NOT NULL,
          sort_order INT NOT NULL DEFAULT 0,
          PRIMARY KEY (service_id, fault_issue_id)
        );
      `);

      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_service_fault_issues_service_id
          ON public.service_fault_issues (service_id);
      `);

      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'fk_sfi_service'
          ) THEN
            ALTER TABLE public.service_fault_issues
              ADD CONSTRAINT fk_sfi_service
              FOREIGN KEY (service_id)
              REFERENCES public.services(id) ON DELETE CASCADE;
          END IF;
        END$$;
      `);

      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = 'fk_sfi_fault_issue'
          ) THEN
            ALTER TABLE public.service_fault_issues
              ADD CONSTRAINT fk_sfi_fault_issue
              FOREIGN KEY (fault_issue_id)
              REFERENCES public.fault_issues(id) ON DELETE CASCADE;
          END IF;
        END$$;
      `);

      const applied = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (applied?.length) {
        this.logger.log('fault_issues seed already applied');
        return;
      }

      const seedLabels = [
        'Broken Door Locks & Latches',
        'Broken Grab Rails / Accessible Fixtures',
        "Door Won't Open / Stuck Shut",
        'Faulty Flush Mechanisms',
        'Graffiti',
        'Light Bulb Burned Out',
        'No Lights',
        'Paper Towel Dispenser Broken/Damaged',
        'Slippery Floor / Flooding',
        'Soap Dispenser Broken/Damaged',
        'Tap or Urinal Running',
        'Toilet Blockage',
        'Toilet Paper Dispenser Broken/Damaged',
        'Urinal Blockage',
        'Vandalism',
        'Wall Damage',
        'Water Leaks',
        'Other',
      ];

      for (let i = 0; i < seedLabels.length; i++) {
        await this.dataSource.query(
          `INSERT INTO public.fault_issues (label, sort_order, is_active)
           VALUES ($1, $2, true)
           ON CONFLICT (label) DO NOTHING`,
          [seedLabels[i], i],
        );
      }

      const services: { id: number; name: string }[] = await this.dataSource.query(
        `SELECT id, name FROM public.services`,
      );

      const otherRow: { id: number }[] = await this.dataSource.query(
        `SELECT id FROM public.fault_issues WHERE label = 'Other' LIMIT 1`,
      );
      const otherId = otherRow?.[0]?.id;

      for (const service of services ?? []) {
        if (otherId) {
          await this.dataSource.query(
            `INSERT INTO public.service_fault_issues (service_id, fault_issue_id, sort_order)
             VALUES ($1, $2, 9999)
             ON CONFLICT (service_id, fault_issue_id) DO NOTHING`,
            [service.id, otherId],
          );
        }

        if (/public amenities/i.test(String(service.name ?? ''))) {
          const issueRows: { id: number; label: string }[] = await this.dataSource.query(
            `SELECT id, label FROM public.fault_issues WHERE label <> 'Other' ORDER BY sort_order, label`,
          );
          for (let i = 0; i < issueRows.length; i++) {
            await this.dataSource.query(
              `INSERT INTO public.service_fault_issues (service_id, fault_issue_id, sort_order)
               VALUES ($1, $2, $3)
               ON CONFLICT (service_id, fault_issue_id) DO NOTHING`,
              [service.id, issueRows[i].id, i],
            );
          }
        }
      }

      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('fault_issues tables ensured and seed applied');
    } catch (e) {
      this.logger.warn(`fault_issues patch: ${(e as Error).message}`);
    }
  }

  /** Roof and gutter service fault issues for Report Fault issue dropdowns. */
  private async ensureRoofGutterFaultIssues(): Promise<void> {
    const patchName = 'fault_issues_roof_gutter_v1';
    try {
      const applied = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (applied?.length) {
        this.logger.log('roof gutter fault_issues seed already applied');
        return;
      }

      const seedLabels = [
        'Overhanging branches dropping leaves, twigs, and sap onto the roof',
        'Leaf litter and debris clogging gutters',
        'Leaf litter and debris clogging downpipes',
        'Moss growth on roof tiles from tree shade',
        'Lichen and algae growth trapping moisture',
        'Branches rubbing against tiles, causing wear',
        'Sap and berry residue promoting fungal growth',
        'Tree roots blocking underground downpipes',
        'Falling branches cracking roof tiles',
        'Falling branches denting or splitting gutters',
        'Gutters completely blocked with compacted debris',
        'Downpipes jammed at bends or outlets',
        'Gutters overflowing during rain',
        'Standing water in gutters from poor slope',
        'Sagging gutters from heavy debris weight',
        'Rust in gutters from wet decomposing leaves',
        'Corrosion and holes forming in gutters',
        'Cracked or split gutters from branch impact',
        'Leaking joints from broken sealant',
        'Damaged or missing roof tiles',
        'Lifted or curled tiles from trapped moisture',
        'Rotten fascia boards from water overflow',
        'Rotten soffit boards from water overflow',
        'Downspouts discharging too close to foundation',
        'Tree roots invading stormwater drainage',
      ];

      const catalogBaseSort = 100;
      for (let i = 0; i < seedLabels.length; i++) {
        await this.dataSource.query(
          `INSERT INTO public.fault_issues (label, sort_order, is_active)
           VALUES ($1, $2, true)
           ON CONFLICT (label) DO NOTHING`,
          [seedLabels[i], catalogBaseSort + i],
        );
      }

      const services: { id: number; name: string }[] = await this.dataSource.query(
        `SELECT id, name FROM public.services`,
      );

      const issueRows: { id: number; label: string }[] = await this.dataSource.query(
        `SELECT id, label FROM public.fault_issues
         WHERE label = ANY($1::text[])
         ORDER BY sort_order, label`,
        [seedLabels],
      );

      const otherRow: { id: number }[] = await this.dataSource.query(
        `SELECT id FROM public.fault_issues WHERE label = 'Other' LIMIT 1`,
      );
      const otherId = otherRow?.[0]?.id;

      const isRoofGutterService = (name: string) =>
        /^roof\s*(and|&)\s*gutter/i.test(String(name ?? '').trim());

      for (const service of services ?? []) {
        if (!isRoofGutterService(service.name)) continue;

        if (otherId) {
          await this.dataSource.query(
            `INSERT INTO public.service_fault_issues (service_id, fault_issue_id, sort_order)
             VALUES ($1, $2, 9999)
             ON CONFLICT (service_id, fault_issue_id) DO NOTHING`,
            [service.id, otherId],
          );
        }

        for (let i = 0; i < issueRows.length; i++) {
          await this.dataSource.query(
            `INSERT INTO public.service_fault_issues (service_id, fault_issue_id, sort_order)
             VALUES ($1, $2, $3)
             ON CONFLICT (service_id, fault_issue_id) DO NOTHING`,
            [service.id, issueRows[i].id, i],
          );
        }
      }

      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('roof gutter fault_issues seed applied');
    } catch (e) {
      this.logger.warn(`roof gutter fault_issues patch: ${(e as Error).message}`);
    }
  }

  /** Ground maintenance service fault issues for Report Fault issue dropdowns. */
  private async ensureGroundMaintenanceFaultIssues(): Promise<void> {
    const patchName = 'fault_issues_ground_maintenance_v1';
    try {
      const applied = await this.dataSource.query(
        `SELECT 1 FROM public.schema_patches_applied WHERE name = $1 LIMIT 1`,
        [patchName],
      );
      if (applied?.length) {
        this.logger.log('ground maintenance fault_issues seed already applied');
        return;
      }

      const seedLabels = [
        'Weeds infesting garden beds and lawns',
        'Dead or dying plants and shrubs needing removal',
        'Overgrown hedges blocking pathways',
        'Overgrown hedges blocking windows',
        'Tree branches hanging low over footpaths',
        'Tree branches hanging low over driveways',
        'Tree roots lifting and cracking paved pathways',
        'Tree roots cracking and damaging retaining walls',
        'Uneven or sunken paving creating trip hazards',
        'Cracked or broken concrete paths',
        'Cracked or broken concrete driveways',
        'Loose or missing paving stones',
        'Mulch depleted or missing from garden beds',
        'Soil erosion on slopes or embankments',
        'Poor drainage causing puddles and boggy areas',
        'Blocked surface drains or grates',
        'Downpipe outlets flooding garden beds',
        'Sprinkler system broken or leaking',
        'Irrigation heads blocked or misaligned',
        'Fences leaning, damaged, or rotting',
        'Gates not closing or latching properly',
        'Rust or corrosion on metal gates and fences',
        'Paint peeling or flaking on fences',
        'Decking boards rotting, warped, or loose',
        'General rubbish and green waste scattered around',
      ];

      const catalogBaseSort = 200;
      for (let i = 0; i < seedLabels.length; i++) {
        await this.dataSource.query(
          `INSERT INTO public.fault_issues (label, sort_order, is_active)
           VALUES ($1, $2, true)
           ON CONFLICT (label) DO NOTHING`,
          [seedLabels[i], catalogBaseSort + i],
        );
      }

      const services: { id: number; name: string }[] = await this.dataSource.query(
        `SELECT id, name FROM public.services`,
      );

      const issueRows: { id: number; label: string }[] = await this.dataSource.query(
        `SELECT id, label FROM public.fault_issues
         WHERE label = ANY($1::text[])
         ORDER BY sort_order, label`,
        [seedLabels],
      );

      const otherRow: { id: number }[] = await this.dataSource.query(
        `SELECT id FROM public.fault_issues WHERE label = 'Other' LIMIT 1`,
      );
      const otherId = otherRow?.[0]?.id;

      const isGroundMaintenanceService = (name: string) =>
        /^ground\s*maintenance$/i.test(String(name ?? '').trim());

      for (const service of services ?? []) {
        if (!isGroundMaintenanceService(service.name)) continue;

        if (otherId) {
          await this.dataSource.query(
            `INSERT INTO public.service_fault_issues (service_id, fault_issue_id, sort_order)
             VALUES ($1, $2, 9999)
             ON CONFLICT (service_id, fault_issue_id) DO NOTHING`,
            [service.id, otherId],
          );
        }

        for (let i = 0; i < issueRows.length; i++) {
          await this.dataSource.query(
            `INSERT INTO public.service_fault_issues (service_id, fault_issue_id, sort_order)
             VALUES ($1, $2, $3)
             ON CONFLICT (service_id, fault_issue_id) DO NOTHING`,
            [service.id, issueRows[i].id, i],
          );
        }
      }

      await this.dataSource.query(
        `INSERT INTO public.schema_patches_applied (name) VALUES ($1) ON CONFLICT (name) DO NOTHING`,
        [patchName],
      );
      this.logger.log('ground maintenance fault_issues seed applied');
    } catch (e) {
      this.logger.warn(`ground maintenance fault_issues patch: ${(e as Error).message}`);
    }
  }

  private async ensureReportFaultToiletAreaColumn(): Promise<void> {
    try {
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS toilet_area VARCHAR(64) NULL;
      `);
      this.logger.log('report_faults.toilet_area ensured');
    } catch (e) {
      this.logger.warn(`report_faults toilet_area patch: ${(e as Error).message}`);
    }
  }

  private async ensureCustomerPersonnelAndFaultDelegation(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.customer_personnel (
          id SERIAL PRIMARY KEY,
          company_id INT NOT NULL,
          name VARCHAR(200) NOT NULL,
          email VARCHAR(255) NOT NULL,
          phone VARCHAR(64) NULL,
          role VARCHAR(32) NOT NULL DEFAULT 'personnel',
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by INT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_customer_personnel_company
          ON public.customer_personnel (company_id);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.personnel_fault_access_tokens (
          id SERIAL PRIMARY KEY,
          report_fault_id INT NOT NULL REFERENCES public.report_faults(id) ON DELETE CASCADE,
          personnel_id INT NOT NULL REFERENCES public.customer_personnel(id) ON DELETE CASCADE,
          token_hash VARCHAR(64) NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_accessed_at TIMESTAMPTZ NULL
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_pfat_fault_id
          ON public.personnel_fault_access_tokens (report_fault_id);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_to_type VARCHAR(32) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_to_personnel_id INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_until TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_by INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegation_note TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_acted_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegation_viewed_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.customer_personnel_role_types (
          id SERIAL PRIMARY KEY,
          company_id INT NOT NULL,
          label VARCHAR(100) NOT NULL,
          normalized_label VARCHAR(100) NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (company_id, normalized_label)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_cprt_company_id
          ON public.customer_personnel_role_types (company_id);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.customer_personnel
        ALTER COLUMN role TYPE VARCHAR(100);
      `);
      this.logger.log('customer_personnel and fault delegation ensured');
    } catch (e) {
      this.logger.warn(`customer personnel delegation patch: ${(e as Error).message}`);
    }
  }

  private async ensureAdminPersonnelAndStaffDelegation(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.admin_personnel (
          id SERIAL PRIMARY KEY,
          name VARCHAR(200) NOT NULL,
          email VARCHAR(255) NOT NULL,
          phone VARCHAR(64) NULL,
          role VARCHAR(100) NOT NULL DEFAULT 'Staff',
          is_active BOOLEAN NOT NULL DEFAULT true,
          created_by INT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.admin_personnel_role_types (
          id SERIAL PRIMARY KEY,
          label VARCHAR(100) NOT NULL,
          normalized_label VARCHAR(100) NOT NULL UNIQUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.report_faults
        ADD COLUMN IF NOT EXISTS delegated_to_staff_id INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.personnel_fault_access_tokens
        ADD COLUMN IF NOT EXISTS admin_personnel_id INT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.personnel_fault_access_tokens
        ALTER COLUMN personnel_id DROP NOT NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.report_faults rf
        SET delegated_to_type = 'admin_personnel'
        WHERE rf.delegated_to_type = 'staff'
          AND rf.delegated_to_staff_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.admin_personnel ap
            WHERE ap.id = rf.delegated_to_staff_id
          );
      `);
      this.logger.log('admin_personnel and staff delegation ensured');
    } catch (e) {
      this.logger.warn(`admin personnel delegation patch: ${(e as Error).message}`);
    }
  }

  private async ensureInvoicesTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.invoices (
          id SERIAL PRIMARY KEY,
          customer_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
          customer_name VARCHAR(255) NOT NULL DEFAULT '',
          company_name VARCHAR(255) NOT NULL DEFAULT '',
          title VARCHAR(500) NOT NULL,
          notes TEXT NULL,
          attach_files VARCHAR(8000) NOT NULL DEFAULT '[]',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON public.invoices(customer_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON public.invoices(created_at DESC);
      `);
      this.logger.log('invoices table ensured');
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.invoice_customer_visibility (
          invoice_id INTEGER NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
          opened_at TIMESTAMP NULL,
          PRIMARY KEY (invoice_id, user_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_invoice_customer_visibility_user
        ON public.invoice_customer_visibility(user_id);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.invoices
        ADD COLUMN IF NOT EXISTS admin_deleted_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.invoice_customer_visibility
        ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.invoice_customer_visibility
        ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMP NULL;
      `);
      // Phase 1 invoice management fields (financial tracking + billing metadata).
      await this.dataSource.query(`
        ALTER TABLE public.invoices
        ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(64) NULL,
        ADD COLUMN IF NOT EXISTS invoice_date DATE NULL,
        ADD COLUMN IF NOT EXISTS due_date DATE NULL,
        ADD COLUMN IF NOT EXISTS po_number VARCHAR(128) NULL,
        ADD COLUMN IF NOT EXISTS contract_reference VARCHAR(128) NULL,
        ADD COLUMN IF NOT EXISTS site_id INTEGER NULL,
        ADD COLUMN IF NOT EXISTS site_name VARCHAR(255) NULL,
        ADD COLUMN IF NOT EXISTS service_id INTEGER NULL,
        ADD COLUMN IF NOT EXISTS service_name VARCHAR(255) NULL,
        ADD COLUMN IF NOT EXISTS service_period_from DATE NULL,
        ADD COLUMN IF NOT EXISTS service_period_to DATE NULL,
        ADD COLUMN IF NOT EXISTS amount_excl_gst NUMERIC(14,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS gst_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS total_incl_gst NUMERIC(14,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(14,2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'issued',
        ADD COLUMN IF NOT EXISTS client_visible BOOLEAN NOT NULL DEFAULT TRUE;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_invoices_due_date ON public.invoices(due_date);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_invoices_invoice_number ON public.invoices(invoice_number);
      `);
      await this.dataSource.query(`
        UPDATE public.invoices
        SET invoice_number = CONCAT('INV-', id)
        WHERE invoice_number IS NULL OR TRIM(invoice_number) = '';
      `);
    } catch (e) {
      this.logger.warn(`invoices table patch: ${(e as Error).message}`);
    }
  }

  private async ensureConsumablesTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumables (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          unit VARCHAR(64) NOT NULL DEFAULT 'each',
          description TEXT NULL,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumables_name ON public.consumables(name);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumables
        ADD COLUMN IF NOT EXISTS stock_code VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumables
        ADD COLUMN IF NOT EXISTS category VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumables_stock_code ON public.consumables(stock_code);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumables_category ON public.consumables(category);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumable_deliveries (
          id SERIAL PRIMARY KEY,
          customer_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
          customer_name VARCHAR(255) NOT NULL DEFAULT '',
          company_name VARCHAR(255) NOT NULL DEFAULT '',
          site_name VARCHAR(255) NOT NULL DEFAULT '',
          subject VARCHAR(500) NOT NULL,
          notes TEXT NULL,
          items_json TEXT NOT NULL DEFAULT '[]',
          emailed_to VARCHAR(255) NULL,
          emailed_at TIMESTAMP NULL,
          email_status VARCHAR(32) NOT NULL DEFAULT 'pending',
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_deliveries_customer
        ON public.consumable_deliveries(customer_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_deliveries_created
        ON public.consumable_deliveries(created_at DESC);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_deliveries
        ALTER COLUMN emailed_to TYPE TEXT USING emailed_to::text;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_delivery_events
        ALTER COLUMN emailed_to TYPE TEXT USING emailed_to::text;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_deliveries
        ADD COLUMN IF NOT EXISTS emailed_cc TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_deliveries
        ADD COLUMN IF NOT EXISTS email_error TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_deliveries
        ADD COLUMN IF NOT EXISTS supplier_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_deliveries
        ADD COLUMN IF NOT EXISTS company_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_deliveries
        ALTER COLUMN customer_id DROP NOT NULL;
      `);
      await this.dataSource.query(`
        DO $$ BEGIN
          ALTER TABLE public.consumable_deliveries
          DROP CONSTRAINT IF EXISTS consumable_deliveries_customer_id_fkey;
        EXCEPTION WHEN undefined_object THEN NULL;
        END $$;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_deliveries_supplier
        ON public.consumable_deliveries(supplier_id);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumable_delivery_items (
          id SERIAL PRIMARY KEY,
          delivery_id INTEGER NOT NULL REFERENCES public.consumable_deliveries(id) ON DELETE CASCADE,
          consumable_id INTEGER NULL,
          name VARCHAR(255) NOT NULL,
          unit VARCHAR(64) NOT NULL DEFAULT 'each',
          quantity NUMERIC(12, 2) NOT NULL DEFAULT 1,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_delivery_items_delivery
        ON public.consumable_delivery_items(delivery_id);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_delivery_items
        ADD COLUMN IF NOT EXISTS stock_code VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumable_delivery_events (
          id SERIAL PRIMARY KEY,
          delivery_id INTEGER NOT NULL REFERENCES public.consumable_deliveries(id) ON DELETE CASCADE,
          action VARCHAR(40) NOT NULL,
          actor_id INTEGER NULL REFERENCES public.users(id) ON DELETE SET NULL,
          emailed_to VARCHAR(255) NULL,
          emailed_cc TEXT NULL,
          detail TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_delivery_events_delivery
        ON public.consumable_delivery_events(delivery_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumable_email_settings (
          id SERIAL PRIMARY KEY,
          logo_url TEXT NULL,
          brand_name VARCHAR(255) NOT NULL DEFAULT 'SERVICELINK',
          slogan VARCHAR(255) NOT NULL DEFAULT 'YOUR PARTNER IN FACILITIES',
          contact_name VARCHAR(255) NOT NULL DEFAULT 'Brendan Godfrey',
          contact_title VARCHAR(255) NOT NULL DEFAULT 'Facilities Helpdesk',
          address TEXT NULL,
          mobile VARCHAR(64) NULL,
          email VARCHAR(255) NULL,
          website VARCHAR(255) NULL,
          footer_text TEXT NULL,
          intro_text TEXT NULL,
          closing_text TEXT NULL,
          updated_by INTEGER NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_email_settings
        ADD COLUMN IF NOT EXISTS signature_html TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_email_settings
        ADD COLUMN IF NOT EXISTS body_html TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_email_settings
        ADD COLUMN IF NOT EXISTS logo_width INTEGER NULL DEFAULT 140;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_email_settings
        ADD COLUMN IF NOT EXISTS logo_height INTEGER NULL DEFAULT 72;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_email_settings
        ADD COLUMN IF NOT EXISTS heading_text TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_email_settings
        ALTER COLUMN heading_text TYPE TEXT USING heading_text::text;
      `);
      await this.dataSource.query(`
        INSERT INTO public.consumable_email_settings (
          id, brand_name, slogan, contact_name, contact_title, address, mobile, email, website,
          footer_text, intro_text, closing_text, signature_html
        )
        SELECT
          1,
          'SERVICELINK',
          'YOUR PARTNER IN FACILITIES',
          'Brendan Godfrey',
          'Facilities Helpdesk',
          '309/49-51, Queens Rd Five Dock NSW 2046',
          '0424 166 776',
          'helpdesk@servicelink.net.au',
          'www.servicelink.net.au',
          'Servicelink provides comprehensive facilities and support services, committed to maintaining safe, compliant, and well-managed environments that support daily operations and community use.',
          '<p>Please find the consumables list below.</p>',
          '<p>If you have any questions, reply to this email or contact us using the details below.</p>',
          NULL
        WHERE NOT EXISTS (SELECT 1 FROM public.consumable_email_settings WHERE id = 1);
      `);
      // Backfill line items from legacy items_json once (only when no rows exist yet).
      await this.dataSource.query(`
        INSERT INTO public.consumable_delivery_items
          (delivery_id, consumable_id, name, unit, quantity, sort_order)
        SELECT d.id,
          NULLIF((elem->>'consumableId')::text, '')::int,
          COALESCE(NULLIF(elem->>'name', ''), 'Item'),
          COALESCE(NULLIF(elem->>'unit', ''), 'each'),
          GREATEST(COALESCE(NULLIF(elem->>'quantity', '')::numeric, 1), 0.01),
          (ord.ord - 1)
        FROM public.consumable_deliveries d
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE
            WHEN d.items_json IS NULL OR btrim(d.items_json) = '' THEN '[]'::jsonb
            ELSE d.items_json::jsonb
          END
        ) WITH ORDINALITY AS ord(elem, ord)
        WHERE NOT EXISTS (
          SELECT 1 FROM public.consumable_delivery_items i WHERE i.delivery_id = d.id
        )
        AND jsonb_typeof(
          CASE
            WHEN d.items_json IS NULL OR btrim(d.items_json) = '' THEN '[]'::jsonb
            ELSE d.items_json::jsonb
          END
        ) = 'array';
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumable_suppliers (
          id SERIAL PRIMARY KEY,
          company_id INTEGER NULL REFERENCES public.customer_companies(id) ON DELETE SET NULL,
          name VARCHAR(255) NOT NULL,
          contact_name VARCHAR(255) NULL,
          email VARCHAR(255) NULL,
          phone VARCHAR(64) NULL,
          address TEXT NULL,
          website VARCHAR(255) NULL,
          notes TEXT NULL,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_suppliers
        ADD COLUMN IF NOT EXISTS company_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.consumable_suppliers
        ADD COLUMN IF NOT EXISTS category VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_suppliers_name
        ON public.consumable_suppliers(name);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_suppliers_category
        ON public.consumable_suppliers(category);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_suppliers_company
        ON public.consumable_suppliers(company_id);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.consumable_delivery_customer_visibility (
          delivery_id INTEGER NOT NULL REFERENCES public.consumable_deliveries(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
          hidden_at TIMESTAMP NULL,
          cleared_at TIMESTAMP NULL,
          PRIMARY KEY (delivery_id, user_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_consumable_delivery_customer_visibility_user
        ON public.consumable_delivery_customer_visibility(user_id);
      `);
      this.logger.log('consumables tables ensured');
    } catch (e) {
      this.logger.warn(`consumables table patch: ${(e as Error).message}`);
    }
  }

  private async ensurePpeTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ppe_items (
          id SERIAL PRIMARY KEY,
          ppe_code VARCHAR(32) NOT NULL,
          name VARCHAR(255) NOT NULL,
          category VARCHAR(128) NOT NULL,
          icon_key VARCHAR(64) NOT NULL DEFAULT 'general',
          photo TEXT NULL,
          manufacturer VARCHAR(128) NULL,
          model VARCHAR(128) NULL,
          serial VARCHAR(128) NULL,
          size VARCHAR(64) NULL,
          standard VARCHAR(128) NULL,
          supplier VARCHAR(255) NULL,
          purchase_date DATE NULL,
          unit_cost DECIMAL(12,2) NULL,
          total INTEGER NOT NULL DEFAULT 0,
          issued INTEGER NOT NULL DEFAULT 0,
          min INTEGER NOT NULL DEFAULT 0,
          location VARCHAR(255) NULL,
          expiry DATE NULL,
          condition VARCHAR(64) NOT NULL DEFAULT 'Good',
          documents TEXT NULL,
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_ppe_items_code
        ON public.ppe_items(ppe_code) WHERE deleted_at IS NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ppe_allocations (
          id SERIAL PRIMARY KEY,
          allocation_code VARCHAR(32) NOT NULL,
          ppe_item_id INTEGER NOT NULL,
          item_name VARCHAR(255) NOT NULL,
          employee_id VARCHAR(64) NULL,
          employee_name VARCHAR(255) NOT NULL,
          company VARCHAR(255) NULL,
          job_site VARCHAR(255) NULL,
          quantity INTEGER NOT NULL DEFAULT 1,
          size VARCHAR(64) NULL,
          issue_date DATE NULL,
          issued_by VARCHAR(255) NULL,
          condition_at_issue VARCHAR(64) NULL,
          acknowledgement TEXT NULL,
          return_date DATE NULL,
          replacement_due DATE NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'Issued',
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ppe_inspections (
          id SERIAL PRIMARY KEY,
          inspection_code VARCHAR(32) NOT NULL,
          ppe_item_id INTEGER NOT NULL,
          item_name VARCHAR(255) NOT NULL,
          serial VARCHAR(128) NULL,
          assigned_employee VARCHAR(255) NULL,
          job_site VARCHAR(255) NULL,
          inspection_date DATE NULL,
          inspection_type VARCHAR(64) NULL,
          inspector VARCHAR(255) NULL,
          condition VARCHAR(64) NULL,
          checklist TEXT NULL,
          defects TEXT NULL,
          corrective_actions TEXT NULL,
          photos TEXT NULL,
          next_date DATE NULL,
          result VARCHAR(64) NULL,
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ppe_movements (
          id SERIAL PRIMARY KEY,
          movement_code VARCHAR(32) NOT NULL,
          ppe_item_id INTEGER NOT NULL,
          item_name VARCHAR(255) NOT NULL,
          movement_date DATE NULL,
          type VARCHAR(64) NOT NULL,
          quantity INTEGER NOT NULL DEFAULT 0,
          previous_stock INTEGER NOT NULL DEFAULT 0,
          updated_stock INTEGER NOT NULL DEFAULT 0,
          supplier VARCHAR(255) NULL,
          location VARCHAR(255) NULL,
          processed_by VARCHAR(255) NULL,
          invoice VARCHAR(128) NULL,
          notes TEXT NULL,
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      this.logger.log('ppe tables ensured');
    } catch (e) {
      this.logger.warn(`ppe table patch: ${(e as Error).message}`);
    }
  }

  private async ensureStaffCredentialsTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.staff_credential_categories (
          slug VARCHAR(80) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          documents TEXT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL,
          deleted_at TIMESTAMP NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.staff_credential_roles (
          id SERIAL PRIMARY KEY,
          role VARCHAR(80) NOT NULL UNIQUE,
          category_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          enforced BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.staff_credential_register (
          id SERIAL PRIMARY KEY,
          staff_user_id INTEGER NOT NULL UNIQUE,
          staff_name VARCHAR(255) NOT NULL,
          role VARCHAR(80) NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.staff_credential_register
        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.staff_credential_register
        ADD COLUMN IF NOT EXISTS dismissed_category_slugs JSONB NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.staff_credential_register
        ADD COLUMN IF NOT EXISTS roles JSONB NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.staff_credential_register
        SET roles = jsonb_build_array(TRIM(role))
        WHERE role IS NOT NULL
          AND TRIM(role) <> ''
          AND (roles IS NULL OR roles = 'null'::jsonb OR roles = '[]'::jsonb);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.staff_credential_docs (
          id SERIAL PRIMARY KEY,
          staff_user_id INTEGER NOT NULL,
          category_slug VARCHAR(80) NOT NULL,
          details TEXT NULL,
          status VARCHAR(40) NOT NULL,
          issue_date DATE NULL,
          expiry_date DATE NULL,
          attachment_name VARCHAR(255) NULL,
          attachment_url TEXT NULL,
          attachment_kind VARCHAR(20) NULL,
          verified BOOLEAN NOT NULL DEFAULT false,
          verified_by VARCHAR(255) NULL,
          verified_at DATE NULL,
          verification_notes TEXT NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_credential_docs_staff
        ON public.staff_credential_docs(staff_user_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_staff_credential_docs_deleted
        ON public.staff_credential_docs(deleted_at);
      `);
      this.logger.log('staff credentials tables ensured');
    } catch (e) {
      this.logger.warn(`staff credentials table patch: ${(e as Error).message}`);
    }
  }

  private async ensureStaffRatingOptionsTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.staff_rating_options (
          id SERIAL PRIMARY KEY,
          label VARCHAR(40) NOT NULL UNIQUE,
          sort_order INTEGER NOT NULL DEFAULT 100,
          is_default BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        INSERT INTO public.staff_rating_options (label, sort_order, is_default)
        VALUES
          ('1', 1, true),
          ('2', 2, true),
          ('3', 3, true),
          ('Other', 4, true)
        ON CONFLICT (label) DO NOTHING;
      `);
      this.logger.log('staff rating options table ensured');
    } catch (e) {
      this.logger.warn(`staff rating options table patch: ${(e as Error).message}`);
    }
  }

  private async ensureAssetsTable(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.assets (
          id SERIAL PRIMARY KEY,
          name VARCHAR(500) NOT NULL,
          asset_tag VARCHAR(120) NULL,
          category VARCHAR(255) NULL,
          ownership_type VARCHAR(40) NOT NULL DEFAULT 'client',
          client_visible BOOLEAN NOT NULL DEFAULT true,
          owner_company_id INTEGER NULL,
          managing_company_id INTEGER NULL,
          status VARCHAR(40) NOT NULL DEFAULT 'active',
          company_id INTEGER NOT NULL REFERENCES public.customer_companies(id) ON DELETE RESTRICT,
          company_name VARCHAR(255) NOT NULL DEFAULT '',
          site_id INTEGER NULL,
          site_name VARCHAR(255) NULL,
          location_detail VARCHAR(500) NULL,
          gps_location VARCHAR(64) NULL,
          manufacturer VARCHAR(255) NULL,
          model VARCHAR(255) NULL,
          serial_number VARCHAR(255) NULL,
          install_date DATE NULL,
          warranty_expiry DATE NULL,
          condition VARCHAR(40) NULL,
          notes TEXT NULL,
          attach_files VARCHAR(8000) NOT NULL DEFAULT '[]',
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.assets
        ADD COLUMN IF NOT EXISTS gps_location VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.assets
        ADD COLUMN IF NOT EXISTS ownership_type VARCHAR(40) NOT NULL DEFAULT 'client';
      `);
      await this.dataSource.query(`
        ALTER TABLE public.assets
        ADD COLUMN IF NOT EXISTS client_visible BOOLEAN NOT NULL DEFAULT true;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.assets
        ADD COLUMN IF NOT EXISTS owner_company_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.assets
        ADD COLUMN IF NOT EXISTS managing_company_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.assets
        SET ownership_type = 'client'
        WHERE ownership_type IS NULL OR TRIM(ownership_type) = '';
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_assets_company_id ON public.assets(company_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_assets_ownership_type ON public.assets(ownership_type);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_assets_client_visible ON public.assets(client_visible);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_assets_deleted_at ON public.assets(deleted_at);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_assets_created_at ON public.assets(created_at DESC);
      `);
      this.logger.log('assets table ensured');
    } catch (e) {
      this.logger.warn(`assets table patch: ${(e as Error).message}`);
    }
  }

  private async ensureAssetAndPpeCategoryTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.asset_categories (
          id SERIAL PRIMARY KEY,
          organisation_id INTEGER NULL,
          company_id INTEGER NULL,
          name VARCHAR(255) NOT NULL,
          description TEXT NULL,
          icon_key VARCHAR(64) NULL,
          is_active BOOLEAN NOT NULL DEFAULT true,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_asset_categories_name_scope
        ON public.asset_categories (LOWER(name), COALESCE(company_id, 0))
        WHERE deleted_at IS NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.ppe_categories (
          id SERIAL PRIMARY KEY,
          organisation_id INTEGER NULL,
          company_id INTEGER NULL,
          name VARCHAR(255) NOT NULL,
          description TEXT NULL,
          icon_key VARCHAR(64) NULL,
          is_active BOOLEAN NOT NULL DEFAULT true,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_ppe_categories_name_scope
        ON public.ppe_categories (LOWER(name), COALESCE(company_id, 0))
        WHERE deleted_at IS NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.assets
        ADD COLUMN IF NOT EXISTS category_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.ppe_items
        ADD COLUMN IF NOT EXISTS category_id INTEGER NULL;
      `);

      const assetDefaults = [
        'Building Infrastructure',
        'HVAC & Mechanical',
        'Electrical Systems',
        'Plumbing Systems',
        'Fire Protection',
        'Cleaning Equipment',
        'Grounds Equipment',
        'Arboriculture Equipment',
        'Tools & Machinery',
        'Vehicles & Fleet',
        'IT & Technology',
        'Furniture & Fixtures',
        'Security Systems',
        'Solar & Energy Systems',
        'Site Infrastructure',
        'Other Assets',
      ];
      for (const name of assetDefaults) {
        await this.dataSource.query(
          `
          INSERT INTO public.asset_categories (name, is_active, created_at, updated_at, created_by, updated_by)
          SELECT $1, true, NOW(), NOW(), 0, 0
          WHERE NOT EXISTS (
            SELECT 1 FROM public.asset_categories
            WHERE deleted_at IS NULL AND company_id IS NULL AND LOWER(name) = LOWER($1)
          )
          `,
          [name],
        );
      }
      await this.dataSource.query(`
        INSERT INTO public.asset_categories (name, is_active, created_at, updated_at, created_by, updated_by)
        SELECT DISTINCT TRIM(a.category), true, NOW(), NOW(), 0, 0
        FROM public.assets a
        WHERE a.category IS NOT NULL AND TRIM(a.category) <> ''
          AND NOT EXISTS (
            SELECT 1 FROM public.asset_categories c
            WHERE c.deleted_at IS NULL AND c.company_id IS NULL
              AND LOWER(c.name) = LOWER(TRIM(a.category))
          )
      `);
      await this.dataSource.query(`
        UPDATE public.assets a
        SET category_id = c.id
        FROM public.asset_categories c
        WHERE a.category_id IS NULL
          AND a.category IS NOT NULL AND TRIM(a.category) <> ''
          AND c.deleted_at IS NULL AND c.company_id IS NULL
          AND LOWER(c.name) = LOWER(TRIM(a.category))
      `);

      const ppeDefaults = [
        'Head Protection',
        'Eye Protection',
        'Face Protection',
        'Hearing Protection',
        'Respiratory Protection',
        'Hand Protection',
        'Foot Protection',
        'Body Protection',
        'Fall Protection',
        'Chemical Protection',
        'Electrical Protection',
        'Sun Protection',
        'Tree Work Protection',
        'Weather Protection',
        'Knee Protection',
      ];
      for (const name of ppeDefaults) {
        await this.dataSource.query(
          `
          INSERT INTO public.ppe_categories (name, is_active, created_at, updated_at, created_by, updated_by)
          SELECT $1, true, NOW(), NOW(), 0, 0
          WHERE NOT EXISTS (
            SELECT 1 FROM public.ppe_categories
            WHERE deleted_at IS NULL AND company_id IS NULL AND LOWER(name) = LOWER($1)
          )
          `,
          [name],
        );
      }
      await this.dataSource.query(`
        INSERT INTO public.ppe_categories (name, is_active, created_at, updated_at, created_by, updated_by)
        SELECT DISTINCT TRIM(p.category), true, NOW(), NOW(), 0, 0
        FROM public.ppe_items p
        WHERE p.category IS NOT NULL AND TRIM(p.category) <> ''
          AND NOT EXISTS (
            SELECT 1 FROM public.ppe_categories c
            WHERE c.deleted_at IS NULL AND c.company_id IS NULL
              AND LOWER(c.name) = LOWER(TRIM(p.category))
          )
      `);
      await this.dataSource.query(`
        UPDATE public.ppe_items p
        SET category_id = c.id
        FROM public.ppe_categories c
        WHERE p.category_id IS NULL
          AND p.category IS NOT NULL AND TRIM(p.category) <> ''
          AND c.deleted_at IS NULL AND c.company_id IS NULL
          AND LOWER(c.name) = LOWER(TRIM(p.category))
      `);

      this.logger.log('asset_categories + ppe_categories tables ensured');
    } catch (e) {
      this.logger.warn(`asset/ppe category tables patch: ${(e as Error).message}`);
    }
  }

  private async ensureAssetOpsTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.asset_maintenance (
          id SERIAL PRIMARY KEY,
          maintenance_code VARCHAR(32) NOT NULL,
          asset_id INTEGER NOT NULL,
          asset_code VARCHAR(64) NULL,
          asset_name VARCHAR(255) NOT NULL,
          type VARCHAR(64) NOT NULL DEFAULT 'Preventive',
          description TEXT NULL,
          scheduled_date DATE NULL,
          completed_date DATE NULL,
          technician VARCHAR(255) NULL,
          provider VARCHAR(255) NULL,
          labour_cost DECIMAL(12,2) NULL,
          parts_cost DECIMAL(12,2) NULL,
          total_cost DECIMAL(12,2) NULL,
          checklist TEXT NULL,
          photos TEXT NULL,
          documents TEXT NULL,
          next_date DATE NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'Scheduled',
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.asset_inspections (
          id SERIAL PRIMARY KEY,
          inspection_code VARCHAR(32) NOT NULL,
          asset_id INTEGER NOT NULL,
          asset_code VARCHAR(64) NULL,
          asset_name VARCHAR(255) NOT NULL,
          inspection_type VARCHAR(64) NULL,
          inspection_date DATE NULL,
          inspector VARCHAR(255) NULL,
          checklist TEXT NULL,
          condition VARCHAR(64) NULL,
          defects TEXT NULL,
          risk VARCHAR(32) NULL,
          actions TEXT NULL,
          photos TEXT NULL,
          next_inspection DATE NULL,
          result VARCHAR(64) NULL,
          signature TEXT NULL,
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.asset_allocations (
          id SERIAL PRIMARY KEY,
          allocation_code VARCHAR(32) NOT NULL,
          asset_id INTEGER NOT NULL,
          asset_code VARCHAR(64) NULL,
          asset_name VARCHAR(255) NOT NULL,
          employee_name VARCHAR(255) NOT NULL,
          company VARCHAR(255) NULL,
          customer VARCHAR(255) NULL,
          job_site VARCHAR(255) NULL,
          allocation_date DATE NULL,
          expected_return DATE NULL,
          actual_return DATE NULL,
          condition_at_issue VARCHAR(64) NULL,
          condition_at_return VARCHAR(64) NULL,
          issued_by VARCHAR(255) NULL,
          acknowledgement TEXT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'Assigned',
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.asset_movements (
          id SERIAL PRIMARY KEY,
          movement_code VARCHAR(32) NOT NULL,
          asset_id INTEGER NOT NULL,
          asset_code VARCHAR(64) NULL,
          asset_name VARCHAR(255) NOT NULL,
          type VARCHAR(64) NOT NULL DEFAULT 'Transferred',
          from_location VARCHAR(255) NULL,
          to_location VARCHAR(255) NULL,
          from_custodian VARCHAR(255) NULL,
          to_custodian VARCHAR(255) NULL,
          movement_date DATE NULL,
          authorised_by VARCHAR(255) NULL,
          reason TEXT NULL,
          notes TEXT NULL,
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.asset_lifecycle (
          id SERIAL PRIMARY KEY,
          lifecycle_code VARCHAR(32) NOT NULL,
          asset_id INTEGER NOT NULL,
          asset_code VARCHAR(64) NULL,
          asset_name VARCHAR(255) NOT NULL,
          purchase_cost DECIMAL(12,2) NULL,
          book_value DECIMAL(12,2) NULL,
          replacement_cost DECIMAL(12,2) NULL,
          useful_life VARCHAR(32) NULL,
          remaining_life VARCHAR(32) NULL,
          annual_maintenance DECIMAL(12,2) NULL,
          total_lifecycle DECIMAL(12,2) NULL,
          condition VARCHAR(64) NULL,
          criticality VARCHAR(32) NULL,
          priority VARCHAR(32) NULL,
          planned_year VARCHAR(16) NULL,
          capital_budget DECIMAL(12,2) NULL,
          disposal_date DATE NULL,
          disposal_method VARCHAR(64) NULL,
          residual_value DECIMAL(12,2) NULL,
          company_id INTEGER NULL,
          deleted_at TIMESTAMP NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
          created_by INTEGER NULL,
          updated_by INTEGER NULL
        );
      `);
      this.logger.log('asset ops tables ensured');
    } catch (e) {
      this.logger.warn(`asset ops table patch: ${(e as Error).message}`);
    }
  }

  private async ensureTrainingTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_modules (
          id SERIAL PRIMARY KEY,
          code VARCHAR(40) NOT NULL UNIQUE,
          title VARCHAR(255) NOT NULL,
          description TEXT NULL,
          duration_mins INTEGER NOT NULL DEFAULT 30,
          sort_order INTEGER NOT NULL DEFAULT 0,
          status SMALLINT NOT NULL DEFAULT 1,
          source_file VARCHAR(255) NULL,
          module_kind VARCHAR(20) NOT NULL DEFAULT 'TRAINING',
          site_id INTEGER NULL,
          site_name VARCHAR(255) NULL,
          validity_days INTEGER NULL,
          pass_percent INTEGER NOT NULL DEFAULT 80,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_modules
          ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL,
          ADD COLUMN IF NOT EXISTS module_kind VARCHAR(20) NOT NULL DEFAULT 'TRAINING',
          ADD COLUMN IF NOT EXISTS site_id INTEGER NULL,
          ADD COLUMN IF NOT EXISTS site_name VARCHAR(255) NULL,
          ADD COLUMN IF NOT EXISTS validity_days INTEGER NULL,
          ADD COLUMN IF NOT EXISTS pass_percent INTEGER NOT NULL DEFAULT 80;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_topics (
          id SERIAL PRIMARY KEY,
          module_id INTEGER NOT NULL REFERENCES public.training_modules(id) ON DELETE CASCADE,
          title VARCHAR(255) NOT NULL,
          body TEXT NOT NULL,
          image_url VARCHAR(1000) NULL,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_topics
          ADD COLUMN IF NOT EXISTS image_url VARCHAR(1000) NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_training_topics_module
          ON public.training_topics(module_id, sort_order);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_questions (
          id SERIAL PRIMARY KEY,
          module_id INTEGER NOT NULL REFERENCES public.training_modules(id) ON DELETE CASCADE,
          type VARCHAR(20) NOT NULL,
          prompt TEXT NOT NULL,
          options JSONB NOT NULL DEFAULT '[]'::jsonb,
          correct_key VARCHAR(20) NULL,
          answer_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
          reviewed_at TIMESTAMPTZ NULL,
          reviewed_by INTEGER NULL,
          sort_order INTEGER NOT NULL DEFAULT 0
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_questions
          ADD COLUMN IF NOT EXISTS answer_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
          ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ NULL,
          ADD COLUMN IF NOT EXISTS reviewed_by INTEGER NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_training_questions_module
          ON public.training_questions(module_id, sort_order);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_progress (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL,
          module_id INTEGER NOT NULL REFERENCES public.training_modules(id) ON DELETE CASCADE,
          status VARCHAR(40) NOT NULL DEFAULT 'not_started',
          completed_topic_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          quiz_attempts INTEGER NOT NULL DEFAULT 0,
          best_score INTEGER NULL,
          best_total INTEGER NULL,
          started_at TIMESTAMPTZ NULL,
          topics_completed_at TIMESTAMPTZ NULL,
          passed_at TIMESTAMPTZ NULL,
          expires_at TIMESTAMPTZ NULL,
          certificate_url VARCHAR(1000) NULL,
          certificate_code VARCHAR(64) NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, module_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_progress
          ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL,
          ADD COLUMN IF NOT EXISTS certificate_url VARCHAR(1000) NULL,
          ADD COLUMN IF NOT EXISTS certificate_code VARCHAR(64) NULL,
          ADD COLUMN IF NOT EXISTS current_topic_id INTEGER NULL,
          ADD COLUMN IF NOT EXISTS quiz_draft JSONB NOT NULL DEFAULT '{}'::jsonb;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_training_progress_user
          ON public.training_progress(user_id);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_quiz_attempts (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL,
          module_id INTEGER NOT NULL REFERENCES public.training_modules(id) ON DELETE CASCADE,
          score INTEGER NOT NULL,
          total INTEGER NOT NULL,
          passed BOOLEAN NOT NULL DEFAULT FALSE,
          answers JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_training_attempts_user_module
          ON public.training_quiz_attempts(user_id, module_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_assignments (
          id SERIAL PRIMARY KEY,
          module_id INTEGER NOT NULL REFERENCES public.training_modules(id) ON DELETE CASCADE,
          staff_id INTEGER NULL,
          site_id INTEGER NULL,
          site_name VARCHAR(255) NULL,
          due_at TIMESTAMPTZ NULL,
          notes TEXT NULL,
          assigned_by INTEGER NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_training_assignments_module
          ON public.training_assignments(module_id);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_assignments
          ADD COLUMN IF NOT EXISTS issue_certificate BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_assignments
          ADD COLUMN IF NOT EXISTS certificate_id INTEGER NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_staff_certificates (
          staff_id INTEGER PRIMARY KEY,
          module_ids JSONB NOT NULL DEFAULT '[]',
          certificate_url VARCHAR(1000) NULL,
          certificate_code VARCHAR(64) NULL,
          issued_at TIMESTAMPTZ NULL
        );
      `);
      await this.dataSource.query(`
        UPDATE public.training_modules
        SET validity_days = 365
        WHERE validity_days IS NULL AND UPPER(COALESCE(module_kind,'TRAINING')) = 'TRAINING';
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_settings (
          setting_key VARCHAR(80) PRIMARY KEY,
          setting_value VARCHAR(255) NOT NULL
        );
      `);
      await this.dataSource.query(`
        INSERT INTO public.training_settings (setting_key, setting_value)
        VALUES ('certificate_modules_required', '1')
        ON CONFLICT (setting_key) DO NOTHING;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_certificates (
          id SERIAL PRIMARY KEY,
          title VARCHAR(255) NOT NULL,
          description TEXT NULL,
          module_ids JSONB NOT NULL DEFAULT '[]',
          layout JSONB NOT NULL DEFAULT '{}',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_certificates
          ADD COLUMN IF NOT EXISTS layout JSONB NOT NULL DEFAULT '{}';
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_certificates
          ADD COLUMN IF NOT EXISTS description TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_certificates
          ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_certificates
          ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_certificate_templates (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          layout JSONB NOT NULL DEFAULT '{}',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.training_certificate_awards (
          id SERIAL PRIMARY KEY,
          certificate_id INTEGER NOT NULL REFERENCES public.training_certificates(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL,
          module_ids JSONB NOT NULL DEFAULT '[]',
          certificate_url VARCHAR(1000) NULL,
          certificate_code VARCHAR(64) NULL,
          issued_at TIMESTAMPTZ NULL,
          UNIQUE (certificate_id, user_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.training_certificate_awards
          ADD COLUMN IF NOT EXISTS module_ids JSONB NOT NULL DEFAULT '[]';
      `);
      this.logger.log('training tables ensured');
    } catch (e) {
      this.logger.warn(`training tables patch: ${(e as Error).message}`);
    }
  }

  private async ensureToolboxTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.toolbox_talks (
          id SERIAL PRIMARY KEY,
          code VARCHAR(40) NOT NULL UNIQUE,
          title VARCHAR(255) NOT NULL,
          brief TEXT NOT NULL,
          points JSONB NOT NULL DEFAULT '[]'::jsonb,
          duration_mins INTEGER NOT NULL DEFAULT 10,
          sort_order INTEGER NOT NULL DEFAULT 0,
          status SMALLINT NOT NULL DEFAULT 1
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_talks
        ADD COLUMN IF NOT EXISTS image_url VARCHAR(1000) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_talks
        ALTER COLUMN image_url TYPE VARCHAR(1000);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_talks
        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.toolbox_sessions (
          id SERIAL PRIMARY KEY,
          talk_id INTEGER NOT NULL REFERENCES public.toolbox_talks(id) ON DELETE CASCADE,
          site_id INTEGER NULL,
          site_name VARCHAR(255) NULL,
          delivered_by INTEGER NULL,
          delivered_at TIMESTAMPTZ NOT NULL,
          notes TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_toolbox_sessions_delivered
          ON public.toolbox_sessions(delivered_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.toolbox_attendance (
          id SERIAL PRIMARY KEY,
          session_id INTEGER NOT NULL REFERENCES public.toolbox_sessions(id) ON DELETE CASCADE,
          staff_id INTEGER NOT NULL,
          acknowledged_at TIMESTAMPTZ NULL,
          signature_name VARCHAR(255) NULL,
          UNIQUE (session_id, staff_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_attendance
          ADD COLUMN IF NOT EXISTS signature_name VARCHAR(255) NULL,
          ADD COLUMN IF NOT EXISTS recorded_by VARCHAR(20) NULL;
      `);
      await this.dataSource.query(`
        UPDATE public.toolbox_attendance
        SET recorded_by = 'office'
        WHERE acknowledged_at IS NOT NULL
          AND recorded_by IS NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_sessions
          ADD COLUMN IF NOT EXISTS minutes TEXT NULL,
          ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.toolbox_signoffs (
          id SERIAL PRIMARY KEY,
          talk_id INTEGER NOT NULL REFERENCES public.toolbox_talks(id) ON DELETE CASCADE,
          staff_id INTEGER NOT NULL,
          signature_name VARCHAR(255) NOT NULL,
          signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (talk_id, staff_id)
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_signoffs
          ADD COLUMN IF NOT EXISTS minutes TEXT NULL,
          ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL,
          ADD COLUMN IF NOT EXISTS form_title TEXT NULL,
          ADD COLUMN IF NOT EXISTS printed_name VARCHAR(255) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_sessions
          ADD COLUMN IF NOT EXISTS form_title TEXT NULL,
          ADD COLUMN IF NOT EXISTS led_by_name VARCHAR(255) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.toolbox_attendance
          ADD COLUMN IF NOT EXISTS printed_name VARCHAR(255) NULL;
      `);
      const { TOOLBOX_SEEDS } = await import('../toolbox/toolbox-talks.seed');
      for (const seed of TOOLBOX_SEEDS) {
        await this.dataSource.query(
          `INSERT INTO public.toolbox_talks (code, title, brief, points, duration_mins, sort_order, status, image_url)
           SELECT $1::varchar, $2::varchar, $3::text, $4::jsonb, $5::int, $6::int, 1, $7::varchar
           WHERE NOT EXISTS (SELECT 1 FROM public.toolbox_talks WHERE code = $1::varchar)`,
          [seed.code, seed.title, seed.brief, JSON.stringify(seed.points), seed.durationMins, seed.sortOrder, seed.imageUrl || null],
        );
        await this.dataSource.query(
          `UPDATE public.toolbox_talks
           SET title = $2::varchar, brief = $3::text, points = $4::jsonb, duration_mins = $5::int,
               image_url = COALESCE(NULLIF(image_url, ''), $6::varchar)
           WHERE code = $1::varchar AND (char_length(brief) < char_length($3::text) OR image_url IS NULL OR image_url = '')`,
          [seed.code, seed.title, seed.brief, JSON.stringify(seed.points), seed.durationMins, seed.imageUrl || null],
        );
      }
      this.logger.log('toolbox tables ensured');
    } catch (e) {
      this.logger.warn(`toolbox tables patch: ${(e as Error).message}`);
    }
  }

  /**
   * Ensure common report templates (esp. Public Amenities) include Site Name / Site Address
   * auto-merge fields, and backfill task site columns from sites master data.
   */
  private async ensureMonthlyReportEdits(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.monthly_report_edits (
          company_id INTEGER NOT NULL,
          month VARCHAR(7) NOT NULL,
          body JSONB NOT NULL,
          client_visible BOOLEAN NOT NULL DEFAULT false,
          deleted_at TIMESTAMPTZ NULL,
          purged_at TIMESTAMPTZ NULL,
          updated_by INTEGER NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (company_id, month)
        );
      `);
      await this.dataSource.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'monthly_report_edits' AND column_name = 'client_visible'
          ) THEN
            ALTER TABLE public.monthly_report_edits ADD COLUMN client_visible BOOLEAN NOT NULL DEFAULT false;
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'monthly_report_edits' AND column_name = 'deleted_at'
          ) THEN
            ALTER TABLE public.monthly_report_edits ADD COLUMN deleted_at TIMESTAMPTZ NULL;
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'monthly_report_edits' AND column_name = 'purged_at'
          ) THEN
            ALTER TABLE public.monthly_report_edits ADD COLUMN purged_at TIMESTAMPTZ NULL;
          END IF;
        END $$;
      `);
      this.logger.log('monthly report edits table ensured');
    } catch (e) {
      this.logger.warn(`monthly report edits patch: ${(e as Error).message}`);
    }
  }

  private async ensureFieldPhotos(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.field_photos (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL,
          file_url TEXT NOT NULL,
          address TEXT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      this.logger.log('field photos table ensured');
    } catch (e) {
      this.logger.warn(`field photos patch: ${(e as Error).message}`);
    }
  }

  private async ensureMeetings(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.meetings (
          id SERIAL PRIMARY KEY,
          room_name TEXT NOT NULL UNIQUE,
          host_user_id INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          ended_at TIMESTAMPTZ NULL
        );
      `);
      this.logger.log('meetings table ensured');
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.meeting_invites (
          id SERIAL PRIMARY KEY,
          meeting_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          invited_by INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (meeting_id, user_id)
        );
      `);
      this.logger.log('meeting invites table ensured');
      await this.dataSource.query(`
        DO $$
        DECLARE cname text;
        BEGIN
          SELECT con.conname INTO cname
          FROM pg_constraint con
          JOIN pg_class rel ON rel.oid = con.conrelid
          JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
          WHERE nsp.nspname = 'public'
            AND rel.relname = 'meetings'
            AND con.contype = 'u'
            AND pg_get_constraintdef(con.oid) ILIKE '%room_name%'
          LIMIT 1;
          IF cname IS NOT NULL THEN
            EXECUTE format('ALTER TABLE public.meetings DROP CONSTRAINT %I', cname);
          END IF;
        END $$;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.meeting_attendance (
          id SERIAL PRIMARY KEY,
          meeting_id INTEGER NOT NULL,
          user_id INTEGER NOT NULL,
          joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          left_at TIMESTAMPTZ NULL
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS meeting_attendance_meeting_id_idx
          ON public.meeting_attendance (meeting_id, joined_at);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.meetings
        ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS meetings_deleted_at_idx
          ON public.meetings (deleted_at);
      `);
      this.logger.log('meeting attendance table ensured');
    } catch (e) {
      this.logger.warn(`meetings patch: ${(e as Error).message}`);
    }
  }

  private async ensureReportTemplateSiteFields(): Promise<void> {
    try {
      await this.dataSource.query(`
        WITH targets AS (
          SELECT id
          FROM public.report_templates
          WHERE status IS DISTINCT FROM 0
            AND (
              id IN (70, 72)
              OR LOWER(COALESCE(name, '')) LIKE '%public amenities%'
              OR LOWER(COALESCE(name, '')) LIKE '%amenities cleaning%'
            )
        ),
        missing_name AS (
          SELECT t.id AS template_id
          FROM targets t
          WHERE NOT EXISTS (
            SELECT 1 FROM public.report_template_items i
            WHERE i.report_template_id = t.id
              AND (
                UPPER(COALESCE(i.type, '')) = '[SITE_NAME]'
                OR LOWER(TRIM(TRAILING ':' FROM COALESCE(i.name, ''))) = 'site name'
              )
          )
        )
        INSERT INTO public.report_template_items
          (report_template_id, name, type, "order", required, config)
        SELECT template_id, 'Site Name', '[SITE_NAME]', 1, false, '{}'::jsonb
        FROM missing_name
      `);
      await this.dataSource.query(`
        WITH targets AS (
          SELECT id
          FROM public.report_templates
          WHERE status IS DISTINCT FROM 0
            AND (
              id IN (70, 72)
              OR LOWER(COALESCE(name, '')) LIKE '%public amenities%'
              OR LOWER(COALESCE(name, '')) LIKE '%amenities cleaning%'
            )
        ),
        missing_addr AS (
          SELECT t.id AS template_id
          FROM targets t
          WHERE NOT EXISTS (
            SELECT 1 FROM public.report_template_items i
            WHERE i.report_template_id = t.id
              AND (
                UPPER(COALESCE(i.type, '')) = '[SITE_ADDRESS]'
                OR LOWER(TRIM(TRAILING ':' FROM COALESCE(i.name, ''))) = 'site address'
              )
          )
        )
        INSERT INTO public.report_template_items
          (report_template_id, name, type, "order", required, config)
        SELECT template_id, 'Site Address', '[SITE_ADDRESS]', 2, false, '{}'::jsonb
        FROM missing_addr
      `);
      await this.dataSource.query(`
        UPDATE public.user_tasks ut
        SET
          site_name = COALESCE(NULLIF(TRIM(ut.site_name), ''), s.name),
          site_address = COALESCE(NULLIF(TRIM(ut.site_address), ''), s.address_name)
        FROM public.sites s
        WHERE ut.site_id = s.id
          AND ut.site_id IS NOT NULL
          AND ut.site_id > 0
          AND (
            NULLIF(TRIM(ut.site_name), '') IS NULL
            OR NULLIF(TRIM(ut.site_address), '') IS NULL
          )
      `);
      this.logger.log('report template site fields ensured');
    } catch (e) {
      this.logger.warn(`report template site fields patch: ${(e as Error).message}`);
    }

    try {
      await this.dataSource.query(`
        ALTER TABLE public.sites
        ADD COLUMN IF NOT EXISTS dropdown_sort_order INT NULL;
      `);
      // One-time data seed for existing ServiceLink Bayside/Mascot layout.
      // Runtime sort uses this column only — not hardcoded client names.
      await this.dataSource.query(`
        UPDATE public.sites
        SET dropdown_sort_order = 10
        WHERE dropdown_sort_order IS NULL
          AND LOWER(TRIM(name)) = LOWER(TRIM('Bayside Public Amenities'));
      `);
      await this.dataSource.query(`
        UPDATE public.sites
        SET dropdown_sort_order = 20
        WHERE dropdown_sort_order IS NULL
          AND LOWER(TRIM(name)) = LOWER(TRIM('Mascot Public Amenities'));
      `);
      await this.dataSource.query(`
        UPDATE public.sites s
        SET dropdown_sort_order = 500
        WHERE s.dropdown_sort_order IS NULL
          AND EXISTS (
            SELECT 1
            FROM public.site_items si
            INNER JOIN public.users cu ON cu.id = si.customer_id AND cu.status <> 4
            LEFT JOIN public.customers cust ON cust.user_id = cu.id
            LEFT JOIN public.customer_companies cc
              ON cc.id = COALESCE(si.company_id, cust.company_id)
            WHERE si.site_id = s.id
              AND LOWER(TRIM(COALESCE(cc.name, cust.company_name, '')))
                = LOWER(TRIM('Bayside Council'))
          );
      `);
      this.logger.log('sites.dropdown_sort_order column + Bayside/Mascot seed ensured');
    } catch (e) {
      this.logger.warn(
        `sites.dropdown_sort_order patch: ${(e as Error).message}`,
      );
    }
  }

  /** Subscriber organisation foundation used by Library. Not a customer company. */
  private async ensureOrganisationTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.organisations (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          slug VARCHAR(120) NOT NULL,
          status VARCHAR(32) NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS organisations_slug_uq
        ON public.organisations (LOWER(slug));
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.organisation_memberships (
          id SERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          user_id INTEGER NOT NULL REFERENCES public.users(id),
          org_role VARCHAR(32) NOT NULL DEFAULT 'member',
          status VARCHAR(32) NOT NULL DEFAULT 'active',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (organisation_id, user_id)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS organisation_memberships_user_idx
        ON public.organisation_memberships (user_id, status);
      `);
      await this.dataSource.query(`
        INSERT INTO public.organisations (name, slug, status)
        SELECT
          COALESCE(
            NULLIF(TRIM((
              SELECT setting_value FROM public.settings
              WHERE setting_key = 'COMPANY_NAME'
              LIMIT 1
            )), ''),
            'Servicelink'
          ),
          'servicelink',
          'active'
        WHERE NOT EXISTS (SELECT 1 FROM public.organisations);
      `);
      await this.dataSource.query(`
        INSERT INTO public.organisation_memberships (organisation_id, user_id, org_role, status)
        SELECT o.id, u.id,
          CASE WHEN u.type = 3 THEN 'admin' ELSE 'member' END,
          'active'
        FROM public.users u
        CROSS JOIN public.organisations o
        WHERE o.slug = 'servicelink'
          AND COALESCE(u.status, 0) <> 4
          AND NOT EXISTS (
            SELECT 1 FROM public.organisation_memberships m
            WHERE m.organisation_id = o.id AND m.user_id = u.id
          );
      `);
      this.logger.log('organisations and memberships ensured');
    } catch (e) {
      this.logger.warn(`organisations patch: ${(e as Error).message}`);
    }
  }

  private async ensureLibraryTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_items (
          id SERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          parent_id INTEGER NULL REFERENCES public.library_items(id),
          name VARCHAR(255) NOT NULL,
          item_type VARCHAR(16) NOT NULL,
          mime_type VARCHAR(127) NULL,
          size_bytes BIGINT NULL,
          storage_key VARCHAR(512) NULL,
          created_by INTEGER NOT NULL,
          updated_by INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMPTZ NULL,
          deleted_by INTEGER NULL,
          original_parent_id INTEGER NULL,
          deletion_batch_id UUID NULL,
          CONSTRAINT library_items_type_chk CHECK (item_type IN ('folder', 'file')),
          CONSTRAINT library_items_not_self_chk CHECK (parent_id IS DISTINCT FROM id)
        );
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS library_items_active_name_uq
        ON public.library_items (
          organisation_id,
          COALESCE(parent_id, 0),
          LOWER(name)
        )
        WHERE deleted_at IS NULL;
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_items_parent_idx
        ON public.library_items (organisation_id, parent_id, deleted_at);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_items_deleted_idx
        ON public.library_items (organisation_id, deleted_at);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_items_batch_idx
        ON public.library_items (organisation_id, deletion_batch_id);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_items_name_idx
        ON public.library_items (organisation_id, LOWER(name));
      `);
      await this.dataSource.query(`
        ALTER TABLE public.library_items
        ADD COLUMN IF NOT EXISTS content_text TEXT NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.library_items
        ADD COLUMN IF NOT EXISTS content_index_version INTEGER NOT NULL DEFAULT 0;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_file_versions (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          item_id INTEGER NOT NULL REFERENCES public.library_items(id),
          version_no INTEGER NOT NULL,
          storage_key VARCHAR(512) NOT NULL,
          mime_type VARCHAR(127) NOT NULL,
          size_bytes BIGINT NOT NULL,
          checksum_sha256 CHAR(64) NULL,
          created_by INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (item_id, version_no)
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_file_versions_key_idx
        ON public.library_file_versions (organisation_id, storage_key);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_activity (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          user_id INTEGER NOT NULL,
          item_id INTEGER NULL,
          action VARCHAR(32) NOT NULL,
          details JSONB NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_activity_org_idx
        ON public.library_activity (organisation_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_activity_item_idx
        ON public.library_activity (organisation_id, item_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_permissions (
          id SERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          item_id INTEGER NOT NULL REFERENCES public.library_items(id),
          principal_type VARCHAR(16) NOT NULL,
          principal_id INTEGER NOT NULL,
          access VARCHAR(16) NOT NULL,
          created_by INTEGER NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_storage_cleanup (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          storage_key VARCHAR(512) NOT NULL,
          last_error TEXT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_settings (
          organisation_id INTEGER PRIMARY KEY REFERENCES public.organisations(id),
          max_file_mb INTEGER NOT NULL DEFAULT 25,
          storage_quota_bytes BIGINT NOT NULL DEFAULT 5368709120,
          allowed_types JSONB NOT NULL DEFAULT '["pdf","word","excel","powerpoint","images","zip","text","opendocument"]'::jsonb,
          deleted_retention VARCHAR(16) NOT NULL DEFAULT 'never',
          updated_by INTEGER NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT library_settings_retention_chk CHECK (deleted_retention IN ('never', '7', '30', '90', '365'))
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.library_settings_audit (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          user_id INTEGER NOT NULL,
          previous_values JSONB NOT NULL,
          new_values JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS library_settings_audit_org_idx
        ON public.library_settings_audit (organisation_id, created_at DESC);
      `);
      this.logger.log('library tables ensured');
    } catch (e) {
      this.logger.warn(`library tables patch: ${(e as Error).message}`);
    }
  }

  private async ensureActivityAuditTables(): Promise<void> {
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.activity_audit_settings (
          organisation_id INTEGER PRIMARY KEY REFERENCES public.organisations(id),
          timezone VARCHAR(64) NOT NULL DEFAULT 'Australia/Sydney',
          usage_retention_days INTEGER NOT NULL DEFAULT 90,
          login_retention_days INTEGER NOT NULL DEFAULT 365,
          audit_retention_days INTEGER NOT NULL DEFAULT 730,
          security_retention_days INTEGER NOT NULL DEFAULT 730,
          online_threshold_seconds INTEGER NOT NULL DEFAULT 300,
          updated_by INTEGER NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.user_login_history (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NULL REFERENCES public.organisations(id),
          user_id INTEGER NULL REFERENCES public.users(id),
          username_attempt VARCHAR(200) NULL,
          success BOOLEAN NOT NULL,
          failure_reason VARCHAR(64) NULL,
          ip_address VARCHAR(64) NULL,
          user_agent TEXT NULL,
          browser VARCHAR(80) NULL,
          operating_system VARCHAR(80) NULL,
          device_type VARCHAR(32) NULL,
          platform VARCHAR(32) NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS user_login_history_org_created_idx
        ON public.user_login_history (organisation_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS user_login_history_user_created_idx
        ON public.user_login_history (user_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.user_sessions (
          id UUID PRIMARY KEY,
          organisation_id INTEGER NULL REFERENCES public.organisations(id),
          user_id INTEGER NOT NULL REFERENCES public.users(id),
          access_token_hash CHAR(64) NULL,
          ip_address VARCHAR(64) NULL,
          user_agent TEXT NULL,
          browser VARCHAR(80) NULL,
          operating_system VARCHAR(80) NULL,
          device_type VARCHAR(32) NULL,
          platform VARCHAR(32) NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL,
          revoked_at TIMESTAMPTZ NULL,
          revoked_by INTEGER NULL,
          revoked_reason VARCHAR(64) NULL,
          status VARCHAR(16) NOT NULL DEFAULT 'active'
        );
      `);
      await this.dataSource.query(`
        ALTER TABLE public.activity_audit_settings
        ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'Australia/Sydney';
      `);
      await this.dataSource.query(`
        ALTER TABLE public.user_sessions
        ADD COLUMN IF NOT EXISTS revoked_reason VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.user_sessions
        ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS user_sessions_user_status_idx
        ON public.user_sessions (user_id, status, last_active_at DESC);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS user_sessions_org_status_idx
        ON public.user_sessions (organisation_id, status, last_active_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.user_activity_logs (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NULL REFERENCES public.organisations(id),
          user_id INTEGER NULL REFERENCES public.users(id),
          session_id UUID NULL,
          module VARCHAR(64) NOT NULL,
          action VARCHAR(64) NOT NULL,
          summary VARCHAR(255) NOT NULL,
          record_type VARCHAR(64) NULL,
          record_id VARCHAR(64) NULL,
          result VARCHAR(16) NOT NULL DEFAULT 'success',
          ip_address VARCHAR(64) NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS user_activity_logs_org_created_idx
        ON public.user_activity_logs (organisation_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS user_activity_logs_user_created_idx
        ON public.user_activity_logs (user_id, created_at DESC);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.user_activity_logs
        ADD COLUMN IF NOT EXISTS record_type VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.user_activity_logs
        ADD COLUMN IF NOT EXISTS session_id UUID NULL;
      `);
      await this.dataSource.query(`
        ALTER TABLE public.user_activity_logs
        ADD COLUMN IF NOT EXISTS result VARCHAR(16) NOT NULL DEFAULT 'success';
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.audit_logs (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NULL REFERENCES public.organisations(id),
          user_id INTEGER NULL REFERENCES public.users(id),
          module VARCHAR(64) NOT NULL,
          action VARCHAR(64) NOT NULL,
          record_type VARCHAR(64) NULL,
          record_id VARCHAR(64) NULL,
          result VARCHAR(16) NOT NULL DEFAULT 'success',
          previous_values JSONB NULL,
          new_values JSONB NULL,
          ip_address VARCHAR(64) NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS audit_logs_org_created_idx
        ON public.audit_logs (organisation_id, created_at DESC);
      `);
      await this.dataSource.query(`
        ALTER TABLE public.audit_logs
        ADD COLUMN IF NOT EXISTS record_type VARCHAR(64) NULL;
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.security_events (
          id BIGSERIAL PRIMARY KEY,
          organisation_id INTEGER NULL REFERENCES public.organisations(id),
          user_id INTEGER NULL REFERENCES public.users(id),
          event_type VARCHAR(64) NOT NULL,
          severity VARCHAR(16) NOT NULL DEFAULT 'medium',
          summary VARCHAR(255) NOT NULL,
          ip_address VARCHAR(64) NULL,
          details JSONB NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.dataSource.query(`
        CREATE INDEX IF NOT EXISTS security_events_org_created_idx
        ON public.security_events (organisation_id, created_at DESC);
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS public.daily_usage_statistics (
          organisation_id INTEGER NOT NULL REFERENCES public.organisations(id),
          stat_date DATE NOT NULL,
          user_type INTEGER NOT NULL DEFAULT 0,
          module VARCHAR(64) NOT NULL DEFAULT 'all',
          active_users INTEGER NOT NULL DEFAULT 0,
          activity_events INTEGER NOT NULL DEFAULT 0,
          successful_logins INTEGER NOT NULL DEFAULT 0,
          failed_logins INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (organisation_id, stat_date, user_type, module)
        );
      `);
      this.logger.log('activity audit tables ensured');
    } catch (e) {
      this.logger.warn(`activity audit tables patch: ${(e as Error).message}`);
    }
  }
}
