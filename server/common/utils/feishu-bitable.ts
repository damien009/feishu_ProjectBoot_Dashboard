import { feishuRequest, mapWithConcurrency } from './feishu-client';

/**
 * 多维表格 (Bitable) 记录操作，基于唯一键 upsert。
 * 唯一键 = 统计日期 + 维度对象 ID。判重只读回本次涉及日期的旧记录，避免全表扫描。
 */

export interface BitableRecord {
  record_id: string;
  fields: Record<string, unknown>;
}

const BATCH_SIZE: number = 500;
const WRITE_CONCURRENCY: number = 3;
const SEARCH_CONCURRENCY: number = 5;

interface SearchResp {
  items?: BitableRecord[];
  has_more?: boolean;
  page_token?: string;
}

function cellToPlain(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) {
    return v
      .map((seg: unknown) =>
        seg && typeof seg === 'object' && 'text' in seg
          ? String((seg as { text: unknown }).text ?? '')
          : cellToPlain(seg),
      )
      .join('');
  }
  if (typeof v === 'object' && 'text' in (v as object)) {
    return String((v as { text: unknown }).text ?? '');
  }
  return String(v);
}

async function searchByDate(
  appToken: string,
  tableId: string,
  dateField: string,
  date: string,
): Promise<BitableRecord[]> {
  const all: BitableRecord[] = [];
  let pageToken: string | undefined;
  for (;;) {
    const params: Record<string, string | number> = { page_size: 500 };
    if (pageToken) params.page_token = pageToken;
    const data: SearchResp = await feishuRequest<SearchResp>(
      `/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records/search`,
      {
        method: 'POST',
        params,
        body: {
          filter: {
            conjunction: 'and',
            conditions: [
              { field_name: dateField, operator: 'is', value: [date] },
            ],
          },
          automatic_fields: false,
        },
      },
    );
    all.push(...(data.items ?? []));
    if (!data.has_more || !data.page_token) break;
    pageToken = data.page_token;
  }
  return all;
}

export async function searchRecordsByDates(
  appToken: string,
  tableId: string,
  dateField: string,
  dates: string[],
): Promise<BitableRecord[]> {
  const perDay: BitableRecord[][] = await mapWithConcurrency(
    dates,
    SEARCH_CONCURRENCY,
    (d: string) => searchByDate(appToken, tableId, dateField, d),
  );
  return perDay.flat();
}

async function batchCreate(
  appToken: string,
  tableId: string,
  records: Array<{ fields: Record<string, unknown> }>,
): Promise<number> {
  const chunks: Array<Array<{ fields: Record<string, unknown> }>> = [];
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    chunks.push(records.slice(i, i + BATCH_SIZE));
  }
  await mapWithConcurrency(
    chunks,
    WRITE_CONCURRENCY,
    (chunk: Array<{ fields: Record<string, unknown> }>) =>
      feishuRequest(
        `/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records/batch_create`,
        { method: 'POST', body: { records: chunk } },
      ),
  );
  return records.length;
}

async function batchUpdate(
  appToken: string,
  tableId: string,
  records: Array<{ record_id: string; fields: Record<string, unknown> }>,
): Promise<number> {
  const chunks: Array<
    Array<{ record_id: string; fields: Record<string, unknown> }>
  > = [];
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    chunks.push(records.slice(i, i + BATCH_SIZE));
  }
  await mapWithConcurrency(
    chunks,
    WRITE_CONCURRENCY,
    (chunk: Array<{ record_id: string; fields: Record<string, unknown> }>) =>
      feishuRequest(
        `/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records/batch_update`,
        { method: 'POST', body: { records: chunk } },
      ),
  );
  return records.length;
}

export interface UpsertResult {
  inserted: number;
  updated: number;
}

export async function upsertRecords(
  appToken: string,
  tableId: string,
  rows: Array<{ key: string; fields: Record<string, unknown> }>,
  keyFields: string[],
  dateField: string,
  dates: string[],
): Promise<UpsertResult> {
  const existing: BitableRecord[] = await searchRecordsByDates(
    appToken,
    tableId,
    dateField,
    dates,
  );
  const index: Map<string, string> = new Map();
  for (const rec of existing) {
    const k: string = keyFields
      .map((f: string) => cellToPlain(rec.fields[f]))
      .join('||');
    index.set(k, rec.record_id);
  }

  const toCreate: Array<{ fields: Record<string, unknown> }> = [];
  const toUpdate: Array<{ record_id: string; fields: Record<string, unknown> }> =
    [];

  for (const row of rows) {
    const existingId: string | undefined = index.get(row.key);
    if (existingId) {
      toUpdate.push({ record_id: existingId, fields: row.fields });
    } else {
      toCreate.push({ fields: row.fields });
    }
  }

  const inserted: number = toCreate.length
    ? await batchCreate(appToken, tableId, toCreate)
    : 0;
  const updated: number = toUpdate.length
    ? await batchUpdate(appToken, tableId, toUpdate)
    : 0;
  return { inserted, updated };
}
