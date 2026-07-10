import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { syncLog } from '../../database/schema';
import type {
  SyncLogDto,
  SyncType,
  TriggerType,
  SyncStatus,
  SyncScopeDto,
  ReportOptionsSnapshotDto,
  ProgressDto,
  SyncLogDetailEntryDto,
  LogsQuery,
  LogsResponse,
} from '@shared/api.interface';

let counter: number = 0;
function genId(prefix: string): string {
  counter = (counter + 1) % 100000;
  return `${prefix}_${Date.now().toString(36)}_${counter.toString(36)}`;
}

interface LogRow {
  id: string;
  taskId: string | null;
  triggerType: string;
  syncType: string;
  status: string;
  targetDate: string | null;
  scopeSnapshot: unknown;
  optionsSnapshot: unknown;
  progress: unknown;
  detail: unknown;
  startedAt: Date;
  finishedAt: Date | null;
  costTimeMs: number | null;
  dataCount: number | null;
  insertedCount: number | null;
  updatedCount: number | null;
  failedCount: number | null;
  errorMsg: string | null;
}

@Injectable()
export class SyncLogService {
  private readonly logger: Logger = new Logger('SyncLogService');
  private readonly runningByType: Map<SyncType, string> = new Map();

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
  ) {}

  getRunningLogId(syncType: SyncType): string | null {
    return this.runningByType.get(syncType) ?? null;
  }

  async begin(input: {
    syncType: SyncType;
    triggerType: TriggerType;
    taskId?: string;
    targetDate?: string;
    scopeSnapshot?: SyncScopeDto;
    optionsSnapshot?: ReportOptionsSnapshotDto;
    id?: string;
  }): Promise<string> {
    const id: string = input.id ?? genId('log');
    this.runningByType.set(input.syncType, id);
    const detail: SyncLogDetailEntryDto[] = [];
    await this.db.insert(syncLog).values({
      id,
      taskId: input.taskId ?? null,
      triggerType: input.triggerType,
      syncType: input.syncType,
      status: 'running',
      targetDate: input.targetDate ?? null,
      scopeSnapshot: input.scopeSnapshot ?? null,
      optionsSnapshot: input.optionsSnapshot ?? null,
      progress: { status: 'running', progress: 0 },
      detail,
      startedAt: new Date(),
    });
    return id;
  }

  async addDetail(
    id: string,
    level: 'info' | 'warn' | 'error',
    message: string,
  ): Promise<void> {
    const entry: SyncLogDetailEntryDto = {
      time: new Date().toISOString(),
      level,
      message,
    };
    if (level === 'error') this.logger.error(message);
    else this.logger.log(message);
    await this.db
      .update(syncLog)
      .set({ detail: sql`${syncLog.detail} || ${JSON.stringify([entry])}::jsonb` })
      .where(eq(syncLog.id, id));
  }

  async setProgress(id: string, progress: ProgressDto): Promise<void> {
    await this.db
      .update(syncLog)
      .set({ progress })
      .where(eq(syncLog.id, id));
  }

  async finish(
    id: string,
    status: SyncStatus,
    result: {
      dataCount?: number;
      insertedCount?: number;
      updatedCount?: number;
      failedCount?: number;
      errorMsg?: string;
    },
  ): Promise<void> {
    const rows: LogRow[] = await this.db
      .select()
      .from(syncLog)
      .where(eq(syncLog.id, id));
    const startedAt: Date = rows[0]?.startedAt ?? new Date();
    const finishedAt: Date = new Date();
    for (const [type, logId] of this.runningByType.entries()) {
      if (logId === id) this.runningByType.delete(type);
    }
    await this.db
      .update(syncLog)
      .set({
        status,
        finishedAt,
        costTimeMs: finishedAt.getTime() - startedAt.getTime(),
        dataCount: result.dataCount ?? null,
        insertedCount: result.insertedCount ?? null,
        updatedCount: result.updatedCount ?? null,
        failedCount: result.failedCount ?? null,
        errorMsg: result.errorMsg ?? null,
      })
      .where(eq(syncLog.id, id));
  }

  async getById(id: string): Promise<SyncLogDto | null> {
    const rows: LogRow[] = await this.db
      .select()
      .from(syncLog)
      .where(eq(syncLog.id, id));
    if (rows.length === 0) return null;
    return this.rowToDto(rows[0], true);
  }

  async getProgress(id: string): Promise<ProgressDto | null> {
    const rows: LogRow[] = await this.db
      .select()
      .from(syncLog)
      .where(eq(syncLog.id, id));
    if (rows.length === 0) return null;
    return (rows[0].progress as ProgressDto) ?? null;
  }

  async query(q: LogsQuery): Promise<LogsResponse> {
    const page: number = q.page && q.page > 0 ? q.page : 1;
    const pageSize: number = q.pageSize && q.pageSize > 0 ? q.pageSize : 20;
    const conds = [];
    if (q.startDate) {
      conds.push(gte(syncLog.startedAt, new Date(`${q.startDate}T00:00:00+08:00`)));
    }
    if (q.endDate) {
      conds.push(lte(syncLog.startedAt, new Date(`${q.endDate}T23:59:59+08:00`)));
    }
    if (q.triggerType) conds.push(eq(syncLog.triggerType, q.triggerType));
    if (q.syncType) conds.push(eq(syncLog.syncType, q.syncType));
    if (q.status) conds.push(eq(syncLog.status, q.status));
    const whereExpr = conds.length > 0 ? and(...conds) : undefined;

    const countRows: Array<{ count: string }> = whereExpr
      ? await this.db
          .select({ count: sql<string>`count(*)` })
          .from(syncLog)
          .where(whereExpr)
      : await this.db.select({ count: sql<string>`count(*)` }).from(syncLog);
    const total: number = Number(countRows[0]?.count ?? '0');

    const rows: LogRow[] = whereExpr
      ? await this.db
          .select()
          .from(syncLog)
          .where(whereExpr)
          .orderBy(desc(syncLog.startedAt))
          .limit(pageSize)
          .offset((page - 1) * pageSize)
      : await this.db
          .select()
          .from(syncLog)
          .orderBy(desc(syncLog.startedAt))
          .limit(pageSize)
          .offset((page - 1) * pageSize);

    return {
      items: rows.map((r: LogRow) => this.rowToDto(r, false)),
      total,
      page,
      pageSize,
    };
  }

  private rowToDto(row: LogRow, withDetail: boolean): SyncLogDto {
    return {
      id: row.id,
      taskId: row.taskId ?? undefined,
      triggerType: row.triggerType as TriggerType,
      syncType: row.syncType as SyncType,
      status: row.status as SyncStatus,
      targetDate: row.targetDate ?? undefined,
      scopeSnapshot: (row.scopeSnapshot as SyncScopeDto) ?? undefined,
      optionsSnapshot:
        (row.optionsSnapshot as ReportOptionsSnapshotDto) ?? undefined,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt ? row.finishedAt.toISOString() : undefined,
      costTimeMs: row.costTimeMs ?? undefined,
      dataCount: row.dataCount ?? undefined,
      insertedCount: row.insertedCount ?? undefined,
      updatedCount: row.updatedCount ?? undefined,
      failedCount: row.failedCount ?? undefined,
      errorMsg: row.errorMsg ?? undefined,
      detail: withDetail
        ? ((row.detail as SyncLogDetailEntryDto[]) ?? [])
        : undefined,
    };
  }
}
