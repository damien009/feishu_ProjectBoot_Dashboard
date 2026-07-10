import { Controller, Get, Param, Query } from '@nestjs/common';
import { SyncLogService } from '../core/sync-log.service';
import type {
  LogsResponse,
  SyncLogDto,
  TriggerType,
  SyncType,
  SyncStatus,
} from '@shared/api.interface';

@Controller('api/logs')
export class LogsController {
  constructor(private readonly logService: SyncLogService) {}

  @Get()
  async list(
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('triggerType') triggerType?: string,
    @Query('syncType') syncType?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ): Promise<LogsResponse> {
    return this.logService.query({
      startDate,
      endDate,
      triggerType: triggerType as TriggerType | undefined,
      syncType: syncType as SyncType | undefined,
      status: status as SyncStatus | undefined,
      page: page ? parseInt(page, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize, 10) : undefined,
    });
  }

  @Get(':id')
  async detail(@Param('id') id: string): Promise<SyncLogDto | null> {
    return this.logService.getById(id);
  }
}
