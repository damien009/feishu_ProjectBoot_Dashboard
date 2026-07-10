import { Injectable, Logger } from '@nestjs/common';
import {
  fetchAdminUserStats,
  fetchAdminDeptStats,
  type AdminUserStatRow,
  type AdminDeptStatRow,
} from '../../common/utils/feishu-api';
import { upsertRecords } from '../../common/utils/feishu-bitable';
import {
  validateDateRange,
  defaultDateRange,
  enumerateDates,
  mapUserRow,
  mapDeptRow,
  USER_KEY_FIELDS,
  DEPT_KEY_FIELDS,
} from '../../common/utils/report-fields';
import { AppConfigService } from './app-config.service';
import { AppInitService } from './app-init.service';
import { ContactService } from './contact.service';
import { SyncLogService } from './sync-log.service';
import type {
  ReportTaskType,
  SyncScopeDto,
  TriggerType,
} from '@shared/api.interface';

const ROOT_DEPARTMENT_ID: string = '0';

interface RunReportParams {
  taskType: ReportTaskType;
  scope: SyncScopeDto;
  startDate: string;
  endDate: string;
  triggerType: TriggerType;
  targetGeo?: string;
  withProductVersion?: boolean;
  taskId?: string;
  logId?: string;
}

interface MappedRow {
  key: string;
  fields: Record<string, unknown>;
}

@Injectable()
export class ReportService {
  private readonly logger: Logger = new Logger('ReportService');

  constructor(
    private readonly appConfig: AppConfigService,
    private readonly appInit: AppInitService,
    private readonly contactService: ContactService,
    private readonly logService: SyncLogService,
  ) {}

  getRunningLogId(taskType: ReportTaskType): string | null {
    return this.logService.getRunningLogId(taskType);
  }

  validate(
    taskType: ReportTaskType,
    startDate: string,
    endDate: string,
  ): { ok: boolean; reason?: string } {
    return validateDateRange(taskType, startDate, endDate);
  }

  /** 预生成 logId 并同步登记 running，供触发接口立即返回给前端轮询。 */
  async beginLog(input: {
    taskType: ReportTaskType;
    scope: SyncScopeDto;
    startDate: string;
    endDate: string;
    triggerType: TriggerType;
    targetGeo?: string;
    withProductVersion?: boolean;
    taskId?: string;
  }): Promise<string> {
    const targetDate: string =
      input.startDate === input.endDate
        ? input.startDate
        : `${input.startDate}~${input.endDate}`;
    return this.logService.begin({
      syncType: input.taskType,
      triggerType: input.triggerType,
      taskId: input.taskId,
      targetDate,
      scopeSnapshot: input.scope,
      optionsSnapshot: {
        targetGeo: input.targetGeo,
        withProductVersion:
          input.taskType === 'department_report'
            ? Boolean(input.withProductVersion)
            : undefined,
      },
    });
  }

