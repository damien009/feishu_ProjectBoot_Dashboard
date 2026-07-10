/**
 * 统一时间口径：飞书报表 T+1 数据按北京时间（CST, Asia/Shanghai）产出。
 * 托管环境时区不定，所有日期与调度口径统一走本模块（用 Intl 显式指定 CST）。
 */

export const CST_TZ: string = 'Asia/Shanghai';

/** 飞书 T+1 数据的每日产出时间（CST 分钟计数）：10:30 = 630。 */
export const DATA_READY_MINUTE: number = 10 * 60 + 30;

interface CstFields {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
}

function cstFields(d: Date = new Date()): CstFields {
  const parts: Intl.DateTimeFormatPart[] = new Intl.DateTimeFormat('en-US', {
    timeZone: CST_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) if (p.type !== 'literal') map[p.type] = p.value;
  if (map.hour === '24') map.hour = '00';
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour,
    minute: map.minute,
  };
}

export function cstToday(d: Date = new Date()): string {
  const f: CstFields = cstFields(d);
  return `${f.year}-${f.month}-${f.day}`;
}

export function cstYesterday(d: Date = new Date()): string {
  const base: number = Date.parse(`${cstToday(d)}T00:00:00Z`);
  return new Date(base - 86_400_000).toISOString().slice(0, 10);
}

export function cstHHmm(d: Date = new Date()): string {
  const f: CstFields = cstFields(d);
  return `${f.hour}:${f.minute}`;
}

export function cstMinutesOfDay(d: Date = new Date()): number {
  const f: CstFields = cstFields(d);
  return Number(f.hour) * 60 + Number(f.minute);
}
