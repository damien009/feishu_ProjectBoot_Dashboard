import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { getContactTree, getContactMembers } from '@/api';
import type {
  SyncScopeDto,
  ScopeType,
  ContactTreeNodeDto,
  ContactEmployeeDto,
} from '@shared/api.interface';

interface ScopeSelectorProps {
  value: SyncScopeDto;
  onChange: (v: SyncScopeDto) => void;
  allowUser: boolean;
}

function flattenTree(
  nodes: ContactTreeNodeDto[],
  depth: number,
  collapsed: Set<string>,
  out: Array<{ id: string; label: string; hasChildren: boolean }>,
): void {
  for (const n of nodes) {
    const hasChildren: boolean = n.children.length > 0;
    out.push({
      id: n.openDepartmentId,
      label: `${'\u00A0'.repeat(depth * 2)}${n.name}（${n.memberCount}）`,
      hasChildren,
    });
    if (hasChildren && !collapsed.has(n.openDepartmentId)) {
      flattenTree(n.children, depth + 1, collapsed, out);
    }
  }
}

export const ScopeSelector: React.FC<ScopeSelectorProps> = ({
  value,
  onChange,
  allowUser,
}) => {
  const [tree, setTree] = useState<ContactTreeNodeDto[]>([]);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [members, setMembers] = useState<ContactEmployeeDto[]>([]);
  const [keyword, setKeyword] = useState<string>('');

  useEffect(() => {
    void getContactTree().then((res) => setTree(res.tree));
  }, []);

  const allDeptIdsFromTree = useMemo(() => {
    const ids: string[] = [];
    const collect = (nodes: ContactTreeNodeDto[]): void => {
      for (const n of nodes) {
        ids.push(n.openDepartmentId);
        if (n.children.length) collect(n.children);
      }
    };
    collect(tree);
    return ids;
  }, [tree]);

  const ROOT_ID = '__root__';

  const deptOptions = useMemo(() => {
    const flat: Array<{ id: string; label: string; hasChildren: boolean }> = [];
    if (tree.length > 0) {
      flat.push({ id: ROOT_ID, label: '全部', hasChildren: true });
      if (!collapsed.has(ROOT_ID)) {
        flattenTree(tree, 1, collapsed, flat);
      }
    }
    return flat;
  }, [tree, collapsed]);

  useEffect(() => {
    if (value.scopeType !== 'user') return;
    void getContactMembers({ keyword, page: 1, pageSize: 50 }).then((res) =>
      setMembers(res.items),
    );
  }, [value.scopeType, keyword]);

  const setType = (t: ScopeType): void => {
    onChange({ ...value, scopeType: t });
  };

  const toggleDept = (id: string, checked: boolean): void => {
    const set: Set<string> = new Set(value.departmentIds);
    if (checked) set.add(id);
    else set.delete(id);
    onChange({ ...value, departmentIds: [...set] });
  };

  const toggleUser = (openId: string, checked: boolean): void => {
    const set: Set<string> = new Set(value.userOpenIds);
    if (checked) set.add(openId);
    else set.delete(openId);
    onChange({ ...value, userOpenIds: [...set] });
  };

  const toggleCollapse = (id: string): void => {
    setCollapsed((prev: Set<string>) => {
      const next: Set<string> = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleRoot = (checked: boolean): void => {
    onChange({
      ...value,
      departmentIds: checked ? allDeptIdsFromTree : [],
    });
  };

  const allDeptIds: string[] = useMemo(
    () => deptOptions.map((d) => d.id).filter((id) => id !== ROOT_ID),
    [deptOptions],
  );

  const toggleAllUsers = (checked: boolean): void => {
    const ids: string[] = members.map((m: ContactEmployeeDto) => m.openId);
    onChange({
      ...value,
      userOpenIds: checked ? ids : [],
    });
  };

  return (
    <div className="space-y-3">
      <Select value={value.scopeType} onValueChange={(v: string) => setType(v as ScopeType)}>
        <SelectTrigger>
          <SelectValue placeholder="选择同步范围" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">全量</SelectItem>
          <SelectItem value="department">按部门</SelectItem>
          {allowUser && <SelectItem value="user">按成员</SelectItem>}
        </SelectContent>
      </Select>

      {value.scopeType === 'department' && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={value.containsChildDept}
              onCheckedChange={(c: boolean) =>
                onChange({ ...value, containsChildDept: Boolean(c) })
              }
            />
            含子部门
          </label>
          <div className="w-[460px] max-h-56 overflow-auto rounded-lg border border-border p-2 space-y-1">
            {deptOptions.map((d) => {
              const isRoot: boolean = d.id === ROOT_ID;
              const isRootChecked: boolean = isRoot && allDeptIdsFromTree.length > 0 && value.departmentIds.length === allDeptIdsFromTree.length;
              return (
                <div
                  key={d.id}
                  className={`flex items-center gap-1 text-sm py-0.5 group ${isRoot ? 'font-medium border-b border-border pb-1 mb-1' : ''}`}
                >
                  {d.hasChildren ? (
                    <button
                      type="button"
                      className="shrink-0 w-7 h-7 flex items-center justify-center rounded hover:bg-muted"
                      onClick={() => toggleCollapse(d.id)}
                    >
                      <ChevronRight
                        className={`size-4 transition-transform ${collapsed.has(d.id) ? '' : 'rotate-90'}`}
                      />
                    </button>
                  ) : (
                    <span className="w-7 shrink-0" />
                  )}
                  {isRoot ? (
                    <Checkbox
                      className="shrink-0"
                      checked={isRootChecked}
                      onCheckedChange={(c: boolean) => toggleRoot(Boolean(c))}
                    />
                  ) : (
                    <Checkbox
                      className="shrink-0"
                      checked={value.departmentIds.includes(d.id)}
                      onCheckedChange={(c: boolean) => toggleDept(d.id, Boolean(c))}
                    />
                  )}
                  <span
                    className="truncate cursor-pointer"
                    onClick={() => {
                      if (isRoot) toggleRoot(!isRootChecked);
                      else toggleDept(d.id, !value.departmentIds.includes(d.id));
                    }}
                  >
                    {isRoot ? d.label : d.label.trim()}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="text-xs text-muted-foreground">
            已选 {value.departmentIds.length} 个部门
          </div>
        </div>
      )}

      {value.scopeType === 'user' && allowUser && (
        <div className="space-y-2">
          <Input
            placeholder="搜索成员姓名 / OpenID / 邮箱"
            value={keyword}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setKeyword(e.target.value)
            }
          />
          <div className="max-h-56 overflow-auto rounded-lg border border-border p-2 space-y-1">
            <label className="flex items-center gap-2 text-sm py-0.5 cursor-pointer font-medium border-b border-border pb-1 mb-1">
              <Checkbox
                checked={members.length > 0 && value.userOpenIds.length === members.length}
                onCheckedChange={(c: boolean) => toggleAllUsers(Boolean(c))}
              />
              全选
            </label>
            {members.map((m: ContactEmployeeDto) => (
              <label
                key={m.openId}
                className="flex items-center gap-2 text-sm py-0.5 cursor-pointer"
              >
                <Checkbox
                  checked={value.userOpenIds.includes(m.openId)}
                  onCheckedChange={(c: boolean) => toggleUser(m.openId, Boolean(c))}
                />
                <span>{m.name}</span>
                <span className="text-muted-foreground text-xs">
                  {m.jobTitle ?? ''}
                </span>
              </label>
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            已选 <Badge variant="secondary">{value.userOpenIds.length}</Badge> 人
          </div>
        </div>
      )}
    </div>
  );
};
