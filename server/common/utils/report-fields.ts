import type { AdminUserStatRow, AdminDeptStatRow } from './feishu-api';
import {
  cstToday,
  cstYesterday,
  cstMinutesOfDay,
  DATA_READY_MINUTE,
} from './cst-time';

export type ReportTaskType = 'user_report' | 'department_report';

const MAX_SPAN_DAYS: Record<ReportTaskType, number> = {
  user_report: 31,
  department_report: 91,
};

export interface DateRange {
  startDate: string;
  endDate: string;
}

export function defaultDateRange(): DateRange {
  const day: string = cstYesterday();
  return { startDate: day, endDate: day };
}

export function dayDiff(startDate: string, endDate: string): number {
  const s: number = Date.parse(`${startDate}T00:00:00Z`);
  const e: number = Date.parse(`${endDate}T00:00:00Z`);
  return Math.round((e - s) / 86_400_000);
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  const days: number = dayDiff(startDate, endDate);
  const out: string[] = [];
  const base: number = Date.parse(`${startDate}T00:00:00Z`);
  for (let i = 0; i <= days; i++) {
    out.push(new Date(base + i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

export function validateDateRange(
  taskType: ReportTaskType,
  startDate: string,
  endDate: string,
): { ok: boolean; reason?: string } {
  const fmt: RegExp = /^\d{4}-\d{2}-\d{2}$/u;
  if (!fmt.test(startDate) || !fmt.test(endDate)) {
    return { ok: false, reason: '日期格式非法，应为 YYYY-MM-DD' };
  }
  if (startDate > endDate) {
    return {
      ok: false,
      reason: `起始日期 ${startDate} 不能晚于结束日期 ${endDate}`,
    };
  }
  const today: string = cstToday();
  if (endDate >= today) {
    return {
      ok: false,
      reason: `结束日期 ${endDate} 数据尚未产出，报表仅支持同步昨天及更早（T+1，10:30 后产出）`,
    };
  }
  const yesterday: string = cstYesterday();
  if (endDate === yesterday && cstMinutesOfDay() < DATA_READY_MINUTE) {
    return {
      ok: false,
      reason: `昨天（${yesterday}）数据将于 10:30（北京时间）后产出，请稍后再同步`,
    };
  }
  const span: number = dayDiff(startDate, endDate);
  const max: number = MAX_SPAN_DAYS[taskType];
  if (span > max) {
    return {
      ok: false,
      reason: `日期跨度 ${span} 天超出${
        taskType === 'user_report' ? '用户' : '部门'
      }维度上限 ${max} 天`,
    };
  }
  return { ok: true };
}

export const USER_KEY_FIELDS: string[] = ['日期', 'UserID'];
export const DEPT_KEY_FIELDS: string[] = ['日期', '部门 ID'];

const USER_KEY_MAP: Record<string, string> = {
  date: '日期',
  user_id: 'UserID',
  user_name: '姓名',
  department_name: '部门',
  department_path: '部门路径',
  create_time: '添加时间',
  user_active_flag: '是否已激活',
  register_time: '激活时间',
  suite_active_flag: '是否活跃',
  last_active_time: '最近活跃时间',
  im_active_flag: '消息是否活跃',
  send_messenger_num: '发送消息数',
  docs_active_flag: '云文档是否活跃',
  create_docs_num: '创建文件数',
  cal_active_flag: '日历是否活跃',
  create_cal_num: '创建日程数',
  vc_active_flag: '音视频会议是否活跃',
  vc_duration: '会议时长（分钟）',
  vc_num: '会议数',
  create_task_num: '创建任务数',
  active_os: '活跃设备',
  email_send_count: '总发件量',
  email_receive_count: '总收件量',
  email_send_ext_count: '对外发件数',
  email_receive_ext_count: '对内发件数',
  email_send_in_count: '来自外部收件数',
  email_receive_in_count: '来自内部收件数',
};

const DEPT_KEY_MAP: Record<string, string> = {
  date: '日期',
  department_name: '部门名称',
  department_id: '部门 ID',
  department_path: '部门路径',
  total_user_num: '总人数',
  active_user_num: '激活人数',
  active_user_rate: '激活率',
  suite_dau: '活跃人数',
  suite_active_rate: '活跃率',
  new_user_num: '新用户数',
  new_active_num: '新激活数',
  resign_user_num: '离职数',
  avg_duration: '人均飞书使用时长（分钟）',
  send_messenger_num: '发送消息数',
  im_dau: '消息活跃人数',
  send_messenger_user_num: '发送消息人数',
  avg_send_messenger_num: '人均发送消息数',
  docs_dau: '云文档活跃人数',
  create_docs_user_num: '创建文件人数',
  create_docs_num: '创建文件数',
  avg_create_docs_num: '人均创建文件数',
  cal_dau: '日历活跃人数',
  create_cal_user_num: '创建日程人数',
  create_cal_num: '创建日程数',
  avg_create_cal_num: '人均创建日程数',
  vc_dau: '音视频会议活跃人数',
  vc_duration: '会议时长（分钟）',
  avg_vc_duration: '人均会议时长（分钟）',
  product_version: '产品版本',
};

export function remapByKeyMap(
  row: Record<string, unknown>,
  keyMap: Record<string, string>,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    const mapped: string | undefined = keyMap[key];
    if (mapped) fields[mapped] = row[key];
  }
  return fields;
}

export function mapUserRow(row: AdminUserStatRow): {
  key: string;
  fields: Record<string, unknown>;
} {
  return {
    key: `${row.date}||${row.user_id}`,
    fields: remapByKeyMap(row, USER_KEY_MAP),
  };
}

export function mapDeptRow(row: AdminDeptStatRow): {
  key: string;
  fields: Record<string, unknown>;
} {
  return {
    key: `${row.date}||${row.department_id}`,
    fields: remapByKeyMap(row, DEPT_KEY_MAP),
  };
}
