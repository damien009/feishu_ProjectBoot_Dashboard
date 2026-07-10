import { Injectable, Logger } from '@nestjs/common';
import {
  getRootFolderToken,
  copyFile,
  transferOwner,
  getAppOwnerOpenId,
  patchContactsRangeAll,
  listBitableTables,
  type BitableTableMeta,
} from '../../common/utils/feishu-api';
import { FeishuError } from '../../common/utils/feishu-client';
import { AppConfigService } from './app-config.service';
import { ContactService } from './contact.service';
import type { AppConfigDto } from '@shared/api.interface';

const USER_TABLE_NAME: string = '成员使用数据';
const DEPT_TABLE_NAME: string = '部门使用数据';

@Injectable()
export class AppInitService {
  private readonly logger: Logger = new Logger('AppInitService');

  constructor(
    private readonly appConfig: AppConfigService,
    private readonly contactService: ContactService,
  ) {}

  async runInit(): Promise<AppConfigDto> {
    if (!this.appConfig.credentialsConfigured()) {
      throw new Error(
        '飞书凭证未就绪：请配置 FEISHU_APP_ID / FEISHU_APP_SECRET',
      );
    }

    const row = await this.appConfig.getRow();

    if (!row.baseCopiedAppToken) {
      await this.appConfig.setInitStatus('base_copying');
      let file: { token: string; url: string; name: string };
      try {
        const folderToken: string = await getRootFolderToken();
        file = await copyFile({
          fileToken: AppConfigService.templateToken(),
          name: `飞书同步控制台数据表 ${new Date().toISOString().slice(0, 10)}`,
          type: 'bitable',
          folderToken,
        });
      } catch (err) {
        await this.appConfig.setInitStatus('error');
        throw err;
      }

      // 复制后的 Base 会生成全新 table_id，按表名自动发现用户/部门维度表。
      let userTableId: string | undefined = process.env.BASE_USER_TABLE_ID;
      let deptTableId: string | undefined = process.env.BASE_DEPT_TABLE_ID;
      try {
        const tables: BitableTableMeta[] = await listBitableTables(file.token);
        const userT: BitableTableMeta | undefined = tables.find(
          (t: BitableTableMeta) => t.name === USER_TABLE_NAME,
        );
        const deptT: BitableTableMeta | undefined = tables.find(
          (t: BitableTableMeta) => t.name === DEPT_TABLE_NAME,
        );
        if (userT) userTableId = userT.table_id;
        if (deptT) deptTableId = deptT.table_id;
      } catch (err) {
        this.logger.error(
          `自动发现数据表失败，回退环境变量: ${(err as Error).message}`,
        );
      }

      await this.appConfig.patch({
        initStatus: 'base_bound',
        baseTemplateToken: AppConfigService.templateToken(),
        baseCopiedAppToken: file.token,
        baseCopiedUrl: file.url,
        baseCopiedName: file.name,
        baseCopiedAt: new Date(),
        baseUserTableId: userTableId,
        baseDeptTableId: deptTableId,
      });

      const fresh = await this.appConfig.getRow();
      if (!fresh.baseOwnerTransferredAt) {
        try {
          const targetOpenId: string | undefined =
            process.env.BASE_OWNER_OPEN_ID || (await getAppOwnerOpenId());
          if (targetOpenId) {
            await transferOwner({
              token: file.token,
              type: 'bitable',
              memberOpenId: targetOpenId,
            });
            await this.appConfig.patch({
              baseOwnerOpenId: targetOpenId,
              baseOwnerTransferredAt: new Date(),
            });
          } else {
            this.logger.warn('未能确定 Base 转移目标 open_id，跳过所有权转移');
          }
        } catch (err) {
          this.logger.error(
            `Base 所有权转移失败: ${(err as Error).message}`,
          );
        }
      }
    } else {
      await this.appConfig.setInitStatus('base_bound');
    }

    // 通讯录同步前，先把「可访问数据范围」设为全部成员。
    // scope 足够只代表能调接口，范围不够会导致 admin 报表 / 通讯录只能读到部分人。
    await this.expandContactsRange();

    await this.appConfig.setInitStatus('contact_syncing');
    void this.contactService
      .sync('init')
      .then(async (result: { logId: string; ok: boolean }) => {
        await this.appConfig.setInitStatus(
          result.ok ? 'ready' : 'contact_sync_failed',
        );
      });

    return this.appConfig.toDto();
  }

