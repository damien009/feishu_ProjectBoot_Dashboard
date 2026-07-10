import { Module } from '@nestjs/common';
import { AppConfigService } from './app-config.service';
import { SyncLogService } from './sync-log.service';
import { ContactService } from './contact.service';
import { ReportService } from './report.service';
import { TaskService } from './task.service';
import { AppInitService } from './app-init.service';
import { SchedulerService } from './scheduler.service';
import { RegisterService } from './register.service';

@Module({
  providers: [
    AppConfigService,
    SyncLogService,
    ContactService,
    ReportService,
    TaskService,
    AppInitService,
    SchedulerService,
    RegisterService,
  ],
  exports: [
    AppConfigService,
    SyncLogService,
    ContactService,
    ReportService,
    TaskService,
    AppInitService,
    RegisterService,
  ],
})
export class CoreModule {}
