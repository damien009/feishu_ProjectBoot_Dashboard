import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { LogsController } from './logs.controller';

@Module({
  imports: [CoreModule],
  controllers: [LogsController],
})
export class LogsModule {}
