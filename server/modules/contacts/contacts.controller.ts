import { Controller, Get, Post, Query } from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import { ContactService } from '../core/contact.service';
import type {
  ContactTreeResponse,
  ContactMembersResponse,
  ProgressResponse,
  RunTaskResponse,
} from '@shared/api.interface';

@Controller('api/contacts')
export class ContactsController {
  constructor(private readonly contactService: ContactService) {}

  @Get('tree')
  async tree(): Promise<ContactTreeResponse> {
    return this.contactService.getTree();
  }

  @Get('members')
  async members(
    @Query('departmentId') departmentId?: string,
    @Query('keyword') keyword?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('includeChildren') includeChildren?: string,
  ): Promise<ContactMembersResponse> {
    return this.contactService.getMembers({
      departmentId,
      keyword,
      page: page ? parseInt(page, 10) : undefined,
      pageSize: pageSize ? parseInt(pageSize, 10) : undefined,
      includeChildren: includeChildren === 'true',
    });
  }

  @NeedLogin()
  @Post('sync')
  async sync(): Promise<RunTaskResponse> {
    void this.contactService.sync('manual');
    const logId: string = this.contactService.getRunningLogId() ?? '';
    return { logId, ok: true };
  }

  @Get('sync/progress')
  async progress(): Promise<ProgressResponse> {
    const logId: string | null = this.contactService.getRunningLogId();
    return { logId: logId ?? undefined };
  }
}
