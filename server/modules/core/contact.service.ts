import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  DRIZZLE_DATABASE,
  type PostgresJsDatabase,
} from '@lark-apaas/fullstack-nestjs-core';
import { eq, sql } from 'drizzle-orm';
import {
  syncContactDepartment,
  syncContactEmployee,
  syncContactIndex,
} from '../../database/schema';
import {
  fetchAllDepartments,
  fetchDepartmentUsers,
  type RawDepartment,
  type RawUser,
} from '../../common/utils/feishu-api';
import { mapWithConcurrency } from '../../common/utils/feishu-client';
import { AppConfigService } from './app-config.service';
import { SyncLogService } from './sync-log.service';
import type {
  ContactEmployeeDto,
  ContactTreeNodeDto,
  ContactSummaryDto,
  ContactMembersQuery,
  ContactMembersResponse,
  ContactTreeResponse,
} from '@shared/api.interface';

const MEMBER_FETCH_CONCURRENCY: number = 5;
const ROOT_DEPT_ID: string = '0';
const INDEX_ID: string = 'default';

interface DeptRow {
  openDepartmentId: string;
  name: string;
  parentOpenDepartmentId: string | null;
  departmentPath: string;
  memberCount: number;
  childrenIds: unknown;
}

interface EmpRow {
  openId: string;
  userId: string | null;
  name: string;
  email: string | null;
  jobTitle: string | null;
  avatarUrl: string | null;
  openDepartmentIds: unknown;
  departmentPaths: unknown;
}

interface IndexRow {
  id: string;
  departmentChildren: unknown;
  departmentMembers: unknown;
  departmentCount: number;
  employeeCount: number;
  syncedAt: Date | null;
}

interface WorkingDept {
  openDepartmentId: string;
  name: string;
  parentOpenDepartmentId?: string;
  departmentPath: string;
  memberCount: number;
  childrenIds: string[];
}

interface WorkingEmp {
  openId: string;
  userId?: string;
  name: string;
  email?: string;
  jobTitle?: string;
  avatarUrl?: string;
  openDepartmentIds: string[];
  departmentPaths: string[];
}

@Injectable()
export class ContactService {
  private readonly logger: Logger = new Logger('ContactService');
  private running: Promise<{ logId: string; ok: boolean }> | null = null;

  constructor(
    @Inject(DRIZZLE_DATABASE) private readonly db: PostgresJsDatabase,
    private readonly appConfig: AppConfigService,
    private readonly logService: SyncLogService,
  ) {}

  getRunningLogId(): string | null {
    return this.logService.getRunningLogId('contact');
  }

