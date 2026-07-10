import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { TaskService } from '../core/task.service';
import type {
  SyncTaskDto,
  CreateTaskRequest,
  UpdateTaskRequest,
  RunTaskResponse,
} from '@shared/api.interface';

@Controller('api/tasks')
export class TasksController {
  constructor(private readonly taskService: TaskService) {}

  @Get()
  async list(): Promise<SyncTaskDto[]> {
    return this.taskService.list();
  }

  @NeedLogin()
  @Post()
  async create(@Body() body: CreateTaskRequest): Promise<SyncTaskDto> {
    return this.taskService.create(body);
  }

  @NeedLogin()
  @Post(':id/run')
  async run(@Param('id') id: string): Promise<RunTaskResponse> {
    const result = await this.taskService.runNow(id, 'manual');
    if (!result) return { logId: '', ok: false };
    return { logId: result.logId, ok: true };
  }

  @NeedLogin()
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() body: UpdateTaskRequest,
  ): Promise<SyncTaskDto | null> {
    return this.taskService.update(id, body);
  }

  @NeedLogin()
  @Delete(':id')
  async remove(@Param('id') id: string): Promise<{ ok: boolean }> {
    await this.taskService.remove(id);
    return { ok: true };
  }
}
