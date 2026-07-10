import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { CalendarIcon } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { manualSync, validateDateRange, getProgress } from '@/api';
import { ScopeSelector } from './ScopeSelector';
import type {
  SyncTaskDto,
  ReportTaskType,
  SyncScopeDto,
  ProgressDto,
} from '@shared/api.interface';

interface ManualSyncDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  task: SyncTaskDto | null;
  onDone: () => void;
}

const GEO_OPTIONS: string[] = ['cn', 'us', 'sg', 'jp'];

const emptyScope: SyncScopeDto = {
  scopeType: 'all',
  departmentIds: [],
  userOpenIds: [],
  containsChildDept: false,
};

/** 10:30 前=前天，之后=昨天（CST 近似，用浏览器本地时间，后端最终校验）。 */
function latestSyncableDay(): string {
  const now: Date = new Date();
  const minutes: number = now.getHours() * 60 + now.getMinutes();
  const offset: number = minutes < 630 ? 2 : 1;
  const base: number = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  return new Date(base - offset * 86_400_000).toISOString().slice(0, 10);
}

export const ManualSyncDialog: React.FC<ManualSyncDialogProps> = ({
  open,
  onOpenChange,
  task,
  onDone,
}) => {
  const isTaskMode: boolean = Boolean(task);
  const [taskType, setTaskType] = useState<ReportTaskType>('user_report');
  const [scope, setScope] = useState<SyncScopeDto>(emptyScope);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [targetGeo, setTargetGeo] = useState<string>('');
  const [withProductVersion, setWithProductVersion] = useState<boolean>(false);
  const [running, setRunning] = useState<boolean>(false);
  const [progress, setProgress] = useState<ProgressDto | null>(null);

  useEffect(() => {
    if (!open) return;
    const day: string = latestSyncableDay();
    setStartDate(day);
    setEndDate(day);
    setProgress(null);
    setRunning(false);
    if (task) {
      setTaskType(task.taskType);
      setScope(task.syncScope);
      setTargetGeo(task.targetGeo ?? '');
      setWithProductVersion(Boolean(task.withProductVersion));
    } else {
      setTaskType('user_report');
      setScope(emptyScope);
      setTargetGeo('');
      setWithProductVersion(false);
    }
  }, [open, task]);

  const pollProgress = async (logId: string): Promise<void> => {
    for (let i = 0; i < 900; i++) {
      const p = await getProgress(logId);
      if (p.progress) setProgress(p.progress);
      if (p.progress?.status === 'success') {
        toast.success('同步完成');
        onDone();
        return;
      }
      if (p.progress?.status === 'failed') {
        toast.error(`同步失败：${p.progress.errorMsg ?? ''}`);
        onDone();
        return;
      }
      await new Promise((r: (v: void) => void) => setTimeout(r, 1200));
    }
  };

  const submit = async (): Promise<void> => {
    const check = await validateDateRange(taskType, startDate, endDate);
    if (!check.ok) {
      toast.error(check.reason ?? '日期区间不合法');
      return;
    }
    setRunning(true);
    try {
      const r = await manualSync({
        taskType,
        scope,
        startDate,
        endDate,
        targetGeo: targetGeo || undefined,
        withProductVersion:
          taskType === 'department_report' ? withProductVersion : undefined,
      });
      if (!r.ok || !r.logId) {
        toast.error('触发失败');
        setRunning(false);
        return;
      }
      await pollProgress(r.logId);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {isTaskMode ? `立即同步：${task?.name}` : '手动同步数据'}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {!isTaskMode && (
            <div className="space-y-1.5">
              <Label>同步维度</Label>
              <Select
                value={taskType}
                onValueChange={(v: string) => {
                  setTaskType(v as ReportTaskType);
                  setScope(emptyScope);
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="user_report">用户维度</SelectItem>
                  <SelectItem value="department_report">部门维度</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {!isTaskMode && (
            <div className="space-y-1.5">
              <Label>同步范围</Label>
              <ScopeSelector
                value={scope}
                onChange={setScope}
                allowUser={taskType === 'user_report'}
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>开始日期</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-start text-left font-normal"
                  >
                    <CalendarIcon className="mr-2 size-4" />
                    {startDate || '选择日期'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={startDate ? new Date(startDate + 'T00:00:00') : undefined}
                    onSelect={(d: Date | undefined) =>
                      setStartDate(d ? d.toISOString().slice(0, 10) : '')
                    }
                    disabled={(d: Date) => d >= new Date(new Date().toDateString())}
                  />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-1.5">
              <Label>结束日期</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-start text-left font-normal"
                  >
                    <CalendarIcon className="mr-2 size-4" />
                    {endDate || '选择日期'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={endDate ? new Date(endDate + 'T00:00:00') : undefined}
                    onSelect={(d: Date | undefined) =>
                      setEndDate(d ? d.toISOString().slice(0, 10) : '')
                    }
                    disabled={(d: Date) => d >= new Date(new Date().toDateString())}
                  />
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>数据 Geo（可选）</Label>
              <Select value={targetGeo} onValueChange={setTargetGeo}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="本地（默认）" />
                </SelectTrigger>
                <SelectContent>
                  {GEO_OPTIONS.map((g: string) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {taskType === 'department_report' && (
              <div className="space-y-1.5">
                <Label>含产品版本</Label>
                <label className="h-9 flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={withProductVersion}
                    onCheckedChange={(c: boolean) =>
                      setWithProductVersion(Boolean(c))
                    }
                  />
                  分产品版本
                </label>
              </div>
            )}
          </div>

          <div className="text-xs text-muted-foreground">
            默认昨天单日，可回填历史；禁止结束日期 ≥ 今天。用户维度 ≤ 31 天，部门维度 ≤ 91 天。
          </div>

          {progress && (
            <div className="space-y-1">
              <Progress value={progress.progress ?? 0} />
              <div className="text-xs text-muted-foreground">
                {progress.stage ?? '同步中…'}
                {progress.dataCount !== undefined && ` · ${progress.dataCount} 条`}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={running}
          >
            关闭
          </Button>
          <Button disabled={running} onClick={() => void submit()}>
            {running ? '同步中…' : '开始同步'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
