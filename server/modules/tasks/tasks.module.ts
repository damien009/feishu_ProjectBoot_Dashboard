import { Module } from '@nestjs/common';
import { CoreModule } from '../core/core.module';
import { TasksController } from './tasks.controller';

@Module({
  imports: [CoreModule],
  controllers: [TasksController],
})
export class TasksModule {}