  async runReportSync(
    params: RunReportParams,
  ): Promise<{ logId: string; ok: boolean }> {
    const {
      taskType,
      scope,
      startDate,
      endDate,
      targetGeo,
      withProductVersion,
      taskId,
    } = params;
    const logId: string =
      params.logId ??
      (await this.beginLog({
        taskType,
        scope,
        startDate,
        endDate,
        triggerType: params.triggerType,
        targetGeo,
        withProductVersion,
        taskId,
      }));

    try {
      const check = this.validate(taskType, startDate, endDate);
      if (!check.ok) throw new Error(check.reason);

      const cfg = await this.appConfig.toDto();
      const appToken: string | undefined = cfg.base.copiedAppToken;
      if (!appToken) throw new Error('尚未绑定多维表格，请先完成初始化');
      let tableId: string | undefined =
        taskType === 'user_report'
          ? cfg.base.userTableId
          : cfg.base.deptTableId;
      if (!tableId) {
        const discovered = await this.appInit.rediscoverTableIds();
        tableId = taskType === 'user_report' ? discovered.userTableId : discovered.deptTableId;
      }
      if (!tableId) {
        throw new Error(
          `未配置 ${
            taskType === 'user_report' ? '用户' : '部门'
          }维度表 table id（请在环境变量中设置）`,
        );
      }

      await this.logService.setProgress(logId, {
        status: 'running',
        progress: 5,
        stage: '校验配置',
      });

      let rows: MappedRow[] = [];

      if (taskType === 'user_report') {
        let memberFilter: Set<string> | null = null;
        if (scope.scopeType === 'user') {
          const filterSet: Set<string> =
            await this.contactService.openIdsToEmployeeIds(scope.userOpenIds);
          memberFilter = filterSet;
          await this.logService.addDetail(
            logId,
            'info',
            `用户维度：按成员，共 ${scope.userOpenIds.length} 人（命中 employee_id ${filterSet.size} 个，全量拉取后本地过滤）`,
          );
        } else if (scope.scopeType === 'department') {
          const openIds: Set<string> =
            await this.contactService.expandDepartmentMembers(
              scope.departmentIds,
              scope.containsChildDept,
            );
          const filterSet: Set<string> =
            await this.contactService.openIdsToEmployeeIds(openIds);
          memberFilter = filterSet;
          await this.logService.addDetail(
            logId,
            'info',
            `用户维度：按部门（含子部门=${scope.containsChildDept}），命中成员 ${openIds.size} 人（employee_id ${filterSet.size} 个，全量拉取后本地过滤）`,
          );
        } else {
          await this.logService.addDetail(logId, 'info', '用户维度：全量拉取');
        }

        await this.logService.setProgress(logId, {
          status: 'running',
          progress: 30,
          stage: '拉取用户统计',
        });
        const data: AdminUserStatRow[] = await fetchAdminUserStats({
          startDate,
          endDate,
          targetGeo,
        });
        const filtered: AdminUserStatRow[] = memberFilter
          ? data.filter((r: AdminUserStatRow) => memberFilter!.has(r.user_id))
          : data;
        rows = filtered.map(mapUserRow);
      } else {
        if (scope.scopeType === 'all') {
          await this.logService.addDetail(
            logId,
            'info',
            '部门维度：全量拉取（根部门 0 + 含子部门）',
          );
          await this.logService.setProgress(logId, {
            status: 'running',
            progress: 30,
            stage: '拉取部门统计',
          });
          const data: AdminDeptStatRow[] = await fetchAdminDeptStats({
            startDate,
            endDate,
            departmentId: ROOT_DEPARTMENT_ID,
            containsChildDept: true,
            targetGeo,
            withProductVersion,
          });
          rows = data.map(mapDeptRow);
        } else {
          await this.logService.addDetail(
            logId,
            'info',
            `部门维度：按部门，共 ${scope.departmentIds.length} 个，含子部门=${scope.containsChildDept}`,
          );
          const seen: Set<string> = new Set();
          let idx: number = 0;
          for (const deptId of scope.departmentIds) {
            const data: AdminDeptStatRow[] = await fetchAdminDeptStats({
              startDate,
              endDate,
              departmentId: deptId,
              containsChildDept: scope.containsChildDept,
              targetGeo,
              withProductVersion,
            });
            for (const r of data) {
              const key: string = `${r.date}||${r.department_id}`;
              if (seen.has(key)) continue;
              seen.add(key);
              rows.push(mapDeptRow(r));
            }
            idx++;
            await this.logService.setProgress(logId, {
              status: 'running',
              progress: Math.min(
                90,
                5 + Math.round((idx / scope.departmentIds.length) * 80),
              ),
              stage: `拉取部门统计 ${idx}/${scope.departmentIds.length}`,
              dataCount: rows.length,
            });
          }
        }
      }

      await this.logService.addDetail(
        logId,
        'info',
        `拉取完成，待写入 ${rows.length} 条`,
      );
      await this.logService.setProgress(logId, {
        status: 'running',
        progress: 92,
        stage: `写入多维表格（${rows.length} 条）`,
        dataCount: rows.length,
      });

      const keyFields: string[] =
        taskType === 'user_report' ? USER_KEY_FIELDS : DEPT_KEY_FIELDS;
      const dateField: string = keyFields[0];
      const dates: string[] = enumerateDates(startDate, endDate);
      const { inserted, updated } = await upsertRecords(
        appToken,
        tableId,
        rows,
        keyFields,
        dateField,
        dates,
      );
      await this.logService.addDetail(
        logId,
        'info',
        `写入完成：新增 ${inserted}，更新 ${updated}`,
      );

      await this.logService.setProgress(logId, {
        status: 'success',
        progress: 100,
        stage: '同步完成',
        dataCount: rows.length,
        insertedCount: inserted,
        updatedCount: updated,
      });
      await this.logService.finish(logId, 'success', {
        dataCount: rows.length,
        insertedCount: inserted,
        updatedCount: updated,
        failedCount: 0,
      });
      return { logId, ok: true };
    } catch (err) {
      const msg: string = (err as Error).message;
      await this.logService.addDetail(logId, 'error', `报表同步失败: ${msg}`);
      await this.logService.setProgress(logId, {
        status: 'failed',
        stage: '同步失败',
        errorMsg: msg,
      });
      await this.logService.finish(logId, 'failed', { errorMsg: msg });
      return { logId, ok: false };
    }
  }

  defaultRange(): { startDate: string; endDate: string } {
    return defaultDateRange();
  }
}
