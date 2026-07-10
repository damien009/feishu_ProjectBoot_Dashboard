import { Injectable, Logger } from '@nestjs/common';
import * as lark from '@larksuiteoapi/node-sdk';
import { AppConfigService } from './app-config.service';

export type RegisterStatus = 'idle' | 'pending' | 'success' | 'failed';

export interface RegisterSessionDto {
  status: RegisterStatus;
  url?: string;
  expireAt?: number;
  appIdMasked?: string;
  errorCode?: string;
  errorMsg?: string;
}

interface RegisterSession extends RegisterSessionDto {
  abort?: AbortController;
}

// V1 默认申请的租户 Scope（与 AGENTS.md / prd.md 权限清单对齐）
const DEFAULT_TENANT_SCOPES: string[] = [
  'admin:admin_dept_stat:readonly',
  'admin:admin_user_stat:readonly',
  'admin:app.info:readonly',
  'application:app_slash_command:read',
  'application:app_slash_command:write',
  'application:application.contacts_range:write',
  'application:application:self_manage',
  'application:bot.basic_info:read',
  'application:application.contacts_range:write',
  'application:bot.menu:write',
  'base:app:copy',
  'base:app:create',
  'base:app:read',
  'base:app:update',
  'base:block:create',
  'base:block:delete',
  'base:block:read',
  'base:block:update',
  'base:collaborator:create',
  'base:collaborator:delete',
  'base:collaborator:read',
  'base:dashboard:copy',
  'base:dashboard:create',
  'base:dashboard:delete',
  'base:dashboard:read',
  'base:dashboard:update',
  'base:field:create',
  'base:field:delete',
  'base:field:read',
  'base:field:update',
  'base:field_group:create',
  'base:form:create',
  'base:form:delete',
  'base:form:read',
  'base:form:update',
  'base:history:read',
  'base:record:create',
  'base:record:delete',
  'base:record:read',
  'base:record:retrieve',
  'base:record:update',
  'base:role:create',
  'base:role:delete',
  'base:role:read',
  'base:role:update',
  'base:table:create',
  'base:table:delete',
  'base:table:read',
  'base:table:update',
  'base:view:read',
  'base:view:write_only',
  'base:workflow:create',
  'base:workflow:delete',
  'base:workflow:read',
  'base:workflow:update',
  'base:workflow:write',
  'base:workspace:list',
  'cardkit:card:read',
  'cardkit:card:write',
  'contact:contact.base:readonly',
  'contact:department.base:readonly',
  'contact:department.organize:readonly',
  'contact:user.base:readonly',
  'contact:user.basic_profile:readonly',
  'contact:user.employee_id:readonly',
  'docs:document.comment:create',
  'docs:document.comment:delete',
  'docs:document.comment:read',
  'docs:document.comment:update',
  'docs:document.comment:write_only',
  'docs:document:copy',
  'docx:document.block:convert',
  'docx:document:readonly',
  'docx:document:write_only',
  'drive:drive',
  'drive:drive.metadata:readonly',
  'im:chat.members:bot_access',
  'im:chat:create',
  'im:chat:read',
  'im:chat:update',
  'im:message.group_at_msg.include_bot:readonly',
  'im:message.group_at_msg:readonly',
  'im:message.p2p_msg:readonly',
  'im:message.pins:read',
  'im:message.pins:write_only',
  'im:message.reactions:read',
  'im:message.reactions:write_only',
  'im:message:readonly',
  'im:message:send_as_bot',
  'im:message:send_multi_users',
  'im:message:send_sys_msg',
  'im:message:update',
  'im:resource',
  'wiki:node:read',
];

const DEFAULT_USER_SCOPES: string[] = ['offline_access'];

@Injectable()
export class RegisterService {
  private readonly logger: Logger = new Logger('RegisterService');
  private session: RegisterSession = { status: 'idle' };

  constructor(private readonly appConfig: AppConfigService) {}

  getSession(): RegisterSessionDto {
    const { abort, ...rest } = this.session;
    void abort;
    return rest;
  }

  private baseUrl(): string {
    return process.env.FEISHU_BASE_URL || 'https://open.feishu.cn';
  }

  /** 启动一键创建流程；立即返回，二维码链接通过 onQRCodeReady 异步就绪。 */
  start(): void {
    if (this.session.status === 'pending' && this.session.abort) {
      this.session.abort.abort();
    }
    const abort: AbortController = new AbortController();
    this.session = { status: 'pending', abort };

    const domain: string = this.baseUrl().includes('larksuite')
      ? 'accounts.larksuite.com'
      : 'accounts.feishu.cn';

    lark
      .registerApp({
        domain,
        source: 'feishu-sync-console',
        signal: abort.signal,
        appPreset: {
          name: '飞书同步控制台-{user}',
          desc: '通讯录同步与双维度报表同步到多维表格',
        },
        addons: {
          scopes: { tenant: DEFAULT_TENANT_SCOPES, user: DEFAULT_USER_SCOPES },
        },
        onQRCodeReady: (info: { url: string; expireIn: number }) => {
          this.session.url = info.url;
          this.session.expireAt = Date.now() + info.expireIn * 1000;
        },
        onStatusChange: () => {
          /* polling | slow_down | domain_switched：V1 不额外处理 */
        },
      })
      .then(async (result: { client_id: string; client_secret: string }) => {
        await this.appConfig.saveCredentials(
          result.client_id,
          result.client_secret,
        );
        this.session.status = 'success';
        this.session.appIdMasked = AppConfigService.maskAppId(
          result.client_id,
        );
        this.logger.log('一键创建飞书应用成功，凭证已持久化');
      })
      .catch(
        (e: { code?: string; description?: string; message?: string }) => {
          this.session.status = 'failed';
          this.session.errorCode = e.code;
          this.session.errorMsg = e.description ?? e.message ?? '一键创建失败';
          this.logger.error(`一键创建失败: ${this.session.errorMsg}`);
        },
      );
  }

  cancel(): void {
    if (this.session.status === 'pending' && this.session.abort) {
      this.session.abort.abort();
    }
    this.session = { status: 'idle' };
  }
}
