import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { createTask } from '@/api';
import { ScopeSelector } from './ScopeSelector';
import type {
  ReportTaskType,
  SyncScopeDto,
} from '@shared/api.interface';

interface CreateTaskDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  taskType: ReportTaskType;
  onCreated: () => void;
}

const GEO_OPTIONS: string[] = ['cn', 'us', 'sg', 'jp'];

const emptyScope: SyncScopeDto = {
  scopeType: 'all',
  departmentIds: [],
  userOpenIds: [],
  containsChildDept: false,
};

export const CreateTaskDialog: React.FC<CreateTaskDialogProps> = ({
  open,
  onOpenChange,
  taskType,
  onCreated,
}) => {
  const [name, setName] = useState<string>('');
  const [dailyTime, setDailyTime] = useState<string>('10:40');
  const [enabled, setEnabled] = useState<boolean>(true);
  const [scope, setScope] = useState<SyncScopeDto>(emptyScope);
  const [targetGeo, setTargetGeo] = useState<string>('');
  const [withProductVersion, setWithProductVersion] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      setName(taskType === 'user_report' ? '用户维度日报' : '部门维度日报');
      setDailyTime(taskType === 'user_report' ? '10:40' : '10:50');
      setEnabled(true);
      setScope(emptyScope);
      setTargetGeo('');
      setWithProductVersion(false);
    }
  }, [open, taskType]);

  const submit = async (): Promise<void> => {
    if (!name.trim()) {
      toast.error('请输入任务名称');
      return;
    }
    setSubmitting(true);
    try {
      await createTask({
        name: name.trim(),
        taskType,
        enabled,
        dailyTime,
        syncScope: scope,
        targetGeo: targetGeo || undefined,
        withProductVersion:
          taskType === 'department_report' ? withProductVersion : undefined,
      });
      toast.success('任务已创建');
      onOpenChange(false);
      onCreated();
    } catch {
      toast.error('创建失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {taskType === 'user_report' ? '新建用户维度任务' : '新建部门维度任务'}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>任务名称</Label>
            <Input
              className="w-[300px]"
              value={name}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                setName(e.target.value)
              }
              placeholder="如：用户维度日报"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>每日执行时间</Label>
              <Input
                className="w-[400px]"
                value={dailyTime}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                  setDailyTime(e.target.value)
                }
                placeholder="HH:mm"
              />
            </div>
            <div className="space-y-1.5">
              <Label>启用</Label>
              <div className="h-9 flex items-center">
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>同步范围</Label>
            <ScopeSelector
              value={scope}
              onChange={setScope}
              allowUser={taskType === 'user_report'}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>数据 Geo（可选）</Label>
              <Select value={targetGeo} onValueChange={setTargetGeo}>
                <SelectTrigger>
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
            自动任务固定每日同步前一天（T+1），如需自定义日期请用「手动同步数据」。
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button disabled={submitting} onClick={() => void submit()}>
            创建
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
