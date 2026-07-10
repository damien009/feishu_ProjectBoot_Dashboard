-- 通讯录「可访问数据范围」扩展状态
-- 与 API scope 区分：scope 决定能调哪些接口；contacts_range 决定接口能读到哪些人/部门。
-- 初始化时用 PATCH .../contacts_range 设为全部成员（all），需 scope application:application.contacts_range:write。
ALTER TABLE sync_app_config
  ADD COLUMN IF NOT EXISTS contacts_range_status varchar(16) NOT NULL DEFAULT 'missing',
  ADD COLUMN IF NOT EXISTS contacts_range_expanded_at timestamptz,
  ADD COLUMN IF NOT EXISTS contacts_range_error_msg text;
