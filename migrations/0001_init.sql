-- 飞书同步控制台 V1 —— 妙搭全栈版 schema
-- 说明：单租户；配置单行；通讯录/任务/日志落 Postgres。JSONB 存索引与快照。

-- 1) 应用配置（单行，id 固定 'default'）
CREATE TABLE IF NOT EXISTS sync_app_config (
  id                    varchar(32)  PRIMARY KEY,
  init_status           varchar(32)  NOT NULL DEFAULT 'unauthorized',
  base_template_token   varchar(64),
  base_copied_app_token varchar(64),
  base_copied_url       text,
  base_copied_name      text,
  base_copied_at        timestamptz,
  base_user_table_id    varchar(64),
  base_dept_table_id    varchar(64),
  base_owner_open_id    varchar(64),
  base_owner_transferred_at timestamptz,
  contact_status        varchar(16)  NOT NULL DEFAULT 'missing',
  contact_synced_at     timestamptz,
  contact_error_msg     text,
  updated_at            timestamptz  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2) 通讯录部门缓存
CREATE TABLE IF NOT EXISTS sync_contact_department (
  open_department_id        varchar(64) PRIMARY KEY,
  name                      text        NOT NULL DEFAULT '',
  parent_open_department_id varchar(64),
  department_path           text        NOT NULL DEFAULT '',
  member_count              integer     NOT NULL DEFAULT 0,
  children_ids              jsonb       NOT NULL DEFAULT '[]'::jsonb
);

-- 3) 通讯录成员缓存
CREATE TABLE IF NOT EXISTS sync_contact_employee (
  open_id             varchar(64) PRIMARY KEY,
  user_id             varchar(64),
  name                text        NOT NULL DEFAULT '',
  email               text,
  job_title           text,
  avatar_url          text,
  open_department_ids jsonb       NOT NULL DEFAULT '[]'::jsonb,
  department_paths    jsonb       NOT NULL DEFAULT '[]'::jsonb
);

-- 4) 通讯录索引（单行缓存，避免每次现算）
CREATE TABLE IF NOT EXISTS sync_contact_index (
  id                  varchar(32) PRIMARY KEY,
  department_children jsonb       NOT NULL DEFAULT '{}'::jsonb,
  department_members  jsonb       NOT NULL DEFAULT '{}'::jsonb,
  department_count    integer     NOT NULL DEFAULT 0,
  employee_count      integer     NOT NULL DEFAULT 0,
  synced_at           timestamptz
);

-- 5) 报表同步任务
CREATE TABLE IF NOT EXISTS sync_task (
  id                   varchar(48) PRIMARY KEY,
  name                 text        NOT NULL,
  task_type            varchar(24) NOT NULL,
  enabled              boolean     NOT NULL DEFAULT true,
  daily_time           varchar(8)  NOT NULL DEFAULT '10:40',
  scope_type           varchar(16) NOT NULL DEFAULT 'all',
  scope_department_ids jsonb       NOT NULL DEFAULT '[]'::jsonb,
  scope_user_open_ids  jsonb       NOT NULL DEFAULT '[]'::jsonb,
  contains_child_dept  boolean     NOT NULL DEFAULT true,
  target_geo           varchar(8),
  with_product_version boolean     NOT NULL DEFAULT false,
  last_exec_time       timestamptz,
  last_exec_status     varchar(16),
  last_auto_run_date   varchar(12),
  created_at           timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6) 执行记录
CREATE TABLE IF NOT EXISTS sync_log (
  id             varchar(48) PRIMARY KEY,
  task_id        varchar(48),
  trigger_type   varchar(16) NOT NULL,
  sync_type      varchar(24) NOT NULL,
  status         varchar(16) NOT NULL,
  target_date    varchar(32),
  scope_snapshot jsonb,
  options_snapshot jsonb,
  progress       jsonb,
  detail         jsonb       NOT NULL DEFAULT '[]'::jsonb,
  started_at     timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at    timestamptz,
  cost_time_ms   integer,
  data_count     integer,
  inserted_count integer,
  updated_count  integer,
  failed_count   integer,
  error_msg      text
);

CREATE INDEX IF NOT EXISTS idx_sync_log_started_at ON sync_log (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_log_sync_type ON sync_log (sync_type);
CREATE INDEX IF NOT EXISTS idx_sync_log_status ON sync_log (status);
