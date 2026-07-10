import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Clock } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { listLogs, getLogDetail } from '@/api';
import type {
  SyncLogDto,
  TriggerType,
  SyncType,
  SyncStatus,
} from '@shared/api.interface';

function fmtTime(iso?: string): string {
  if (!iso) return '—';
  const d: Date = new Date(iso);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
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

const ALL: string = '__all__';
const PAGE_SIZE: number = 20;

interface Filters {
  startDate: string;
  endDate: string;
  triggerType: string;
  syncType: string;
  status: string;
}

const emptyFilters: Filters = {
  startDate: '',
  endDate: '',
  triggerType: ALL,
  syncType: ALL,
  status: ALL,
};

const LogsPage: React.FC = () => {
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [items, setItems] = useState<SyncLogDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [detail, setDetail] = useState<SyncLogDto | null>(null);
  const [detailOpen, setDetailOpen] = useState<boolean>(false);

  const load = useCallback(async (): Promise<void> => {
    const res = await listLogs({
      startDate: filters.startDate || undefined,
      endDate: filters.endDate || undefined,
      triggerType:
        filters.triggerType === ALL
          ? undefined
          : (filters.triggerType as TriggerType),
      syncType:
        filters.syncType === ALL ? undefined : (filters.syncType as SyncType),
      status:
        filters.status === ALL ? undefined : (filters.status as SyncStatus),
      page,
      pageSize: PAGE_SIZE,
    });
    setItems(res.items);
    setTotal(res.total);
  }, [filters, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateFilter = (patch: Partial<Filters>): void => {
    setFilters((f: Filters) => ({ ...f, ...patch }));
    setPage(1);
  };

  const openDetail = async (id: string): Promise<void> => {
    const d = await getLogDetail(id);
    setDetail(d);
    setDetailOpen(true);
  };

  const totalPages: number = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const statusIcon = (s: SyncStatus): React.ReactNode => {
    if (s === 'success') return <CheckCircle2 className="w-4 h-4 text-success" />;
    if (s === 'failed') return <XCircle className="w-4 h-4 text-destructive" />;
    return <Clock className="w-4 h-4 text-warning" />;
  };

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl">
        <CardHeader>
          <CardTitle className="text-lg">执行记录</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3 mb-4">
            <Input
              className="w-40"
              placeholder="开始日期"
              value={filters.startDate}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                updateFilter({ startDate: e.target.value })
              }
            />
            <Input
              className="w-40"
              placeholder="结束日期"
              value={filters.endDate}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                updateFilter({ endDate: e.target.value })
              }
            />
            <Select
              value={filters.triggerType}
              onValueChange={(v: string) => updateFilter({ triggerType: v })}
            >
              <SelectTrigger className="w-32">
                <SelectValue placeholder="触发方式" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>全部触发</SelectItem>
                <SelectItem value="manual">手动</SelectItem>
                <SelectItem value="scheduled">定时</SelectItem>
                <SelectItem value="init">初始化</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.syncType}
              onValueChange={(v: string) => updateFilter({ syncType: v })}
            >
              <SelectTrigger className="w-32">
                <SelectValue placeholder="同步类型" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>全部类型</SelectItem>
                <SelectItem value="contact">通讯录</SelectItem>
                <SelectItem value="user_report">用户维度</SelectItem>
                <SelectItem value="department_report">部门维度</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.status}
              onValueChange={(v: string) => updateFilter({ status: v })}
            >
              <SelectTrigger className="w-28">
                <SelectValue placeholder="状态" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>全部状态</SelectItem>
                <SelectItem value="running">进行中</SelectItem>
                <SelectItem value="success">成功</SelectItem>
                <SelectItem value="failed">失败</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="ghost" onClick={() => updateFilter(emptyFilters)}>
              重置
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>时间</TableHead>
                <TableHead>触发</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>目标日期</TableHead>
                <TableHead className="text-right">条数</TableHead>
                <TableHead className="text-right">耗时</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                    暂无执行记录
                  </TableCell>
                </TableRow>
              ) : (
                items.map((l: SyncLogDto) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap">
                      {fmtTime(l.startedAt)}
                    </TableCell>
                    <TableCell>
                      {TRIGGER_LABEL[l.triggerType] ?? l.triggerType}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {SYNC_TYPE_LABEL[l.syncType] ?? l.syncType}
                        {l.optionsSnapshot?.withProductVersion && (
                          <Badge variant="outline" className="text-info border-info/40">
                            含产品版本
                          </Badge>
                        )}
                        {l.optionsSnapshot?.targetGeo && (
                          <Badge variant="outline" className="text-info border-info/40">
                            Geo:{l.optionsSnapshot.targetGeo}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {statusIcon(l.status)}
                        {l.status === 'success'
                          ? '成功'
                          : l.status === 'failed'
                            ? '失败'
                            : '进行中'}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {l.targetDate ?? '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      {l.dataCount ?? 0}
                    </TableCell>
                    <TableCell className="text-right">
                      {fmtCost(l.costTimeMs)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void openDetail(l.id)}
                      >
                        详情
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 mt-4">
              <Button
                variant="ghost"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                上一页
              </Button>
              <span className="text-sm">
                {page} / {totalPages}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent className="w-full sm:max-w-lg overflow-auto">
          <SheetHeader>
            <SheetTitle>执行详情</SheetTitle>
          </SheetHeader>
          {detail && (
            <div className="px-4 pb-6 space-y-4">
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="text-muted-foreground">类型</div>
                <div>{SYNC_TYPE_LABEL[detail.syncType] ?? detail.syncType}</div>
                <div className="text-muted-foreground">触发</div>
                <div>{TRIGGER_LABEL[detail.triggerType] ?? detail.triggerType}</div>
                <div className="text-muted-foreground">状态</div>
                <div>{detail.status}</div>
                <div className="text-muted-foreground">目标日期</div>
                <div>{detail.targetDate ?? '—'}</div>
                <div className="text-muted-foreground">开始</div>
                <div>{fmtTime(detail.startedAt)}</div>
                <div className="text-muted-foreground">结束</div>
                <div>{fmtTime(detail.finishedAt)}</div>
                <div className="text-muted-foreground">耗时</div>
                <div>{fmtCost(detail.costTimeMs)}</div>
                <div className="text-muted-foreground">新增/更新</div>
                <div>
                  {detail.insertedCount ?? 0} / {detail.updatedCount ?? 0}
                </div>
              </div>
              {detail.errorMsg && (
                <div className="rounded-lg bg-destructive/10 text-destructive text-sm p-3">
                  {detail.errorMsg}
                </div>
              )}
              <div>
                <div className="text-sm font-medium mb-2">执行日志</div>
                <div className="rounded-lg bg-[hsl(30_10%_18%)] text-[hsl(40_20%_88%)] p-3 text-xs font-mono space-y-1 max-h-80 overflow-auto">
                  {(detail.detail ?? []).length === 0 ? (
                    <div className="text-[hsl(35_8%_58%)]">无日志</div>
                  ) : (
                    (detail.detail ?? []).map((e, i: number) => (
                      <div key={i}>
                        <span className="text-[hsl(35_8%_58%)]">
                          {fmtTime(e.time)}
                        </span>{' '}
                        <span
                          className={
                            e.level === 'error'
                              ? 'text-destructive'
                              : e.level === 'warn'
                                ? 'text-warning'
                                : ''
                          }
                        >
                          {e.message}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default LogsPage;
