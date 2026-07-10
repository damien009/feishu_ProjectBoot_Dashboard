import { useCallback, useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Loader2, ExternalLink, CheckCircle2, XCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { registerStart, registerStatus, registerCancel } from '@/api';
import type { RegisterSessionDto } from '@shared/api.interface';
import { UniversalLink } from '@lark-apaas/client-toolkit/components/UniversalLink';

interface AuthDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onAuthorized: () => void;
}

export const AuthDialog: React.FC<AuthDialogProps> = ({
  open,
  onOpenChange,
  onAuthorized,
}) => {
  const [session, setSession] = useState<RegisterSessionDto>({ status: 'idle' });
  const [remain, setRemain] = useState<number>(0);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimers = useCallback((): void => {
    if (pollRef.current) clearTimeout(pollRef.current);
    if (tickRef.current) clearInterval(tickRef.current);
    pollRef.current = null;
    tickRef.current = null;
  }, []);

  const poll = useCallback(async (): Promise<void> => {
    try {
      const s: RegisterSessionDto = await registerStatus();
      setSession(s);
      if (s.status === 'success') {
        stopTimers();
        toast.success('授权成功，正在初始化…');
        onAuthorized();
        return;
      }
      if (s.status === 'failed') {
        stopTimers();
        toast.error(`授权失败：${s.errorMsg ?? ''}`);
        return;
      }
    } catch {
      /* ignore single poll error */
    }
    pollRef.current = setTimeout(() => void poll(), 1500);
  }, [onAuthorized, stopTimers]);

  useEffect(() => {
    if (!open) {
      stopTimers();
      setSession({ status: 'idle' });
      setRemain(0);
      return;
    }
    void (async () => {
      setSession({ status: 'pending' });
      await registerStart();
      void poll();
    })();
    return () => stopTimers();
  }, [open, poll, stopTimers]);

  // 倒计时
  useEffect(() => {
    if (!session.expireAt) return;
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(() => {
      const left: number = Math.max(
        0,
        Math.floor((session.expireAt! - Date.now()) / 1000),
      );
      setRemain(left);
    }, 1000);
    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, [session.expireAt]);

  const handleClose = (): void => {
    if (session.status === 'pending') void registerCancel();
    stopTimers();
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v: boolean) => {
        if (!v) handleClose();
        else onOpenChange(v);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>一键创建飞书应用</DialogTitle>
          <DialogDescription>
            用飞书扫码授权，将自动创建企业自建应用并预填所需权限，全程零手动输入。
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center py-4 gap-4">
          {session.status === 'pending' && !session.url && (
            <div className="flex flex-col items-center gap-3 py-8">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <div className="text-sm text-muted-foreground">
                正在生成授权二维码…
              </div>
            </div>
          )}

          {session.status === 'pending' && session.url && (
            <>
              <div className="rounded-2xl border border-border p-4 bg-white">
                <QRCodeSVG value={session.url} size={200} level="M" />
              </div>
              <div className="text-sm text-muted-foreground text-center">
                请用飞书 App 扫码授权
                {remain > 0 && (
                  <span className="ml-1">
                    （{Math.floor(remain / 60)}:
                    {String(remain % 60).padStart(2, '0')} 后过期）
                  </span>
                )}
              </div>
              <UniversalLink
                to={session.url}
                target="_blank"
                rel="noreferrer"
                className="text-primary text-sm flex items-center gap-1 underline underline-offset-2"
              >
                <ExternalLink className="w-3.5 h-3.5" /> 无法扫码？点此打开授权链接
              </UniversalLink>
            </>
          )}

          {session.status === 'success' && (
            <div className="flex flex-col items-center gap-3 py-8">
              <CheckCircle2 className="w-10 h-10 text-success" />
              <div className="text-sm font-medium">
                授权成功（App {session.appIdMasked}）
              </div>
            </div>
          )}

          {session.status === 'failed' && (
            <div className="flex flex-col items-center gap-3 py-8">
              <XCircle className="w-10 h-10 text-destructive" />
              <div className="text-sm text-destructive text-center">
                {session.errorMsg ?? '授权失败，请重试'}
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setSession({ status: 'pending' });
                  void (async () => {
                    await registerStart();
                    void poll();
                  })();
                }}
              >
                重试
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={handleClose}>
            {session.status === 'success' ? '关闭' : '取消'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
