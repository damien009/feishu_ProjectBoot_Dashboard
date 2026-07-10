import { Logger } from '@nestjs/common';

/** 飞书 API 统一错误 */
export class FeishuError extends Error {
  code: number;
  httpStatus: number;
  constructor(message: string, code: number, httpStatus: number) {
    super(message);
    this.name = 'FeishuError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

interface FeishuEnvelope<T> {
  code: number;
  msg: string;
  data?: T;
}

const logger: Logger = new Logger('FeishuClient');

function getBaseUrl(): string {
  return process.env.FEISHU_BASE_URL || 'https://open.feishu.cn';
}

/**
 * 运行时凭证覆盖。优先级：一键创建（写 DB）加载的凭证 > 环境变量兜底。
 * 由 CredentialService 在启动时与注册成功后调用 setRuntimeCredentials 注入。
 */
let runtimeCreds: { appId: string; appSecret: string } | null = null;
let cachedToken: { token: string; expireAt: number } | null = null;

export function setRuntimeCredentials(
  appId: string,
  appSecret: string,
): void {
  runtimeCreds = { appId, appSecret };
  cachedToken = null;
}

export function clearRuntimeCredentials(): void {
  runtimeCreds = null;
  cachedToken = null;
}

/** 读环境变量，把空串与占位符 "empty"（沙箱 env-pull 对缺失键的填充）视为未设置。 */
function envVal(key: string): string {
  const v: string = process.env[key] || '';
  if (v === '' || v === 'empty') return '';
  return v;
}

export function hasCredentials(): boolean {
  if (runtimeCreds?.appId && runtimeCreds.appSecret) return true;
  return Boolean(envVal('FEISHU_APP_ID') && envVal('FEISHU_APP_SECRET'));
}

function getCreds(): { appId: string; appSecret: string } {
  if (runtimeCreds?.appId && runtimeCreds.appSecret) return runtimeCreds;
  const appId: string = envVal('FEISHU_APP_ID');
  const appSecret: string = envVal('FEISHU_APP_SECRET');
  if (!appId || !appSecret) {
    throw new FeishuError(
      '飞书凭证未配置：请先完成「一键创建飞书应用」或设置 FEISHU_APP_ID / FEISHU_APP_SECRET',
      -1,
      0,
    );
  }
  return { appId, appSecret };
}

/** 当前生效的 App ID（一键创建凭证优先于环境变量）。用于需要 app_id 路径参数的接口。 */
export function getCurrentAppId(): string {
  return getCreds().appId;
}

async function fetchTenantToken(): Promise<string> {
  const now: number = Date.now();
  if (cachedToken && cachedToken.expireAt - 60_000 > now) {
    return cachedToken.token;
  }
  const creds: { appId: string; appSecret: string } = getCreds();
  const resp: Response = await fetch(
    `${getBaseUrl()}/open-apis/auth/v3/tenant_access_token/internal`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        app_id: creds.appId,
        app_secret: creds.appSecret,
      }),
    },
  );
  const json: {
    code: number;
    msg: string;
    tenant_access_token?: string;
    expire?: number;
  } = await resp.json();
  if (json.code !== 0 || !json.tenant_access_token) {
    throw new FeishuError(
      `获取 tenant_access_token 失败: ${json.msg}`,
      json.code,
      resp.status,
    );
  }
  cachedToken = {
    token: json.tenant_access_token,
    expireAt: now + (json.expire ?? 7200) * 1000,
  };
  return cachedToken.token;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r: (v: void) => void) => setTimeout(r, ms));
}

interface RequestOpts {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  params?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  maxRetries?: number;
}

const RETRYABLE_CODES: Set<number> = new Set([
  99991400, 1254290, 1254291, 1254607,
]);

export async function feishuRequest<T>(
  pathName: string,
  opts: RequestOpts = {},
): Promise<T> {
  const { method = 'GET', params, body, maxRetries = 8 } = opts;
  const url: URL = new URL(`${getBaseUrl()}${pathName}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }

  let attempt: number = 0;
  for (;;) {
    const token: string = await fetchTenantToken();
    const resp: Response = await fetch(url.toString(), {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if ((resp.status === 429 || resp.status >= 500) && attempt < maxRetries) {
      const backoff: number = Math.min(1000 * 2 ** attempt, 16_000);
      attempt++;
      await sleep(backoff);
      continue;
    }

    let json: FeishuEnvelope<T>;
    try {
      json = (await resp.json()) as FeishuEnvelope<T>;
    } catch {
      throw new FeishuError(`飞书响应非 JSON, http=${resp.status}`, -1, resp.status);
    }

    if (RETRYABLE_CODES.has(json.code) && attempt < maxRetries) {
      const backoff: number = Math.min(1000 * 2 ** attempt, 16_000);
      attempt++;
      await sleep(backoff);
      continue;
    }

    if (json.code !== 0) {
      logger.warn(
        `飞书接口错误 [${pathName}]: ${json.msg} (code=${json.code})`,
      );
      throw new FeishuError(
        `飞书接口错误 [${pathName}]: ${json.msg} (code=${json.code})`,
        json.code,
        resp.status,
      );
    }
    return json.data as T;
  }
}

export async function paginate<TItem, TData>(
  pathName: string,
  baseParams: Record<string, string | number | boolean | undefined>,
  extract: (data: TData) => {
    items: TItem[];
    hasMore: boolean;
    pageToken?: string;
  },
  onPage?: (pageIndex: number, count: number) => void,
): Promise<TItem[]> {
  const all: TItem[] = [];
  let pageToken: string | undefined;
  let pageIndex: number = 0;
  for (;;) {
    const data: TData = await feishuRequest<TData>(pathName, {
      params: { ...baseParams, page_token: pageToken },
    });
    const {
      items,
      hasMore,
      pageToken: next,
    }: { items: TItem[]; hasMore: boolean; pageToken?: string } = extract(data);
    all.push(...items);
    onPage?.(pageIndex, items.length);
    pageIndex++;
    if (!hasMore || !next) break;
    pageToken = next;
  }
  return all;
}

export function resetTokenCache(): void {
  cachedToken = null;
}

/** 有限并发地对一批输入执行异步任务，保序返回结果。 */
export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  onProgress?: (done: number, total: number) => void,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next: number = 0;
  let done: number = 0;
  const total: number = items.length;

  async function runOne(): Promise<void> {
    for (;;) {
      const i: number = next++;
      if (i >= total) return;
      results[i] = await worker(items[i], i);
      done++;
      onProgress?.(done, total);
    }
  }

  const workers: Promise<void>[] = Array.from(
    { length: Math.min(concurrency, total) },
    () => runOne(),
  );
  await Promise.all(workers);
  return results;
}
