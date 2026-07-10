import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Zap,
  Plus,
  RefreshCw,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  Trash2,
  Edit,
  User,
  Building2,
  ShieldAlert,
  ExternalLink,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import {
  getConfig,
  runInit,
  retryContactSync,
  retryContactsRange,
  listTasks,
  updateTask,
  deleteTask,
  runTask,
  getProgress,
  listLogs,
} from '@/api';
import { CreateTaskDialog } from './CreateTaskDialog';
import { EditTaskDialog } from './EditTaskDialog';
import { ManualSyncDialog } from './ManualSyncDialog';
import { AuthDialog } from './AuthDialog';
import type {
  AppConfigDto,
  SyncTaskDto,
  SyncLogDto,
  ProgressDto,
  ReportTaskType,
} from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

function fmtTime(iso?: string): string {
  if (!iso) return '—';
  const d: Date = new Date(iso);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtCost(ms?: number): string {
  if (!ms || ms < 0) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

const TRIGGER_LABEL: Record<string, string> = {
  manual: '手动',
  scheduled: '定时',
  init: '初始化',
};
const SYNC_TYPE_LABEL: Record<string, string> = {
  contact: '通讯录',
  user_report: '用户维度',
  department_report: '部门维度',
};

const ConsolePage: React.FC = () => {
  const navigate = useNavigate();
  const [cfg, setCfg] = useState<AppConfigDto | null>(null);
  const [tasks, setTasks] = useState<SyncTaskDto[]>([]);
  const [logs, setLogs] = useState<SyncLogDto[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<boolean>(false);
  const [initing, setIniting] = useState<boolean>(false);
  const [taskProgress, setTaskProgress] = useState<Record<string, ProgressDto>>(
    {},
  );
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [createType, setCreateType] = useState<ReportTaskType>('user_report');
  const [editOpen, setEditOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<SyncTaskDto | null>(null);
  const [manualOpen, setManualOpen] = useState<boolean>(false);
  const [manualTask, setManualTask] = useState<SyncTaskDto | null>(null);
  const [authOpen, setAuthOpen] = useState<boolean>(false);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [c, t, l] = await Promise.all([
        getConfig(),
        listTasks(),
        listLogs({ page: 1, pageSize: 8 }),
      ]);
      setCfg(c);
      setTasks(t);
      setLogs(l.items);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void refresh().finally(() => setLoading(false));
  }, [refresh]);

  const runningIds: string = tasks
    .filter((t: SyncTaskDto) => t.lastExecStatus === 'running')
    .map((t: SyncTaskDto) => t.id)
    .sort()
    .join(',');

  useEffect(() => {
    if (!runningIds) {
      setTaskProgress({});
      return;
    }
    let cancelled: boolean = false;
    const poll = async (): Promise<void> => {
      try {
        const ids: string[] = runningIds.split(',');
        const recent = await listLogs({ page: 1, pageSize: 20 });
        const latestByTask: Map<string, SyncLogDto> = new Map();
        for (const log of recent.items) {
          if (log.taskId && ids.includes(log.taskId) && !latestByTask.has(log.taskId)) {
            latestByTask.set(log.taskId, log);
          }
        }
        const next: Record<string, ProgressDto> = {};
        let settled: boolean = false;
        await Promise.all(
          [...latestByTask.entries()].map(async ([taskId, log]) => {
            const p = await getProgress(log.id);
            if (p.progress) next[taskId] = p.progress;
            if (p.progress?.status === 'success' || p.progress?.status === 'failed') {
              settled = true;
            }
          }),
        );
        if (cancelled) return;
        setTaskProgress(next);
        if (settled) {
          await refresh();
          return;
        }
      } catch {
        /* ignore single poll error */
      }
      if (!cancelled) pollRef.current = setTimeout(poll, 1500);
    };
    void poll();
    return () => {
      cancelled = true;
      if (pollRef.current) clearTimeout(pollRef.current);
    };
  }, [runningIds, refresh]);

  const pollUntilSettled = useCallback(async (): Promise<void> => {
    for (let i = 0; i < 600; i++) {
      const c = await getConfig();
      setCfg(c);
      if (c.initStatus === 'ready') {
        toast.success('初始化完成，系统就绪');
        await refresh();
        return;
      }
      if (c.initStatus === 'contact_sync_failed') {
        toast.warning('Base 已绑定，但通讯录同步失败，可单独重试');
        await refresh();
        return;
      }
      if (c.initStatus === 'error') {
        toast.error('初始化失败');
        return;
      }
      await new Promise((r: (v: void) => void) => setTimeout(r, 2000));
    }
  }, [refresh]);

  const runInitFlow = async (): Promise<void> => {
    setIniting(true);
    try {
      const r = await runInit();
      setCfg(r.config);
      if (r.config.initStatus === 'ready') {
        toast.success('初始化完成，系统就绪');
        await refresh();
      } else if (r.config.initStatus === 'contact_sync_failed') {
        toast.warning('Base 已绑定，但通讯录同步失败，可单独重试');
        await refresh();
      } else {
        toast.info('已复制多维表格，正在后台同步通讯录…');
        await refresh();
        await pollUntilSettled();
      }
    } catch (err: unknown) {
      const msg: string = err instanceof Error ? err.message : '初始化失败';
      toast.error(msg);
      await refresh();
    } finally {
      setIniting(false);
    }
  };

  // 「一键初始化」：无凭证先扫码授权，有凭证直接跑初始化。
  const handleStart = (): void => {
    if (!cfg?.credentialsConfigured) {
      setAuthOpen(true);
    } else {
      void runInitFlow();
    }
  };

  const handleAuthorized = async (): Promise<void> => {
    setAuthOpen(false);
    await refresh();
    await runInitFlow();
  };

  const handleRetryContact = async (): Promise<void> => {
    setIniting(true);
    try {
      await retryContactSync();
      toast.info('正在重试通讯录同步…');
      await refresh();
      await pollUntilSettled();
    } finally {
      setIniting(false);
    }
  };

  const handleRetryRange = async (): Promise<void> => {
    setIniting(true);
    try {
      const r = await retryContactsRange();
      setCfg(r.config);
      if (r.config.contactsRange?.status === 'success') {
        toast.success('通讯录可见范围已设为全部成员，正在重新同步…');
        await refresh();
        await pollUntilSettled();
      } else {
        toast.error('仍未生效：请确认权限已开通并发布新版本后再试');
        await refresh();
      }
    } catch {
      toast.error('重试失败，请稍后再试');
      await refresh();
    } finally {
      setIniting(false);
    }
  };

  const openCreate = (type: ReportTaskType): void => {
    setCreateType(type);
    setCreateOpen(true);
  };

  const openEdit = (t: SyncTaskDto): void => {
    setEditingTask(t);
    setEditOpen(true);
  };

  const toggleTask = async (t: SyncTaskDto, enabled: boolean): Promise<void> => {
    await updateTask(t.id, { enabled });
    toast.success(enabled ? '已启用' : '已禁用');
    await refresh();
  };

  const removeTask = async (t: SyncTaskDto): Promise<void> => {
    await deleteTask(t.id);
    toast.success('已删除');
    await refresh();
  };

  const handleRunTask = async (t: SyncTaskDto): Promise<void> => {
    const r = await runTask(t.id);
    if (r.ok) {
      toast.info('已触发同步');
      await refresh();
    } else {
      toast.error('触发失败');
    }
  };

  const openManualForTask = (t: SyncTaskDto): void => {
    setManualTask(t);
    setManualOpen(true);
  };

  const openAdhoc = (): void => {
    setManualTask(null);
    setManualOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (loadError && !cfg) {
    return (
      <Card className="rounded-2xl">
        <CardContent className="py-16 text-center">
          <div className="text-xl font-bold mb-2">无法加载应用状态</div>
          <div className="text-muted-foreground mb-7">
            未能连接后端服务，应用状态并未丢失。后端可能正在重启，请稍后重试。
          </div>
          <Button onClick={() => void refresh()}>
            <RefreshCw className="w-4 h-4" /> 重试
          </Button>
        </CardContent>
      </Card>
    );
  }

  const status: string = cfg?.initStatus ?? 'unauthorized';
  const isReady: boolean = status === 'ready';
  const contactFailed: boolean = status === 'contact_sync_failed';
  const busy: boolean =
    status === 'base_copying' ||
    status === 'contacts_range_expanding' ||
    status === 'contact_syncing';
  // scope 不足导致通讯录可见范围未能自动设为全部成员，需要引导用户补权限 + 发版。
  const rangeBlocked: boolean = cfg?.contactsRange?.status === 'failed';

  return (
    <div className="space-y-6">
      {/* 状态卡 */}
      <Card className="rounded-2xl" data-ai-section-type="card-stat">
        <CardContent className="p-8">
          {isReady ? (
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-success animate-pulse" />
                  <span className="font-bold text-lg">已连接</span>
                  <Badge variant="secondary">App {cfg?.appIdMasked || '—'}</Badge>
                </div>
                <div className="text-sm text-muted-foreground">
                  多维表格：
                  {cfg?.base.copiedBaseUrl ? (
                    <UniversalLink
                      to={cfg.base.copiedBaseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary underline underline-offset-2"
                    >
                      {cfg.base.copiedBaseName || '已绑定'}
                    </UniversalLink>
                  ) : (
                    '未绑定'
                  )}
                  ｜通讯录：{fmtTime(cfg?.contactCache.syncedAt)}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Button onClick={openAdhoc}>
                  <Zap className="w-4 h-4" /> 手动同步数据
                </Button>
                <Button variant="secondary" onClick={() => openCreate('user_report')}>
                  <Plus className="w-4 h-4" /> 用户维度任务
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => openCreate('department_report')}
                >
                  <Plus className="w-4 h-4" /> 部门维度任务
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-center py-5">
              <div className="text-xl font-bold mb-2">
                {contactFailed ? '通讯录同步失败' : '欢迎使用飞书同步控制台'}
              </div>
              <div className="text-muted-foreground mb-7 max-w-xl mx-auto">
                {contactFailed
                  ? 'Base 已复制绑定，但通讯录同步失败。可单独重试，成功后即可创建同步任务。'
                  : cfg?.credentialsConfigured
                    ? '凭证已就绪，一键复制模板多维表格、转移所有权、同步通讯录，全程零手动输入。'
                    : '扫码授权自动创建飞书应用，随后复制模板多维表格、转移所有权、同步通讯录，全程零手动输入。'}
              </div>
              {contactFailed ? (
                <Button
                  size="lg"
                  disabled={initing}
                  onClick={() => void handleRetryContact()}
                >
                  {initing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  重试通讯录同步
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="h-14 px-12 text-base font-bold rounded-2xl"
                  disabled={initing || busy}
                  onClick={handleStart}
                >
                  {initing || busy ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Zap className="w-5 h-5" />
                  )}
                  {busy
                    ? status === 'contacts_range_expanding'
                      ? '设置通讯录范围…'
                      : '初始化中…'
                    : cfg?.credentialsConfigured
                      ? '一键初始化'
                      : '一键创建飞书应用'}
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 通讯录可见范围引导：scope 不足时，接口无法自动把范围设为全部成员 */}
      {rangeBlocked && (
        <Card className="rounded-2xl border-warning/40 bg-warning/5">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-warning shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-base">
                  通讯录可见范围未开通，报表数据可能不全
                </div>
                <div className="text-sm text-muted-foreground">
                  API 权限已足够，但应用的「可访问的数据范围」还不是全部成员。需要补一个权限并发布新版本，
                  系统才能自动把范围设为全部成员，否则通讯录与活跃度报表只能读到部分人。
                </div>
              </div>
            </div>
            <div className="rounded-xl bg-background/60 border border-border p-4 text-sm space-y-2">
              <div className="font-semibold">操作步骤</div>
              <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                <li>
                  打开开发者后台「权限管理」，开通权限
                  <code className="mx-1 px-1.5 py-0.5 rounded bg-muted text-foreground text-xs">
                    application:application.contacts_range:write
                  </code>
                </li>
                <li>在「版本管理与发布」创建并发布新版本（企业自建应用通常秒过审）</li>
                <li>发布生效后，回到本页点击「重试」</li>
              </ol>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {cfg?.contactsRange?.scopeApplyUrl && (
                <Button variant="secondary" asChild>
                  <UniversalLink
                    to={cfg.contactsRange.scopeApplyUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink className="w-4 h-4" /> 去开通权限
                  </UniversalLink>
                </Button>
              )}
              <Button disabled={initing} onClick={() => void handleRetryRange()}>
                {initing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                重试
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 任务列表 */}
      <Card className="rounded-2xl">
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">报表同步任务</CardTitle>
          {isReady && (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => openCreate('user_report')}>
                <Plus className="w-3.5 h-3.5" /> 用户维度
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => openCreate('department_report')}
              >
                <Plus className="w-3.5 h-3.5" /> 部门维度
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          {tasks.length === 0 ? (
            <div className="text-muted-foreground py-3 text-sm">
              {isReady ? '暂无任务，点击右上角新建。' : '完成初始化后可创建同步任务。'}
            </div>
          ) : (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
              data-ai-section-type="card-list"
            >
              {tasks.map((t: SyncTaskDto) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-border bg-background/50 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold flex items-center gap-1.5">
                      {t.taskType === 'user_report' ? (
                        <User className="w-4 h-4" />
                      ) : (
                        <Building2 className="w-4 h-4" />
                      )}
                      {t.name}
                    </span>
                    <Switch
                      checked={t.enabled}
                      onCheckedChange={(v: boolean) => void toggleTask(t, v)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">
                      {t.taskType === 'user_report' ? '用户维度' : '部门维度'}
                    </Badge>
                    <Badge variant="outline">⏰ {t.dailyTime}</Badge>
                    <Badge variant="outline">
                      {t.syncScope.scopeType === 'all'
                        ? '全量'
                        : t.syncScope.scopeType === 'department'
                          ? `按部门${t.syncScope.containsChildDept ? '·含子' : ''}`
                          : `按成员(${t.syncScope.userOpenIds.length})`}
                    </Badge>
                    {t.taskType === 'department_report' && t.withProductVersion && (
                      <Badge variant="outline">含产品版本</Badge>
                    )}
                    {t.targetGeo && <Badge variant="outline">Geo:{t.targetGeo}</Badge>}
                  </div>
                  {t.lastExecStatus === 'running' && taskProgress[t.id] && (
                    <div className="space-y-1">
                      <Progress value={taskProgress[t.id].progress ?? 0} />
                      <div className="text-xs text-muted-foreground">
                        {taskProgress[t.id].stage ?? '同步中…'}
                      </div>
                    </div>
                  )}
                  <div className="text-xs text-muted-foreground">
                    最近执行：{fmtTime(t.lastExecTime)}
                    {t.lastExecStatus && (
                      <span className="ml-1">
                        {t.lastExecStatus === 'success'
                          ? '✅'
                          : t.lastExecStatus === 'failed'
                            ? '❌'
                            : '⏳'}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openManualForTask(t)}
                    >
                      <Zap className="w-3.5 h-3.5" /> 立即同步
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openEdit(t)}
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button size="sm" variant="ghost" className="text-destructive">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>确认删除该任务？</AlertDialogTitle>
                          <AlertDialogDescription>
                            删除后不可恢复。
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>取消</AlertDialogCancel>
                          <AlertDialogAction onClick={() => void removeTask(t)}>
                            删除
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 深色执行记录条 */}
      <div className="rounded-2xl bg-[hsl(30_10%_18%)] text-[hsl(40_20%_88%)] p-5">
        <div className="flex items-center justify-between mb-2">
          <span className="font-bold">最近执行记录</span>
          <button
            className="text-primary text-sm font-medium"
            onClick={() => navigate('/execution-logs')}
          >
            查看全部 →
          </button>
        </div>
        {logs.length === 0 ? (
          <div className="text-[hsl(35_8%_58%)] py-2.5">暂无执行记录</div>
        ) : (
          <div className="space-y-1">
            {logs.map((l: SyncLogDto) => (
              <div
                key={l.id}
                className="flex items-center text-sm py-1.5 border-b border-white/5 last:border-0"
              >
                <span className="w-40 shrink-0">{fmtTime(l.startedAt)}</span>
                <span className="w-16 shrink-0">
                  {TRIGGER_LABEL[l.triggerType] ?? l.triggerType}
                </span>
                <span className="w-24 shrink-0">
                  {SYNC_TYPE_LABEL[l.syncType] ?? l.syncType}
                </span>
                <span className="flex-1 flex items-center gap-1">
                  {l.status === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                  ) : l.status === 'failed' ? (
                    <XCircle className="w-3.5 h-3.5 text-destructive" />
                  ) : (
                    <Clock className="w-3.5 h-3.5 text-warning" />
                  )}
                  {l.status === 'failed'
                    ? (l.errorMsg ?? '失败')
                    : `${l.dataCount ?? 0} 条`}
                </span>
                <span className="w-16 text-right text-[hsl(35_8%_58%)]">
                  {fmtCost(l.costTimeMs)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateTaskDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        taskType={createType}
        onCreated={() => void refresh()}
      />
      <EditTaskDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        task={editingTask}
        onUpdated={() => void refresh()}
      />
      <ManualSyncDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        task={manualTask}
        onDone={() => void refresh()}
      />
      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onAuthorized={() => void handleAuthorized()}
      />
    </div>
  );
};

export default ConsolePage;
