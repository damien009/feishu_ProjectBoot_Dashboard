import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { desc, eq } from 'drizzle-orm';
import { syncTask } from '../../database/schema';
import { ReportService } from './report.service';
import type {
  SyncTaskDto,
  CreateTaskRequest,
  UpdateTaskRequest,
  ReportTaskType,
  ScopeType,
  SyncScopeDto,
  TriggerType,
} from '@shared/api.interface';

let counter: number = 0;
function genId(): string {
  counter = (counter + 1) % 100000;
  return `task_${Date.now().toString(36)}_${counter.toString(36)}`;
}

interface TaskRow {
  id: string;
  name: string;
  taskType: string;
  enabled: boolean;
  dailyTime: string;
  scopeType: string;
  scopeDepartmentIds: unknown;
  scopeUserOpenIds: unknown;
  containsChildDept: boolean;
  targetGeo: string | null;
  withProductVersion: boolean;
  lastExecTime: Date | null;
  lastExecStatus: string | null;
  lastAutoRunDate: string | null;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class TaskService {
  private readonly logger: Logger = new Logger('TaskService');

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly reportService: ReportService,
  ) {}

  async list(): Promise<SyncTaskDto[]> {
    const rows: TaskRow[] = await this.db
      .select()
      .from(syncTask)
      .orderBy(desc(syncTask.createdAt));
    return rows.map((r: TaskRow) => this.rowToDto(r));
  }

  async getById(id: string): Promise<SyncTaskDto | null> {
    const rows: TaskRow[] = await this.db
      .select()
      .from(syncTask)
      .where(eq(syncTask.id, id));
    return rows[0] ? this.rowToDto(rows[0]) : null;
  }

  async create(req: CreateTaskRequest): Promise<SyncTaskDto> {
    const id: string = genId();
    const now: Date = new Date();
    await this.db.insert(syncTask).values({
      id,
      name: req.name,
      taskType: req.taskType,
      enabled: req.enabled,
      dailyTime: req.dailyTime,
      scopeType: req.syncScope.scopeType,
      scopeDepartmentIds: req.syncScope.departmentIds,
      scopeUserOpenIds: req.syncScope.userOpenIds,
      containsChildDept: req.syncScope.containsChildDept,
      targetGeo: req.targetGeo ?? null,
      withProductVersion: req.withProductVersion ?? false,
      createdAt: now,
      updatedAt: now,
    });
    const dto: SyncTaskDto | null = await this.getById(id);
    return dto!;
  }

  async update(id: string, req: UpdateTaskRequest): Promise<SyncTaskDto | null> {
    const patch: Partial<TaskRow> = { updatedAt: new Date() };
    if (req.name !== undefined) patch.name = req.name;
    if (req.taskType !== undefined) patch.taskType = req.taskType;
    if (req.enabled !== undefined) patch.enabled = req.enabled;
    if (req.dailyTime !== undefined) patch.dailyTime = req.dailyTime;
    if (req.targetGeo !== undefined) patch.targetGeo = req.targetGeo ?? null;
    if (req.withProductVersion !== undefined) {
      patch.withProductVersion = req.withProductVersion;
    }
    if (req.syncScope !== undefined) {
      patch.scopeType = req.syncScope.scopeType;
      patch.scopeDepartmentIds = req.syncScope.departmentIds;
      patch.scopeUserOpenIds = req.syncScope.userOpenIds;
      patch.containsChildDept = req.syncScope.containsChildDept;
    }
    await this.db.update(syncTask).set(patch).where(eq(syncTask.id, id));
    return this.getById(id);
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(syncTask).where(eq(syncTask.id, id));
  }

  async markExec(
    id: string,
    status: 'success' | 'failed' | 'running',
  ): Promise<void> {
    await this.db
      .update(syncTask)
      .set({ lastExecTime: new Date(), lastExecStatus: status })
      .where(eq(syncTask.id, id));
  }

  async markAutoRun(id: string, day: string): Promise<void> {
    await this.db
      .update(syncTask)
      .set({ lastAutoRunDate: day, lastExecStatus: 'running' })
      .where(eq(syncTask.id, id));
  }

  /** 触发一次任务执行（异步）。返回预生成 logId，前端可轮询进度。 */
  async runNow(
    id: string,
    triggerType: TriggerType,
  ): Promise<{ logId: string } | null> {
    const dto: SyncTaskDto | null = await this.getById(id);
    if (!dto) return null;
    const { startDate, endDate } = this.reportService.defaultRange();
    const logId: string = await this.reportService.beginLog({
      taskType: dto.taskType,
      scope: dto.syncScope,
      startDate,
      endDate,
      triggerType,
      targetGeo: dto.targetGeo,
      withProductVersion: dto.withProductVersion,
      taskId: dto.id,
    });
    void this.reportService
      .runReportSync({
        taskType: dto.taskType,
        scope: dto.syncScope,
        startDate,
        endDate,
        triggerType,
        targetGeo: dto.targetGeo,
        withProductVersion: dto.withProductVersion,
        taskId: dto.id,
        logId,
      })
      .then((r: { logId: string; ok: boolean }) => {
        void this.markExec(id, r.ok ? 'success' : 'failed');
      });
    return { logId };
  }

  private rowToDto(r: TaskRow): SyncTaskDto {
    const scope: SyncScopeDto = {
      scopeType: r.scopeType as ScopeType,
      departmentIds: (r.scopeDepartmentIds as string[]) ?? [],
      userOpenIds: (r.scopeUserOpenIds as string[]) ?? [],
      containsChildDept: r.containsChildDept,
    };
    return {
      id: r.id,
      name: r.name,
      taskType: r.taskType as ReportTaskType,
      enabled: r.enabled,
      dailyTime: r.dailyTime,
      syncScope: scope,
      targetGeo: r.targetGeo ?? undefined,
      withProductVersion: r.withProductVersion,
      lastExecTime: r.lastExecTime ? r.lastExecTime.toISOString() : undefined,
      lastExecStatus:
        (r.lastExecStatus as 'success' | 'failed' | 'running') ?? undefined,
      lastAutoRunDate: r.lastAutoRunDate ?? undefined,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
