import { logger } from '@lark-apaas/client-toolkit/logger';
import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import type {
  AppConfigDto,
  InitResultDto,
  ContactTreeResponse,
  ContactMembersResponse,
  SyncTaskDto,
  CreateTaskRequest,
  UpdateTaskRequest,
  RunTaskResponse,
  ManualSyncRequest,
  DateRangeValidateResponse,
  ProgressResponse,
  LogsQuery,
  LogsResponse,
  SyncLogDto,
  ReportTaskType,
  RegisterSessionDto,
} from '@shared/api.interface';

interface AxiosLike<T> {
  data: T;
}

// ============ Console / 配置 ============

export async function getConfig(): Promise<AppConfigDto> {
  const resp: AxiosLike<AppConfigDto> = await axiosForBackend({
    url: '/api/console/config',
    method: 'GET',
  });
  return resp.data;
}

export async function runInit(): Promise<InitResultDto> {
  const resp: AxiosLike<InitResultDto> = await axiosForBackend({
    url: '/api/console/init',
    method: 'POST',
  });
  return resp.data;
}

export async function retryContactSync(): Promise<InitResultDto> {
  const resp: AxiosLike<InitResultDto> = await axiosForBackend({
    url: '/api/console/retry-contact-sync',
    method: 'POST',
  });
  return resp.data;
}

export async function retryContactsRange(): Promise<InitResultDto> {
  const resp: AxiosLike<InitResultDto> = await axiosForBackend({
    url: '/api/console/retry-contacts-range',
    method: 'POST',
  });
  return resp.data;
}

// ============ 一键创建飞书应用 ============

export async function registerStart(): Promise<{ ok: boolean }> {
  const resp: AxiosLike<{ ok: boolean }> = await axiosForBackend({
    url: '/api/console/register/start',
    method: 'POST',
  });
  return resp.data;
}

export async function registerStatus(): Promise<RegisterSessionDto> {
  const resp: AxiosLike<RegisterSessionDto> = await axiosForBackend({
    url: '/api/console/register/status',
    method: 'GET',
  });
  return resp.data;
}

export async function registerCancel(): Promise<{ ok: boolean }> {
  const resp: AxiosLike<{ ok: boolean }> = await axiosForBackend({
    url: '/api/console/register/cancel',
    method: 'POST',
  });
  return resp.data;
}

export async function validateDateRange(
  taskType: ReportTaskType,
  startDate: string,
  endDate: string,
): Promise<DateRangeValidateResponse> {
  const resp: AxiosLike<DateRangeValidateResponse> = await axiosForBackend({
    url: '/api/console/validate-date-range',
    method: 'GET',
    params: { taskType, startDate, endDate },
  });
  return resp.data;
}

export async function manualSync(
  body: ManualSyncRequest,
): Promise<RunTaskResponse> {
  const resp: AxiosLike<RunTaskResponse> = await axiosForBackend({
    url: '/api/console/manual-sync',
    method: 'POST',
    data: body,
  });
  return resp.data;
}

export async function getProgress(logId: string): Promise<ProgressResponse> {
  const resp: AxiosLike<ProgressResponse> = await axiosForBackend({
    url: '/api/console/progress',
    method: 'GET',
    params: { logId },
  });
  return resp.data;
}

// ============ 通讯录 ============

export async function getContactTree(): Promise<ContactTreeResponse> {
  const resp: AxiosLike<ContactTreeResponse> = await axiosForBackend({
    url: '/api/contacts/tree',
    method: 'GET',
  });
  return resp.data;
}

export async function getContactMembers(params: {
  departmentId?: string;
  keyword?: string;
  page?: number;
  pageSize?: number;
  includeChildren?: boolean;
}): Promise<ContactMembersResponse> {
  const resp: AxiosLike<ContactMembersResponse> = await axiosForBackend({
    url: '/api/contacts/members',
    method: 'GET',
    params,
  });
  return resp.data;
}

export async function syncContacts(): Promise<RunTaskResponse> {
  const resp: AxiosLike<RunTaskResponse> = await axiosForBackend({
    url: '/api/contacts/sync',
    method: 'POST',
  });
  return resp.data;
}

export async function getContactSyncProgress(): Promise<ProgressResponse> {
  const resp: AxiosLike<ProgressResponse> = await axiosForBackend({
    url: '/api/contacts/sync/progress',
    method: 'GET',
  });
  return resp.data;
}

// ============ 任务 ============

export async function listTasks(): Promise<SyncTaskDto[]> {
  const resp: AxiosLike<SyncTaskDto[]> = await axiosForBackend({
    url: '/api/tasks',
    method: 'GET',
  });
  return resp.data;
}

export async function createTask(
  body: CreateTaskRequest,
): Promise<SyncTaskDto> {
  const resp: AxiosLike<SyncTaskDto> = await axiosForBackend({
    url: '/api/tasks',
    method: 'POST',
    data: body,
  });
  return resp.data;
}

export async function updateTask(
  id: string,
  body: UpdateTaskRequest,
): Promise<SyncTaskDto> {
  const resp: AxiosLike<SyncTaskDto> = await axiosForBackend({
    url: `/api/tasks/${id}`,
    method: 'PATCH',
    data: body,
  });
  return resp.data;
}

export async function deleteTask(id: string): Promise<{ ok: boolean }> {
  const resp: AxiosLike<{ ok: boolean }> = await axiosForBackend({
    url: `/api/tasks/${id}`,
    method: 'DELETE',
  });
  return resp.data;
}

export async function runTask(id: string): Promise<RunTaskResponse> {
  const resp: AxiosLike<RunTaskResponse> = await axiosForBackend({
    url: `/api/tasks/${id}/run`,
    method: 'POST',
  });
  return resp.data;
}

// ============ 执行记录 ============

export async function listLogs(query: LogsQuery): Promise<LogsResponse> {
  const resp: AxiosLike<LogsResponse> = await axiosForBackend({
    url: '/api/logs',
    method: 'GET',
    params: query,
  });
  return resp.data;
}

export async function getLogDetail(id: string): Promise<SyncLogDto> {
  const resp: AxiosLike<SyncLogDto> = await axiosForBackend({
    url: `/api/logs/${id}`,
    method: 'GET',
  });
  return resp.data;
}

export { logger };
