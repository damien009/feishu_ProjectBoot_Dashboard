import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Loader2, Search, ChevronRight, ChevronDown } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
} from '@/components/ui/pagination';
import { toast } from 'sonner';
import {
  getContactTree,
  getContactMembers,
  syncContacts,
  getContactSyncProgress,
  getProgress,
} from '@/api';
import type {
  ContactTreeNodeDto,
  ContactSummaryDto,
  ContactEmployeeDto,
  ProgressDto,
} from '@shared/api.interface';

function fmtTime(iso?: string): string {
  if (!iso) return '—';
  const d: Date = new Date(iso);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

interface TreeNodeProps {
  node: ContactTreeNodeDto;
  depth: number;
  selectedId: string;
  onSelect: (id: string) => void;
}

const TreeNode: React.FC<TreeNodeProps> = ({
  node,
  depth,
  selectedId,
  onSelect,
}) => {
  const [expanded, setExpanded] = useState<boolean>(depth < 1);
  const hasChildren: boolean = node.children.length > 0;
  return (
    <div>
      <div
        className={[
          'flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm cursor-pointer',
          selectedId === node.openDepartmentId
            ? 'bg-primary/15 text-foreground font-medium'
            : 'hover:bg-accent',
        ].join(' ')}
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
        onClick={() => onSelect(node.openDepartmentId)}
      >
        {hasChildren ? (
          <button
            onClick={(e: React.MouseEvent) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="shrink-0"
          >
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>
        ) : (
          <span className="w-3.5" />
        )}
        <span className="truncate flex-1">{node.name}</span>
        <span className="text-xs text-muted-foreground">{node.memberCount}</span>
      </div>
      {expanded &&
        node.children.map((c: ContactTreeNodeDto) => (
          <TreeNode
            key={c.openDepartmentId}
            node={c}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ))}
    </div>
  );
};


const PAGE_SIZE: number = 20;

const ContactsPage: React.FC = () => {
  const [summary, setSummary] = useState<ContactSummaryDto | null>(null);
  const [tree, setTree] = useState<ContactTreeNodeDto[]>([]);
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [treeCollapsed, setTreeCollapsed] = useState<boolean>(false);
  const [keyword, setKeyword] = useState<string>('');
  const [members, setMembers] = useState<ContactEmployeeDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [progress, setProgress] = useState<ProgressDto | null>(null);
  const [includeChildren, setIncludeChildren] = useState<boolean>(false);

  const loadTree = useCallback(async (): Promise<void> => {
    const res = await getContactTree();
    setSummary(res.summary);
    setTree(res.tree);
  }, []);

  const loadMembers = useCallback(async (): Promise<void> => {
    const res = await getContactMembers({
      departmentId: selectedDept || undefined,
      keyword: keyword || undefined,
      page,
      pageSize: PAGE_SIZE,
      includeChildren,
    });
    setMembers(res.items);
    setTotal(res.total);
  }, [selectedDept, keyword, page, includeChildren]);

  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleSync = async (): Promise<void> => {
    setSyncing(true);
    setProgress({ status: 'running', progress: 2, stage: '开始同步' });
    try {
      const r = await syncContacts();
      const logId: string =
        r.logId || (await getContactSyncProgress()).logId || '';
      if (logId) {
        for (let i = 0; i < 900; i++) {
          const p = await getProgress(logId);
          if (p.progress) setProgress(p.progress);
          if (p.progress?.status === 'success') {
            toast.success('通讯录同步完成');
            break;
          }
          if (p.progress?.status === 'failed') {
            toast.error(`同步失败：${p.progress.errorMsg ?? ''}`);
            break;
          }
          await new Promise((res: (v: void) => void) => setTimeout(res, 1200));
        }
      }
      await loadTree();
      await loadMembers();
    } finally {
      setSyncing(false);
      setProgress(null);
    }
  };

  const totalPages: number = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <Card className="rounded-2xl">
        <CardContent className="p-6 flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="text-lg font-bold">通讯录管理</div>
            <div className="text-sm text-muted-foreground mt-1">
              状态：
              <Badge
                variant={summary?.status === 'success' ? 'secondary' : 'outline'}
                className="mx-1"
              >
                {summary?.status ?? 'missing'}
              </Badge>
              部门 {summary?.departmentCount ?? 0} · 成员{' '}
              {summary?.employeeCount ?? 0} · 最近同步 {fmtTime(summary?.syncedAt)}
            </div>
          </div>
          <Button disabled={syncing} onClick={() => void handleSync()}>
            {syncing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            立即同步
          </Button>
        </CardContent>
      </Card>

      {progress && (
        <Card className="rounded-2xl">
          <CardContent className="p-4 space-y-1">
            <Progress value={progress.progress ?? 0} />
            <div className="text-xs text-muted-foreground">
              {progress.stage ?? progress.step ?? '同步中…'}
              {progress.doneDepartments !== undefined &&
                progress.departmentCount !== undefined &&
                ` · ${progress.doneDepartments}/${progress.departmentCount + 1}`}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-6">
        <Card className="rounded-2xl">
          <CardHeader>
            <CardTitle className="text-base">部门</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[560px] overflow-auto">
            <div
              className={[
                'flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm cursor-pointer mb-1',
                selectedDept === ''
                  ? 'bg-primary/15 font-medium'
                  : 'hover:bg-accent',
              ].join(' ')}
              onClick={() => {
                setSelectedDept('');
                setPage(1);
              }}
            >
              <button
                type="button"
                className="shrink-0"
                onClick={(e: React.MouseEvent) => {
                  e.stopPropagation();
                  setTreeCollapsed(!treeCollapsed);
                }}
              >
                {treeCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              全部成员
            </div>
            {!treeCollapsed && tree.map((n: ContactTreeNodeDto) => (
              <TreeNode
                key={n.openDepartmentId}
                node={n}
                depth={0}
                selectedId={selectedDept}
                onSelect={(id: string) => {
                  setSelectedDept(id);
                  setPage(1);
                }}
              />
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-2xl">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">
              成员（{total}）
            </CardTitle>
            <div className="flex items-center gap-2">
              <Select
                value={includeChildren ? 'true' : 'false'}
                onValueChange={(v: string) => {
                  setIncludeChildren(v === 'true');
                  setPage(1);
                }}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="成员范围" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="false">仅展示部门直属成员</SelectItem>
                  <SelectItem value="true">展示全部成员（含子部门）</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative w-64">
                <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-8"
                  placeholder="搜索姓名 / OpenID / 邮箱 / 职位"
                  value={keyword}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>姓名</TableHead>
                  <TableHead>职位</TableHead>
                  <TableHead>OpenID</TableHead>
                  <TableHead>部门路径</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                      暂无成员
                    </TableCell>
                  </TableRow>
                ) : (
                  members.map((m: ContactEmployeeDto) => (
                    <TableRow key={m.openId}>
                      <TableCell className="font-medium">{m.name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {m.jobTitle ?? '—'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{m.openId}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {m.departmentPaths[0] ?? '根部门'}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
            {totalPages > 1 && (
              <Pagination className="mt-4">
                <PaginationContent>
                  <PaginationItem>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage(page - 1)}
                    >
                      上一页
                    </Button>
                  </PaginationItem>
                  <PaginationItem>
                    <span className="text-sm px-3">
                      {page} / {totalPages}
                    </span>
                  </PaginationItem>
                  <PaginationItem>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage(page + 1)}
                    >
                      下一页
                    </Button>
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ContactsPage;
