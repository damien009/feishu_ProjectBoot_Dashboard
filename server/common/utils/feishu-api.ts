import { feishuRequest, paginate, getCurrentAppId } from './feishu-client';

// ============ Drive ============

interface RootFolderMeta {
  token: string;
  id: string;
  user_id: string;
}

export async function getRootFolderToken(): Promise<string> {
  const data: RootFolderMeta = await feishuRequest<RootFolderMeta>(
    '/open-apis/drive/explorer/v2/root_folder/meta',
  );
  return data.token;
}

interface CopyFileResult {
  file: {
    token: string;
    name: string;
    type: string;
    url: string;
    parent_token?: string;
  };
}

export async function copyFile(params: {
  fileToken: string;
  name: string;
  type: string;
  folderToken: string;
}): Promise<CopyFileResult['file']> {
  const data: CopyFileResult = await feishuRequest<CopyFileResult>(
    `/open-apis/drive/v1/files/${params.fileToken}/copy`,
    {
      method: 'POST',
      body: {
        name: params.name,
        type: params.type,
        folder_token: params.folderToken,
      },
    },
  );
  return data.file;
}

export async function transferOwner(params: {
  token: string;
  type: string;
  memberOpenId: string;
}): Promise<void> {
  await feishuRequest<Record<string, never>>(
    `/open-apis/drive/v1/permissions/${params.token}/members/transfer_owner`,
    {
      method: 'POST',
      params: { type: params.type, remove_old_owner: false },
      body: { member_type: 'openid', member_id: params.memberOpenId },
    },
  );
}

// ============ Bitable 表结构 ============

export interface BitableTableMeta {
  table_id: string;
  name: string;
  revision?: number;
}

/** 列出多维表格中的所有数据表（分页）。 */
export async function listBitableTables(
  appToken: string,
): Promise<BitableTableMeta[]> {
  return paginate<
    BitableTableMeta,
    { items: BitableTableMeta[]; has_more: boolean; page_token?: string }
  >(
    `/open-apis/bitable/v1/apps/${appToken}/tables`,
    { page_size: 100 },
    (d: {
      items: BitableTableMeta[];
      has_more: boolean;
      page_token?: string;
    }) => ({
      items: d.items ?? [],
      hasMore: d.has_more ?? false,
      pageToken: d.page_token,
    }),
  );
}

// ============ 应用信息 ============

interface AppInfoResult {
  app: {
    app_id: string;
    creator_id?: string;
    owner?: { type?: number; owner_id?: string };
  };
}

export async function getAppOwnerOpenId(): Promise<string | undefined> {
  const data: AppInfoResult = await feishuRequest<AppInfoResult>(
    '/open-apis/application/v6/applications/me',
    { params: { lang: 'zh_cn', user_id_type: 'open_id' } },
  );
  const owner: { type?: number; owner_id?: string } | undefined = data.app.owner;
  if (owner?.owner_id && owner.type === 2) return owner.owner_id;
  return data.app.creator_id ?? owner?.owner_id;
}

/**
 * 把应用的「通讯录可访问数据范围」设为全部成员。
 * 与 API scope 不同：scope 决定能调哪些接口，此处决定接口能读到哪些人/部门的数据。
 * 需要 scope `application:application.contacts_range:write`（自建应用专用，设置即时生效）。
 * 文档：https://open.larkoffice.com/document/application-v6/admin/patch-4
 */
export async function patchContactsRangeAll(): Promise<void> {
  const appId: string = getCurrentAppId();
  await feishuRequest<Record<string, never>>(
    `/open-apis/application/v6/applications/${appId}/contacts_range`,
    {
      method: 'PATCH',
      params: {
        user_id_type: 'open_id',
        department_id_type: 'open_department_id',
      },
      body: { contacts_range_type: 'all' },
    },
  );
}

// ============ 通讯录 ============

export interface RawDepartment {
  department_id?: string;
  open_department_id: string;
  parent_department_id?: string;
  name: string;
  member_count?: number;
}

