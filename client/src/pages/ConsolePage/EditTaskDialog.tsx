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
import { updateTask } from '@/api';
import { ScopeSelector } from './ScopeSelector';
import type {
  SyncTaskDto,
  SyncScopeDto,
} from '@shared/api.interface';

interface EditTaskDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  task: SyncTaskDto | null;
  onUpdated: () => void;
}

const GEO_OPTIONS: string[] = ['cn', 'us', 'sg', 'jp'];

export const EditTaskDialog: React.FC<EditTaskDialogProps> = ({
  open,
  onOpenChange,
  task,
  onUpdated,
}) => {
  const [name, setName] = useState<string>('');
  const [dailyTime, setDailyTime] = useState<string>('10:40');
  const [enabled, setEnabled] = useState<boolean>(true);
  const [scope, setScope] = useState<SyncScopeDto>({
    scopeType: 'all',
    departmentIds: [],
    userOpenIds: [],
    containsChildDept: false,
  });
  const [targetGeo, setTargetGeo] = useState<string>('');
  const [withProductVersion, setWithProductVersion] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (open && task) {
      setName(task.name);
      setDailyTime(task.dailyTime);
      setEnabled(task.enabled);
      setScope(task.syncScope);
      setTargetGeo(task.targetGeo ?? '');
      setWithProductVersion(task.withProductVersion ?? false);
    }
  }, [open, task]);

  const submit = async (): Promise<void> => {
    if (!task) return;
    if (!name.trim()) {
      toast.error('请输入任务名称');
      return;
    }
    setSubmitting(true);
    try {
      await updateTask(task.id, {
        name: name.trim(),
        enabled,
        dailyTime,
        syncScope: scope,
        targetGeo: targetGeo || undefined,
        withProductVersion:
          task.taskType === 'department_report' ? withProductVersion : undefined,
      });
      toast.success('任务已更新');
      onOpenChange(false);
      onUpdated();
    } catch {
      toast.error('更新失败');
    } finally {
      setSubmitting(false);
    }
  };

  const taskTypeLabel = task?.taskType === 'user_report' ? '用户维度' : '部门维度';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>编辑任务 - {taskTypeLabel}</DialogTitle>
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
              allowUser={task?.taskType === 'user_report'}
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
            {task?.taskType === 'department_report' && (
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
            保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
