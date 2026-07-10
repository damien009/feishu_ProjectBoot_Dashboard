import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { eq } from 'drizzle-orm';
import { syncAppConfig } from '../../database/schema';
import {
  setRuntimeCredentials,
  clearRuntimeCredentials,
  hasCredentials,
} from '../../common/utils/feishu-client';
import type {
  AppConfigDto,
  InitStatus,
  ContactStatus,
  ContactsRangeStatus,
} from '@shared/api.interface';

const CONFIG_ID: string = 'default';
const TEMPLATE_TOKEN: string = 'MmBEbLiGjac3o9siyW8chxCCnPf';
/** 通讯录「可访问数据范围」写权限 scope，缺失时初始化无法自动设为全部成员。 */
const CONTACTS_RANGE_SCOPE: string = 'application:application.contacts_range:write';

interface AppConfigRow {
  id: string;
  initStatus: string;
  baseTemplateToken: string | null;
  baseCopiedAppToken: string | null;
  baseCopiedUrl: string | null;
  baseCopiedName: string | null;
  baseCopiedAt: Date | null;
  baseUserTableId: string | null;
  baseDeptTableId: string | null;
  baseOwnerOpenId: string | null;
  baseOwnerTransferredAt: Date | null;
  contactStatus: string;
  contactSyncedAt: Date | null;
  contactErrorMsg: string | null;
  contactsRangeStatus: string;
  contactsRangeExpandedAt: Date | null;
  contactsRangeErrorMsg: string | null;
  feishuClientId: string | null;
  feishuClientSecret: string | null;
  updatedAt: Date;
}

@Injectable()
export class AppConfigService implements OnModuleInit {
  private readonly logger: Logger = new Logger('AppConfigService');
  private effectiveAppId: string = '';

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  /** 启动时把 DB 里持久化的一键创建凭证注入 feishu-client（优先于环境变量）。 */
  async onModuleInit(): Promise<void> {
    try {
      const row: AppConfigRow = await this.getRow();
      if (row.feishuClientId && row.feishuClientSecret) {
        setRuntimeCredentials(row.feishuClientId, row.feishuClientSecret);
        this.effectiveAppId = row.feishuClientId;
        this.logger.log('已从 DB 加载一键创建凭证');
      } else {
        this.effectiveAppId = AppConfigService.envAppId();
      }
      await this.recoverTransientStatus(row);
    } catch (err) {
      this.logger.error(`加载凭证失败: ${(err as Error).message}`);
    }
  }

  /** 启动恢复：把中断的瞬态 init_status 回退到上一个稳定状态，避免卡在中间态。 */
  private async recoverTransientStatus(row: AppConfigRow): Promise<void> {
    const transientStatuses: Set<string> = new Set([
      'base_copying',
      'contacts_range_expanding',
      'contact_syncing',
    ]);
    if (!transientStatuses.has(row.initStatus)) return;

    let stableStatus: InitStatus;
    if (row.initStatus === 'base_copying' && !row.baseCopiedAppToken) {
      stableStatus = 'authorized';
    } else {
      stableStatus = 'base_bound';
    }
    this.logger.log(
      `检测到中断的瞬态 init_status=${row.initStatus}，回退到 ${stableStatus}`,
    );
    await this.patch({ initStatus: stableStatus });
    if (row.contactStatus === 'syncing') {
      await this.patch({ contactStatus: 'missing' });
    }
  }

  /** 当前是否已有可用凭证（DB 或环境变量）。 */
  credentialsConfigured(): boolean {
    return hasCredentials();
  }

  static maskAppId(appId: string): string {
    if (!appId) return '';
    if (appId.length <= 8) return appId;
    return `${appId.slice(0, 6)}****${appId.slice(-4)}`;
  }

  /** 环境变量里的 App ID，占位符 "empty" 视为未设置。 */
  static envAppId(): string {
    const v: string = process.env.FEISHU_APP_ID || '';
    return v === 'empty' ? '' : v;
  }

  static templateToken(): string {
    return process.env.TEMPLATE_BASE_TOKEN || TEMPLATE_TOKEN;
  }

  /** 保存一键创建拿到的凭证到 DB 并注入运行时。 */
  async saveCredentials(clientId: string, clientSecret: string): Promise<void> {
    await this.patch({
      feishuClientId: clientId,
      feishuClientSecret: clientSecret,
      initStatus: 'authorized',
    });
    setRuntimeCredentials(clientId, clientSecret);
    this.effectiveAppId = clientId;
  }

  /** 清除 DB 凭证并重置运行时（回退环境变量）。 */
  async clearCredentials(): Promise<void> {
    await this.patch({ feishuClientId: null, feishuClientSecret: null });
    clearRuntimeCredentials();
    this.effectiveAppId = AppConfigService.envAppId();
  }

