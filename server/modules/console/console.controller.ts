import {
  Body,
  Controller,
  Get,
  Post,
  Query,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { AppConfigService } from '../core/app-config.service';
import { AppInitService } from '../core/app-init.service';
import { ReportService } from '../core/report.service';
import { SyncLogService } from '../core/sync-log.service';
import { RegisterService } from '../core/register.service';
import { listBitableTables } from '../../common/utils/feishu-api';
import type {
  AppConfigDto,
  InitResultDto,
  ManualSyncRequest,
  DateRangeValidateResponse,
  RunTaskResponse,
  ProgressResponse,
  ReportTaskType,
  RegisterSessionDto,
} from '@shared/api.interface';

@Controller('api/console')
export class ConsoleController {
  constructor(
    private readonly appConfig: AppConfigService,
    private readonly appInit: AppInitService,
    private readonly reportService: ReportService,
    private readonly logService: SyncLogService,
    private readonly registerService: RegisterService,
  ) {}

  @Get('config')
  async getConfig(): Promise<AppConfigDto> {
    return this.appConfig.toDto();
  }

  @NeedLogin()
  @Post('register/start')
  registerStart(): { ok: boolean } {
    this.registerService.start();
    return { ok: true };
  }

  @Get('register/status')
  registerStatus(): RegisterSessionDto {
    return this.registerService.getSession();
  }

  @NeedLogin()
  @Post('register/cancel')
  registerCancel(): { ok: boolean } {
    this.registerService.cancel();
    return { ok: true };
  }

  @Get('base-tables')
  async baseTables(): Promise<{
    tables: Array<{ table_id: string; name: string }>;
  }> {
    const cfg: AppConfigDto = await this.appConfig.toDto();
    const appToken: string | undefined = cfg.base.copiedAppToken;
    if (!appToken) return { tables: [] };
    const tables = await listBitableTables(appToken);
    return {
      tables: tables.map((t) => ({ table_id: t.table_id, name: t.name })),
    };
  }

  @NeedLogin()
  @Post('init')
  async init(): Promise<InitResultDto> {
    const config: AppConfigDto = await this.appInit.runInit();
    return { ok: true, config };
  }

  @NeedLogin()
  @Post('retry-contact-sync')
  async retryContact(): Promise<InitResultDto> {
    const config: AppConfigDto = await this.appInit.retryContactSync();
    return { ok: true, config };
  }

  @NeedLogin()
  @Post('retry-contacts-range')
  async retryContactsRange(): Promise<InitResultDto> {
    const config: AppConfigDto = await this.appInit.retryContactsRange();
    return { ok: true, config };
  }

  @Get('validate-date-range')
  validateDateRange(
    @Query('taskType') taskType: string,
    @Query('startDate') startDate: string,
    @Query('endDate') endDate: string,
  ): DateRangeValidateResponse {
    return this.reportService.validate(
      taskType as ReportTaskType,
      startDate,
      endDate,
    );
  }

  @NeedLogin()
  @Post('manual-sync')
  async manualSync(@Body() body: ManualSyncRequest): Promise<RunTaskResponse> {
    const check = this.reportService.validate(
      body.taskType,
      body.startDate,
      body.endDate,
    );
    if (!check.ok) {
      return { logId: '', ok: false };
    }
    const logId: string = await this.reportService.beginLog({
      taskType: body.taskType,
      scope: body.scope,
      startDate: body.startDate,
      endDate: body.endDate,
      triggerType: 'manual',
      targetGeo: body.targetGeo,
      withProductVersion: body.withProductVersion,
    });
    void this.reportService.runReportSync({
      taskType: body.taskType,
      scope: body.scope,
      startDate: body.startDate,
      endDate: body.endDate,
      triggerType: 'manual',
      targetGeo: body.targetGeo,
      withProductVersion: body.withProductVersion,
      logId,
    });
    return { logId, ok: true };
  }

  @Get('progress')
  async progress(@Query('logId') logId: string): Promise<ProgressResponse> {
    if (!logId) return {};
    const progress = await this.logService.getProgress(logId);
    return { logId, progress: progress ?? undefined, status: progress?.status };
  }
}
