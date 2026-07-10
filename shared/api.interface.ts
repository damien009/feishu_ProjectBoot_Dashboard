/* 前后端共享类型定义 —— 飞书同步控制台 V1（妙搭全栈版） */

// ============ 初始化 / 配置 ============

export type InitStatus =
  | 'unauthorized'
  | 'authorized'
  | 'base_copying'
  | 'base_bound'
  | 'contacts_range_expanding'
  | 'contact_syncing'
  | 'contact_sync_failed'
  | 'ready'
  | 'error';

export type ContactStatus = 'missing' | 'syncing' | 'success' | 'failed';

/**
 * 通讯录「可访问数据范围」扩展状态。
 * - missing: 尚未尝试
 * - success: 已用 PATCH 设为全部成员
 * - failed: 尝试失败（通常是缺 scope application:application.contacts_range:write）
 */
export type ContactsRangeStatus = 'missing' | 'success' | 'failed';

export interface AppConfigDto {
  initStatus: InitStatus;
  credentialsConfigured: boolean;
  appIdMasked?: string;
  base: {
    copiedAppToken?: string;
    copiedBaseUrl?: string;
    copiedBaseName?: string;
    copiedAt?: string;
    userTableId?: string;
    deptTableId?: string;
    ownerOpenId?: string;
    ownerTransferredAt?: string;
  };
  contactCache: {
    status: ContactStatus;
    syncedAt?: string;
    errorMsg?: string;
  };
  contactsRange: {
    status: ContactsRangeStatus;
    expandedAt?: string;
    errorMsg?: string;
    /** 缺失范围写权限时，跳转开发者后台「权限管理」补权限的链接。 */
    scopeApplyUrl?: string;
  };
  updatedAt?: string;
}

export interface InitResultDto {
  ok: boolean;
  config: AppConfigDto;
}

// ============ 一键创建飞书应用（registerApp 设备码流程） ============

export type RegisterStatus = 'idle' | 'pending' | 'success' | 'failed';

export interface RegisterSessionDto {
  status: RegisterStatus;
  url?: string;
  expireAt?: number;
  appIdMasked?: string;
  errorCode?: string;
  errorMsg?: string;
}

// ============ 通讯录 ============

export interface ContactDepartmentDto {
  openDepartmentId: string;
  name: string;
  parentOpenDepartmentId?: string;
  departmentPath: string;
  memberCount: number;
  childrenIds: string[];
}

export interface ContactEmployeeDto {
  openId: string;
  userId?: string;
  name: string;
  email?: string;
  jobTitle?: string;
  avatarUrl?: string;
  openDepartmentIds: string[];
  departmentPaths: string[];
}

export interface ContactTreeNodeDto {
  openDepartmentId: string;
  name: string;
  departmentPath: string;
  memberCount: number;
  children: ContactTreeNodeDto[];
}

export interface ContactSummaryDto {
  status: ContactStatus;
  syncedAt?: string;
  departmentCount: number;
  employeeCount: number;
}

export interface ContactTreeResponse {
  summary: ContactSummaryDto;
  tree: ContactTreeNodeDto[];
}

export interface ContactMembersQuery {
  departmentId?: string;
  keyword?: string;
  page?: number;
  pageSize?: number;
  includeChildren?: boolean;
}

export interface ContactMembersResponse {
  items: ContactEmployeeDto[];
  total: number;
  page: number;
  pageSize: number;
}

// ============ 报表任务 ============

export type ReportTaskType = 'user_report' | 'department_report';
export type ScopeType = 'all' | 'department' | 'user';

export interface SyncScopeDto {
  scopeType: ScopeType;
  departmentIds: string[];
  userOpenIds: string[];
  containsChildDept: boolean;
}

export interface SyncTaskDto {
  id: string;
  name: string;
  taskType: ReportTaskType;
  enabled: boolean;
  dailyTime: string;
  syncScope: SyncScopeDto;
  targetGeo?: string;
  withProductVersion?: boolean;
  lastExecTime?: string;
  lastExecStatus?: 'success' | 'failed' | 'running';
  lastAutoRunDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskRequest {
  name: string;
  taskType: ReportTaskType;
  enabled: boolean;
  dailyTime: string;
  syncScope: SyncScopeDto;
  targetGeo?: string;
  withProductVersion?: boolean;
}

export type UpdateTaskRequest = Partial<CreateTaskRequest>;

export interface RunTaskResponse {
  logId: string;
  ok: boolean;
}

// ============ 手动同步 ============

export interface ManualSyncRequest {
  taskType: ReportTaskType;
  scope: SyncScopeDto;
  startDate: string;
  endDate: string;
  targetGeo?: string;
  withProductVersion?: boolean;
}

export interface DateRangeValidateRequest {
  taskType: ReportTaskType;
  startDate: string;
  endDate: string;
}

export interface DateRangeValidateResponse {
  ok: boolean;
  reason?: string;
}

// ============ 执行记录 / 进度 ============

export type TriggerType = 'manual' | 'scheduled' | 'init';
export type SyncType = 'contact' | 'user_report' | 'department_report';
export type SyncStatus = 'running' | 'success' | 'failed';

export interface ReportOptionsSnapshotDto {
  targetGeo?: string;
  withProductVersion?: boolean;
}

export interface SyncLogDetailEntryDto {
  time: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface ProgressDto {
  status: SyncStatus;
  progress?: number;
  stage?: string;
  step?: string;
  dataCount?: number;
  insertedCount?: number;
  updatedCount?: number;
  failedCount?: number;
  departmentCount?: number;
  employeeCount?: number;
  doneDepartments?: number;
  errorMsg?: string;
}

export interface SyncLogDto {
  id: string;
  taskId?: string;
  triggerType: TriggerType;
  syncType: SyncType;
  status: SyncStatus;
  targetDate?: string;
  scopeSnapshot?: SyncScopeDto;
  optionsSnapshot?: ReportOptionsSnapshotDto;
  startedAt: string;
  finishedAt?: string;
  costTimeMs?: number;
  dataCount?: number;
  insertedCount?: number;
  updatedCount?: number;
  failedCount?: number;
  errorMsg?: string;
  detail?: SyncLogDetailEntryDto[];
}

export interface LogsQuery {
  startDate?: string;
  endDate?: string;
  triggerType?: TriggerType;
  syncType?: SyncType;
  status?: SyncStatus;
  page?: number;
  pageSize?: number;
}

export interface LogsResponse {
  items: SyncLogDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProgressResponse {
  logId?: string;
  progress?: ProgressDto;
  status?: SyncStatus;
}