  private currentAppId(): string {
    if (this.effectiveAppId) return this.effectiveAppId;
    return AppConfigService.envAppId();
  }

  /** 缺失范围写权限时，跳转开发者后台「权限管理」直接申请该 scope 的链接。app_id 非密钥，可安全外露。 */
  private contactsRangeScopeApplyUrl(): string | undefined {
    const appId: string = this.currentAppId();
    if (!appId) return undefined;
    const base: string = process.env.FEISHU_BASE_URL || 'https://open.feishu.cn';
    const host: string = base.includes('larksuite')
      ? 'https://open.larksuite.com'
      : 'https://open.feishu.cn';
    return `${host}/app/${appId}/auth?q=${CONTACTS_RANGE_SCOPE}&op_from=openapi&token_type=tenant`;
  }

  async getRow(): Promise<AppConfigRow> {
    const rows: AppConfigRow[] = await this.db
      .select()
      .from(syncAppConfig)
      .where(eq(syncAppConfig.id, CONFIG_ID));
    if (rows.length > 0) return rows[0];
    const credsReady: boolean = hasCredentials();
    await this.db.insert(syncAppConfig).values({
      id: CONFIG_ID,
      initStatus: credsReady ? 'authorized' : 'unauthorized',
      baseTemplateToken: AppConfigService.templateToken(),
      contactStatus: 'missing',
      updatedAt: new Date(),
    });
    const created: AppConfigRow[] = await this.db
      .select()
      .from(syncAppConfig)
      .where(eq(syncAppConfig.id, CONFIG_ID));
    return created[0];
  }

  async patch(patch: Partial<AppConfigRow>): Promise<AppConfigRow> {
    await this.getRow();
    await this.db
      .update(syncAppConfig)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(syncAppConfig.id, CONFIG_ID));
    const rows: AppConfigRow[] = await this.db
      .select()
      .from(syncAppConfig)
      .where(eq(syncAppConfig.id, CONFIG_ID));
    return rows[0];
  }

  async setInitStatus(status: InitStatus): Promise<void> {
    await this.patch({ initStatus: status });
  }

  async setContactStatus(
    status: ContactStatus,
    extra?: { syncedAt?: Date; errorMsg?: string | null },
  ): Promise<void> {
    await this.patch({
      contactStatus: status,
      contactSyncedAt: extra?.syncedAt ?? undefined,
      contactErrorMsg: extra?.errorMsg ?? null,
    });
  }

  async setContactsRangeStatus(
    status: ContactsRangeStatus,
    extra?: { expandedAt?: Date; errorMsg?: string | null },
  ): Promise<void> {
    await this.patch({
      contactsRangeStatus: status,
      contactsRangeExpandedAt: extra?.expandedAt ?? undefined,
      contactsRangeErrorMsg: extra?.errorMsg ?? null,
    });
  }

  async toDto(): Promise<AppConfigDto> {
    const row: AppConfigRow = await this.getRow();
    return {
      initStatus: row.initStatus as InitStatus,
      credentialsConfigured: hasCredentials(),
      appIdMasked: this.currentAppId()
        ? AppConfigService.maskAppId(this.currentAppId())
        : undefined,
      base: {
        copiedAppToken: row.baseCopiedAppToken ?? undefined,
        copiedBaseUrl: row.baseCopiedUrl ?? undefined,
        copiedBaseName: row.baseCopiedName ?? undefined,
        copiedAt: row.baseCopiedAt ? row.baseCopiedAt.toISOString() : undefined,
        userTableId: row.baseUserTableId ?? undefined,
        deptTableId: row.baseDeptTableId ?? undefined,
        ownerOpenId: row.baseOwnerOpenId ?? undefined,
        ownerTransferredAt: row.baseOwnerTransferredAt
          ? row.baseOwnerTransferredAt.toISOString()
          : undefined,
      },
      contactCache: {
        status: row.contactStatus as ContactStatus,
        syncedAt: row.contactSyncedAt
          ? row.contactSyncedAt.toISOString()
          : undefined,
        errorMsg: row.contactErrorMsg ?? undefined,
      },
      contactsRange: {
        status: row.contactsRangeStatus as ContactsRangeStatus,
        expandedAt: row.contactsRangeExpandedAt
          ? row.contactsRangeExpandedAt.toISOString()
          : undefined,
        errorMsg: row.contactsRangeErrorMsg ?? undefined,
        scopeApplyUrl: this.contactsRangeScopeApplyUrl(),
      },
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
    };
  }
}