export async function fetchAllDepartments(): Promise<RawDepartment[]> {
  return paginate<
    RawDepartment,
    { items: RawDepartment[]; has_more: boolean; page_token?: string }
  >(
    '/open-apis/contact/v3/departments/0/children',
    {
      department_id_type: 'open_department_id',
      fetch_child: true,
      page_size: 50,
    },
    (d: {
      items: RawDepartment[];
      has_more: boolean;
      page_token?: string;
    }) => ({
      items: d.items ?? [],
      hasMore: d.has_more ?? false,
      pageToken: d.page_token,
    }),
  );
}

export interface RawUser {
  open_id: string;
  user_id?: string;
  name: string;
  email?: string;
  enterprise_email?: string;
  job_title?: string;
  avatar?: { avatar_240?: string; avatar_origin?: string };
  department_ids?: string[];
}

export async function fetchDepartmentUsers(
  openDepartmentId: string,
): Promise<RawUser[]> {
  return paginate<
    RawUser,
    { items: RawUser[]; has_more: boolean; page_token?: string }
  >(
    '/open-apis/contact/v3/users/find_by_department',
    {
      department_id: openDepartmentId,
      department_id_type: 'open_department_id',
      user_id_type: 'open_id',
      page_size: 50,
    },
    (d: { items: RawUser[]; has_more: boolean; page_token?: string }) => ({
      items: d.items ?? [],
      hasMore: d.has_more ?? false,
      pageToken: d.page_token,
    }),
  );
}

// ============ 管理后台报表 ============

export interface AdminUserStatRow {
  date: string;
  user_id: string;
  user_name?: string;
  department_name?: string;
  [k: string]: unknown;
}

export interface AdminDeptStatRow {
  date: string;
  department_id: string;
  department_name?: string;
  [k: string]: unknown;
}

export async function fetchAdminUserStats(params: {
  startDate: string;
  endDate: string;
  departmentId?: string;
  targetGeo?: string;
  pageSize?: number;
}): Promise<AdminUserStatRow[]> {
  return paginate<
    AdminUserStatRow,
    { items: AdminUserStatRow[]; has_more: boolean; page_token?: string }
  >(
    '/open-apis/admin/v1/admin_user_stats',
    {
      start_date: params.startDate,
      end_date: params.endDate,
      department_id: params.departmentId,
      department_id_type: params.departmentId ? 'open_department_id' : undefined,
      user_id_type: 'open_id',
      target_geo: params.targetGeo,
      page_size: params.pageSize ?? 60,
    },
    (d: {
      items: AdminUserStatRow[];
      has_more: boolean;
      page_token?: string;
    }) => ({
      items: d.items ?? [],
      hasMore: d.has_more ?? false,
      pageToken: d.page_token,
    }),
  );
}

export async function fetchAdminDeptStats(params: {
  startDate: string;
  endDate: string;
  departmentId?: string;
  containsChildDept?: boolean;
  targetGeo?: string;
  withProductVersion?: boolean;
  pageSize?: number;
}): Promise<AdminDeptStatRow[]> {
  return paginate<
    AdminDeptStatRow,
    { items: AdminDeptStatRow[]; has_more: boolean; page_token?: string }
  >(
    '/open-apis/admin/v1/admin_dept_stats',
    {
      start_date: params.startDate,
      end_date: params.endDate,
      department_id: params.departmentId,
      department_id_type: params.departmentId ? 'open_department_id' : undefined,
      contains_child_dept: params.containsChildDept ? true : false,
      target_geo: params.targetGeo,
      with_product_version: params.withProductVersion ? true : undefined,
      page_size: params.pageSize ?? 20,
    },
    (d: {
      items: AdminDeptStatRow[];
      has_more: boolean;
      page_token?: string;
    }) => ({
      items: d.items ?? [],
      hasMore: d.has_more ?? false,
      pageToken: d.page_token,
    }),
  );
}