  sync(
    triggerType: 'init' | 'manual',
  ): Promise<{ logId: string; ok: boolean }> {
    if (this.running) return this.running;
    this.running = this.syncCore(triggerType).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private buildDepartmentPath(
    dept: WorkingDept,
    byId: Map<string, WorkingDept>,
  ): string {
    const names: string[] = [];
    let cur: WorkingDept | undefined = dept;
    const guard: Set<string> = new Set();
    while (cur && !guard.has(cur.openDepartmentId)) {
      guard.add(cur.openDepartmentId);
      names.unshift(cur.name);
      cur = cur.parentOpenDepartmentId
        ? byId.get(cur.parentOpenDepartmentId)
        : undefined;
    }
    return names.join('/');
  }

  private async syncCore(
    triggerType: 'init' | 'manual',
  ): Promise<{ logId: string; ok: boolean }> {
    const logId: string = await this.logService.begin({
      syncType: 'contact',
      triggerType,
    });
    await this.appConfig.setContactStatus('syncing');
    try {
      await this.logService.setProgress(logId, {
        status: 'running',
        step: 'prepare',
        progress: 2,
      });
      await this.logService.addDetail(logId, 'info', '开始通讯录同步');

      await this.logService.setProgress(logId, {
        status: 'running',
        step: 'fetch_department',
        progress: 10,
      });
      const rawDepts: RawDepartment[] = await fetchAllDepartments();
      await this.logService.addDetail(
        logId,
        'info',
        `拉取部门完成，共 ${rawDepts.length} 个`,
      );

      const departments: WorkingDept[] = rawDepts.map((d: RawDepartment) => ({
        openDepartmentId: d.open_department_id,
        name: d.name,
        parentOpenDepartmentId: d.parent_department_id,
        departmentPath: '',
        memberCount: d.member_count ?? 0,
        childrenIds: [],
      }));
      const byId: Map<string, WorkingDept> = new Map(
        departments.map((d: WorkingDept) => [d.openDepartmentId, d]),
      );
      for (const d of departments) {
        if (d.parentOpenDepartmentId && byId.has(d.parentOpenDepartmentId)) {
          byId.get(d.parentOpenDepartmentId)!.childrenIds.push(
            d.openDepartmentId,
          );
        }
      }
      for (const d of departments) {
        d.departmentPath = this.buildDepartmentPath(d, byId);
      }

      const fetchTargets: string[] = [
        ROOT_DEPT_ID,
        ...departments.map((d: WorkingDept) => d.openDepartmentId),
      ];
      await this.logService.setProgress(logId, {
        status: 'running',
        step: 'fetch_employee',
        progress: 20,
        departmentCount: departments.length,
        doneDepartments: 0,
      });
      const perTargetUsers: RawUser[][] = await mapWithConcurrency(
        fetchTargets,
        MEMBER_FETCH_CONCURRENCY,
        (deptId: string) => fetchDepartmentUsers(deptId),
        (doneCount: number) => {
          if (doneCount % 20 === 0 || doneCount === fetchTargets.length) {
            const pct: number =
              20 + Math.round((doneCount / fetchTargets.length) * 60);
            void this.logService.setProgress(logId, {
              status: 'running',
              step: 'fetch_employee',
              progress: pct,
              departmentCount: departments.length,
              doneDepartments: doneCount,
            });
          }
        },
      );

      const empByOpenId: Map<string, WorkingEmp> = new Map();
      const departmentMembers: Record<string, string[]> = {};
      fetchTargets.forEach((deptId: string, i: number) => {
        const users: RawUser[] = perTargetUsers[i] ?? [];
        const isRoot: boolean = deptId === ROOT_DEPT_ID;
        const dept: WorkingDept | undefined = isRoot
          ? undefined
          : byId.get(deptId);
        const deptPath: string = isRoot ? '根部门' : dept?.departmentPath ?? '';
        departmentMembers[deptId] = users.map((u: RawUser) => u.open_id);
        for (const u of users) {
          const existing: WorkingEmp | undefined = empByOpenId.get(u.open_id);
          if (existing) {
            if (!existing.openDepartmentIds.includes(deptId)) {
              existing.openDepartmentIds.push(deptId);
              existing.departmentPaths.push(deptPath);
            }
          } else {
            empByOpenId.set(u.open_id, {
              openId: u.open_id,
              userId: u.user_id,
              name: u.name,
              email: u.email ?? u.enterprise_email,
              jobTitle: u.job_title,
              avatarUrl: u.avatar?.avatar_240 ?? u.avatar?.avatar_origin,
              openDepartmentIds: [deptId],
              departmentPaths: [deptPath],
            });
          }
        }
      });
      const employees: WorkingEmp[] = [...empByOpenId.values()];
      await this.logService.addDetail(
        logId,
        'info',
        `拉取成员完成，共 ${employees.length} 人`,
      );

      await this.logService.setProgress(logId, {
        status: 'running',
        step: 'write_cache',
        progress: 85,
      });

      const departmentChildren: Record<string, string[]> = {};
      for (const d of departments) {
        departmentChildren[d.openDepartmentId] = d.childrenIds;
      }

      await this.persist(departments, employees, {
        departmentChildren,
        departmentMembers,
      });

      const syncedAt: Date = new Date();
      await this.appConfig.setContactStatus('success', { syncedAt });
      await this.logService.setProgress(logId, {
        status: 'success',
        step: 'done',
        progress: 100,
        departmentCount: departments.length,
        employeeCount: employees.length,
      });
      await this.logService.finish(logId, 'success', {
        dataCount: departments.length + employees.length,
      });
      return { logId, ok: true };
    } catch (err) {
      const msg: string = (err as Error).message;
      await this.logService.addDetail(logId, 'error', `通讯录同步失败: ${msg}`);
      await this.appConfig.setContactStatus('failed', { errorMsg: msg });
      await this.logService.setProgress(logId, {
        status: 'failed',
        stage: '同步失败',
        errorMsg: msg,
      });
      await this.logService.finish(logId, 'failed', { errorMsg: msg });
      return { logId, ok: false };
    }
  }

  private async persist(
    departments: WorkingDept[],
    employees: WorkingEmp[],
    indexes: {
      departmentChildren: Record<string, string[]>;
      departmentMembers: Record<string, string[]>;
    },
  ): Promise<void> {
    await this.db.execute(sql`DELETE FROM sync_contact_department`);
    await this.db.execute(sql`DELETE FROM sync_contact_employee`);

    const CHUNK: number = 500;
    for (let i = 0; i < departments.length; i += CHUNK) {
      const chunk: WorkingDept[] = departments.slice(i, i + CHUNK);
      await this.db.insert(syncContactDepartment).values(
        chunk.map((d: WorkingDept) => ({
          openDepartmentId: d.openDepartmentId,
          name: d.name,
          parentOpenDepartmentId: d.parentOpenDepartmentId ?? null,
          departmentPath: d.departmentPath,
          memberCount: d.memberCount,
          childrenIds: d.childrenIds,
        })),
      );
    }
    for (let i = 0; i < employees.length; i += CHUNK) {
      const chunk: WorkingEmp[] = employees.slice(i, i + CHUNK);
      await this.db.insert(syncContactEmployee).values(
        chunk.map((e: WorkingEmp) => ({
          openId: e.openId,
          userId: e.userId ?? null,
          name: e.name,
          email: e.email ?? null,
          jobTitle: e.jobTitle ?? null,
          avatarUrl: e.avatarUrl ?? null,
          openDepartmentIds: e.openDepartmentIds,
          departmentPaths: e.departmentPaths,
        })),
      );
    }

    await this.db.execute(sql`DELETE FROM sync_contact_index`);
    await this.db.insert(syncContactIndex).values({
      id: INDEX_ID,
      departmentChildren: indexes.departmentChildren,
      departmentMembers: indexes.departmentMembers,
      departmentCount: departments.length,
      employeeCount: employees.length,
      syncedAt: new Date(),
    });
  }

  private async getIndex(): Promise<IndexRow | null> {
    const rows: IndexRow[] = await this.db
      .select()
      .from(syncContactIndex)
      .where(eq(syncContactIndex.id, INDEX_ID));
    return rows[0] ?? null;
  }

  async getSummary(): Promise<ContactSummaryDto> {
    const cfg = await this.appConfig.toDto();
    const idx: IndexRow | null = await this.getIndex();
    return {
      status: cfg.contactCache.status,
      syncedAt: cfg.contactCache.syncedAt,
      departmentCount: idx?.departmentCount ?? 0,
      employeeCount: idx?.employeeCount ?? 0,
    };
  }

  async getTree(): Promise<ContactTreeResponse> {
    const summary: ContactSummaryDto = await this.getSummary();
    const deptRows: DeptRow[] = await this.db
      .select()
      .from(syncContactDepartment);
    const byId: Map<string, ContactTreeNodeDto> = new Map();
    const childrenMap: Map<string, string[]> = new Map();
    for (const d of deptRows) {
      byId.set(d.openDepartmentId, {
        openDepartmentId: d.openDepartmentId,
        name: d.name,
        departmentPath: d.departmentPath,
        memberCount: d.memberCount,
        children: [],
      });
      childrenMap.set(
        d.openDepartmentId,
        (d.childrenIds as string[]) ?? [],
      );
    }
    const roots: ContactTreeNodeDto[] = [];
    for (const d of deptRows) {
      const node: ContactTreeNodeDto = byId.get(d.openDepartmentId)!;
      const parentId: string | null = d.parentOpenDepartmentId;
      if (parentId && byId.has(parentId)) {
        byId.get(parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return { summary, tree: roots };
  }

  async getMembers(q: ContactMembersQuery): Promise<ContactMembersResponse> {
    const page: number = q.page && q.page > 0 ? q.page : 1;
    const pageSize: number = q.pageSize && q.pageSize > 0 ? q.pageSize : 20;
    const empRows: EmpRow[] = await this.db
      .select()
      .from(syncContactEmployee);

    let filtered: EmpRow[] = empRows;
    if (q.departmentId) {
      const memberSet: Set<string> = await this.expandDepartmentMembers(
        [q.departmentId],
        q.includeChildren ?? false,
      );
      filtered = filtered.filter((e: EmpRow) => memberSet.has(e.openId));
    }
    if (q.keyword) {
      const kw: string = q.keyword.toLowerCase();
      filtered = filtered.filter(
        (e: EmpRow) =>
          e.name.toLowerCase().includes(kw) ||
          e.openId.toLowerCase().includes(kw) ||
          (e.email ?? '').toLowerCase().includes(kw) ||
          (e.jobTitle ?? '').toLowerCase().includes(kw),
      );
    }
    const total: number = filtered.length;
    const start: number = (page - 1) * pageSize;
    const pageItems: EmpRow[] = filtered.slice(start, start + pageSize);
    return {
      items: pageItems.map((e: EmpRow) => this.empToDto(e)),
      total,
      page,
      pageSize,
    };
  }

  private empToDto(e: EmpRow): ContactEmployeeDto {
    return {
      openId: e.openId,
      userId: e.userId ?? undefined,
      name: e.name,
      email: e.email ?? undefined,
      jobTitle: e.jobTitle ?? undefined,
      avatarUrl: e.avatarUrl ?? undefined,
      openDepartmentIds: (e.openDepartmentIds as string[]) ?? [],
      departmentPaths: (e.departmentPaths as string[]) ?? [],
    };
  }

  async expandDepartments(
    rootIds: string[],
    includeChildren: boolean,
  ): Promise<string[]> {
    const idx: IndexRow | null = await this.getIndex();
    if (!idx) throw new Error('通讯录缓存不存在，请先同步通讯录');
    if (!includeChildren) return [...rootIds];
    const children: Record<string, string[]> =
      (idx.departmentChildren as Record<string, string[]>) ?? {};
    const result: Set<string> = new Set();
    const stack: string[] = [...rootIds];
    while (stack.length) {
      const id: string = stack.pop()!;
      if (result.has(id)) continue;
      result.add(id);
      for (const c of children[id] ?? []) stack.push(c);
    }
    return [...result];
  }

  async expandDepartmentMembers(
    rootIds: string[],
    includeChildren: boolean,
  ): Promise<Set<string>> {
    const idx: IndexRow | null = await this.getIndex();
    if (!idx) throw new Error('通讯录缓存不存在，请先同步通讯录');
    const deptIds: string[] = includeChildren
      ? await this.expandDepartments(rootIds, true)
      : [...rootIds];
    const members: Record<string, string[]> =
      (idx.departmentMembers as Record<string, string[]>) ?? {};
    const set: Set<string> = new Set();
    for (const id of deptIds) {
      for (const openId of members[id] ?? []) set.add(openId);
    }
    return set;
  }

  async openIdsToEmployeeIds(openIds: Iterable<string>): Promise<Set<string>> {
    const empRows: EmpRow[] = await this.db
      .select({
        openId: syncContactEmployee.openId,
        userId: syncContactEmployee.userId,
      } as never)
      .from(syncContactEmployee);
    const byOpenId: Map<string, string | null> = new Map(
      empRows.map((e: EmpRow) => [e.openId, e.userId]),
    );
    const result: Set<string> = new Set();
    for (const openId of openIds) {
      const userId: string | null | undefined = byOpenId.get(openId);
      if (userId) result.add(userId);
    }
    return result;
  }
}
