/* eslint-disable */
/** auto generated, do not edit */
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, varchar, customType } from "drizzle-orm/pg-core"

export const customTimestamptz = customType<{
  data: Date;
  driverData: string;
  config: { precision?: number };
}>({
  dataType(config) {
    const precision = typeof config?.precision !== 'undefined'
      ? ` (${config.precision})`
      : '';
    return `timestamptz${precision}`;
  },
  toDriver(value: Date | string | number) {
    if (value == null) return value as any;
    if (typeof value === 'number') return new Date(value).toISOString();
    if (typeof value === 'string') return value;
    if (value instanceof Date) return value.toISOString();
    throw new Error('Invalid timestamp value');
  },
  fromDriver(value: string | Date): Date {
    if (value instanceof Date) return value;
    return new Date(value);
  },
});

export const userProfile = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return 'user_profile';
  },
  toDriver(value: string) {
    return sql`ROW(${value})::user_profile`;
  },
  fromDriver(value: string) {
    const [userId] = value.slice(1, -1).split(',');
    return userId.trim();
  },
});

export type FileAttachment = {
  bucket_id: string;
  file_path: string;
};

export const fileAttachment = customType<{
  data: FileAttachment;
  driverData: string;
}>({
  dataType() {
    return 'file_attachment';
  },
  toDriver(value: FileAttachment) {
    return sql`ROW(${value.bucket_id},${value.file_path})::file_attachment`;
  },
  fromDriver(value: string): FileAttachment {
    const [bucketId, filePath] = value.slice(1, -1).split(',');
    return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
  },
});

