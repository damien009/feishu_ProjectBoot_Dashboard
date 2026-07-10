import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { cstHHmm, cstToday } from '../../common/utils/cst-time';
import { TaskService } from './task.service';
import { ReportService } from './report.service';
import type { SyncTaskDto } from '@shared/api.interface';

/**
 * V1 简单每日调度：每分钟扫描任务，命中 dailyTime（CST）且当天未自动执行则触发。
 * 注：托管环境若非常驻进程，定时可能不触发（B1 端到端命中不在本轮范围）。
 */
@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger: Logger = new Logger('SchedulerService');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly taskService: TaskService,
    private readonly reportService: ReportService,
  ) {}

  onModuleInit(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, 60_000);
    this.logger.log('每日定时调度已启动（每分钟扫描，CST 口径）');
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    try {
      const hhmm: string = cstHHmm();
      const day: string = cstToday();
      const tasks: SyncTaskDto[] = await this.taskService.list();
      for (const task of tasks) {
        if (!task.enabled) continue;
        if (task.dailyTime !== hhmm) continue;
        if (task.lastAutoRunDate === day) continue;
        await this.taskService.markAutoRun(task.id, day);
        const { startDate, endDate } = this.reportService.defaultRange();
        void this.reportService.runReportSync({
          taskType: task.taskType,
          scope: task.syncScope,
          startDate,
          endDate,
          triggerType: 'scheduled',
          targetGeo: task.targetGeo,
          withProductVersion: task.withProductVersion,
          taskId: task.id,
        });
      }
    } catch (err) {
      this.logger.error(`scheduler tick error: ${(err as Error).message}`);
    }
  }
}