  /**
   * 把通讯录「可访问数据范围」设为全部成员（PATCH contacts_range，设置即时生效）。
   * 已成功过则跳过。失败不阻断初始化（Base 已绑定），仅记录状态供前端引导：
   * 通常是缺 scope application:application.contacts_range:write，需去后台补权限并发版。
   */
  private async expandContactsRange(): Promise<void> {
    const row = await this.appConfig.getRow();
    if (row.contactsRangeStatus === 'success') return;

    await this.appConfig.setInitStatus('contacts_range_expanding');
    try {
      await patchContactsRangeAll();
      await this.appConfig.setContactsRangeStatus('success', {
        expandedAt: new Date(),
      });
    } catch (err) {
      const fe: FeishuError | null =
        err instanceof FeishuError ? err : null;
      const missingScope: boolean = fe?.code === 99991672;
      const msg: string = missingScope
        ? '缺少通讯录范围写权限（application:application.contacts_range:write），无法自动设为全部成员'
        : `设置通讯录可访问范围失败：${(err as Error).message}`;
      this.logger.warn(msg);
      await this.appConfig.setContactsRangeStatus('failed', { errorMsg: msg });
    }
  }

  async rediscoverTableIds(): Promise<{ userTableId?: string; deptTableId?: string }> {
    const row = await this.appConfig.getRow();
    if (!row.baseCopiedAppToken) return {};
    try {
      const tables: BitableTableMeta[] = await listBitableTables(row.baseCopiedAppToken);
      const userT = tables.find((t: BitableTableMeta) => t.name === USER_TABLE_NAME);
      const deptT = tables.find((t: BitableTableMeta) => t.name === DEPT_TABLE_NAME);
      const patch: Record<string, string> = {};
      if (userT && !row.baseUserTableId) patch.baseUserTableId = userT.table_id;
      if (deptT && !row.baseDeptTableId) patch.baseDeptTableId = deptT.table_id;
      if (Object.keys(patch).length > 0) {
        await this.appConfig.patch(patch);
        this.logger.log(`重新发现维度表: ${JSON.stringify(patch)}`);
      }
      return {
        userTableId: (patch.baseUserTableId as string) ?? (row.baseUserTableId ?? undefined),
        deptTableId: (patch.baseDeptTableId as string) ?? (row.baseDeptTableId ?? undefined),
      };
    } catch (err) {
      this.logger.error(`重新发现维度表失败: ${(err as Error).message}`);
      return {
        userTableId: row.baseUserTableId ?? undefined,
        deptTableId: row.baseDeptTableId ?? undefined,
      };
    }
  }

  async retryContactSync(): Promise<AppConfigDto> {
    await this.appConfig.setInitStatus('contact_syncing');
    void this.contactService
      .sync('manual')
      .then(async (result: { logId: string; ok: boolean }) => {
        await this.appConfig.setInitStatus(
          result.ok ? 'ready' : 'contact_sync_failed',
        );
      });
    return this.appConfig.toDto();
  }

  /**
   * 用户在后台补齐 scope 并发版后调用：重试设置通讯录可访问范围。
   * 成功则顺带重新同步一次通讯录（此前范围窄，可能只拉到了部分成员）。
   */
  async retryContactsRange(): Promise<AppConfigDto> {
    await this.expandContactsRange();
    const row = await this.appConfig.getRow();
    if (row.contactsRangeStatus === 'success') {
      await this.appConfig.setInitStatus('contact_syncing');
      void this.contactService
        .sync('manual')
        .then(async (result: { logId: string; ok: boolean }) => {
          await this.appConfig.setInitStatus(
            result.ok ? 'ready' : 'contact_sync_failed',
          );
        });
    }
    return this.appConfig.toDto();
  }
}