export function escapeLiteral(str: string): string {
  return "'" + str.replace(/'/g, "''") + "'";
}

export const userProfileArray = customType<{
  data: string[];
  driverData: string;
}>({
  dataType() {
    return 'user_profile[]';
  },
  toDriver(value: string[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::user_profile[]`;
    }
    const elements = value.map(id => `ROW(${escapeLiteral(id)})::user_profile`).join(',');
    return sql.raw(`ARRAY[${elements}]::user_profile[]`);
  },
  fromDriver(value: string): string[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => m.slice(1, -1).split(',')[0].trim());
  },
});

export const fileAttachmentArray = customType<{
  data: FileAttachment[];
  driverData: string;
}>({
  dataType() {
    return 'file_attachment[]';
  },
  toDriver(value: FileAttachment[]) {
    if (!value || value.length === 0) {
      return sql`'{}'::file_attachment[]`;
    }
    const elements = value.map(f =>
      `ROW(${escapeLiteral(f.bucket_id)},${escapeLiteral(f.file_path)})::file_attachment`
    ).join(',');
    return sql.raw(`ARRAY[${elements}]::file_attachment[]`);
  },
  fromDriver(value: string): FileAttachment[] {
    if (!value || value === '{}') return [];
    const inner = value.slice(1, -1);
    const matches = inner.match(/\([^)]*\)/g) || [];
    return matches.map(m => {
      const [bucketId, filePath] = m.slice(1, -1).split(',');
      return { bucket_id: bucketId.trim(), file_path: filePath.trim() };
    });
  },
});

export const syncLog = pgTable("sync_log", {
  id: varchar("id", { length: 48 }).primaryKey(),
  taskId: varchar("task_id", { length: 48 }),
  triggerType: varchar("trigger_type", { length: 16 }).notNull(),
  syncType: varchar("sync_type", { length: 24 }).notNull(),
  status: varchar("status", { length: 16 }).notNull(),
  targetDate: varchar("target_date", { length: 32 }),
  scopeSnapshot: jsonb("scope_snapshot"),
  optionsSnapshot: jsonb("options_snapshot"),
  progress: jsonb("progress"),
  detail: jsonb("detail").notNull().default('[]'),
  startedAt: customTimestamptz("started_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  finishedAt: customTimestamptz("finished_at", { precision: 6 }),
  costTimeMs: integer("cost_time_ms"),
  dataCount: integer("data_count"),
  insertedCount: integer("inserted_count"),
  updatedCount: integer("updated_count"),
  failedCount: integer("failed_count"),
  errorMsg: text("error_msg"),
}, (table) => [
  index("idx_sync_log_started_at").on(table.startedAt),
  index("idx_sync_log_sync_type").on(table.syncType),
  index("idx_sync_log_status").on(table.status),
]);

export const syncTask = pgTable("sync_task", {
  id: varchar("id", { length: 48 }).primaryKey(),
  name: text("name").notNull(),
  taskType: varchar("task_type", { length: 24 }).notNull(),
  enabled: boolean("enabled").notNull().default(true),
  dailyTime: varchar("daily_time", { length: 8 }).notNull().default('10:40'),
  scopeType: varchar("scope_type", { length: 16 }).notNull().default('all'),
  scopeDepartmentIds: jsonb("scope_department_ids").notNull().default('[]'),
  scopeUserOpenIds: jsonb("scope_user_open_ids").notNull().default('[]'),
  containsChildDept: boolean("contains_child_dept").notNull().default(true),
  targetGeo: varchar("target_geo", { length: 8 }),
  withProductVersion: boolean("with_product_version").notNull().default(false),
  lastExecTime: customTimestamptz("last_exec_time", { precision: 6 }),
  lastExecStatus: varchar("last_exec_status", { length: 16 }),
  lastAutoRunDate: varchar("last_auto_run_date", { length: 12 }),
  createdAt: customTimestamptz("created_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: customTimestamptz("updated_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const syncContactIndex = pgTable("sync_contact_index", {
  id: varchar("id", { length: 32 }).primaryKey(),
  departmentChildren: jsonb("department_children").notNull().default('{}'),
  departmentMembers: jsonb("department_members").notNull().default('{}'),
  departmentCount: integer("department_count").notNull().default(0),
  employeeCount: integer("employee_count").notNull().default(0),
  syncedAt: customTimestamptz("synced_at", { precision: 6 }),
});

export const syncContactEmployee = pgTable("sync_contact_employee", {
  openId: varchar("open_id", { length: 64 }).primaryKey(),
  userId: varchar("user_id", { length: 64 }),
  name: text("name").notNull(),
  email: text("email"),
  jobTitle: text("job_title"),
  avatarUrl: text("avatar_url"),
  openDepartmentIds: jsonb("open_department_ids").notNull().default('[]'),
  departmentPaths: jsonb("department_paths").notNull().default('[]'),
});

export const syncContactDepartment = pgTable("sync_contact_department", {
  openDepartmentId: varchar("open_department_id", { length: 64 }).primaryKey(),
  name: text("name").notNull(),
  parentOpenDepartmentId: varchar("parent_open_department_id", { length: 64 }),
  departmentPath: text("department_path").notNull(),
  memberCount: integer("member_count").notNull().default(0),
  childrenIds: jsonb("children_ids").notNull().default('[]'),
});

export const syncAppConfig = pgTable("sync_app_config", {
  id: varchar("id", { length: 32 }).primaryKey(),
  initStatus: varchar("init_status", { length: 32 }).notNull().default('unauthorized'),
  baseTemplateToken: varchar("base_template_token", { length: 64 }),
  baseCopiedAppToken: varchar("base_copied_app_token", { length: 64 }),
  baseCopiedUrl: text("base_copied_url"),
  baseCopiedName: text("base_copied_name"),
  baseCopiedAt: customTimestamptz("base_copied_at", { precision: 6 }),
  baseUserTableId: varchar("base_user_table_id", { length: 64 }),
  baseDeptTableId: varchar("base_dept_table_id", { length: 64 }),
  baseOwnerOpenId: varchar("base_owner_open_id", { length: 64 }),
  baseOwnerTransferredAt: customTimestamptz("base_owner_transferred_at", { precision: 6 }),
  contactStatus: varchar("contact_status", { length: 16 }).notNull().default('missing'),
  contactSyncedAt: customTimestamptz("contact_synced_at", { precision: 6 }),
  contactErrorMsg: text("contact_error_msg"),
  updatedAt: customTimestamptz("updated_at", { precision: 6 }).notNull().default(sql`CURRENT_TIMESTAMP`),
  feishuClientId: varchar("feishu_client_id", { length: 64 }),
  feishuClientSecret: varchar("feishu_client_secret", { length: 128 }),
  contactsRangeStatus: varchar("contacts_range_status", { length: 16 }).notNull().default('missing'),
  contactsRangeExpandedAt: customTimestamptz("contacts_range_expanded_at", { precision: 6 }),
  contactsRangeErrorMsg: text("contacts_range_error_msg"),
});

// table aliases
export const syncAppConfigTable = syncAppConfig;
export const syncContactDepartmentTable = syncContactDepartment;
export const syncContactEmployeeTable = syncContactEmployee;
export const syncContactIndexTable = syncContactIndex;
export const syncLogTable = syncLog;
export const syncTaskTable = syncTask;
