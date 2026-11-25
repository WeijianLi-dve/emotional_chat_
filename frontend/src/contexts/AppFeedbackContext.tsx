import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import styled from 'styled-components';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';

const AppFeedbackContext = createContext<any>(null);

const DEFAULT_DURATION = {
  success: 3200,
  info: 3600,
  warning: 4600,
  error: 5200,
};

const TYPE_META = {
  success: { icon: CheckCircle2, label: '成功', color: '#16a34a', soft: '#ecfdf3' },
  info: { icon: Info, label: '提示', color: '#2563eb', soft: '#eff6ff' },
  warning: { icon: AlertTriangle, label: '注意', color: '#d97706', soft: '#fffbeb' },
  error: { icon: AlertCircle, label: '错误', color: '#dc2626', soft: '#fef2f2' },
};

const ToastViewport = styled.div`
  position: fixed;
  top: 22px;
  left: 50%;
  z-index: 4000;
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(460px, calc(100vw - 32px));
  transform: translateX(-50%);
  pointer-events: none;
`;

const ToastCard = styled(motion.div)`
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 28px;
  align-items: start;
  gap: 10px;
  padding: 13px 12px 13px 14px;
  border: 1px solid var(--border-default);
  border-left: 3px solid ${({ $color }) => $color};
  border-radius: 12px;
  background: var(--bg-panel);
  color: var(--text-primary);
  box-shadow: var(--shadow-float);
  pointer-events: auto;
`;

const ToastIcon = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  color: ${({ $color }) => $color};
  background: ${({ $soft }) => $soft};

  body[data-theme='dark'] & {
    background: color-mix(in srgb, ${({ $color }) => $color} 18%, transparent);
  }
`;

const ToastBody = styled.div`
  min-width: 0;
  padding-top: 1px;
`;

const ToastTitle = styled.div`
  margin-bottom: 2px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.35;
`;

const ToastContent = styled.div`
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
`;

const ToastClose = styled.button`
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;

  &:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
`;

const ConfirmOverlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 4100;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.52);
  backdrop-filter: blur(4px);
`;

const ConfirmCard = styled(motion.div)`
  width: min(440px, 100%);
  overflow: hidden;
  border: 1px solid var(--border-default);
  border-radius: 16px;
  background: var(--bg-panel);
  color: var(--text-primary);
  box-shadow: 0 24px 70px rgba(15, 23, 42, 0.28);
`;

const ConfirmBody = styled.div`
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 14px;
  padding: 24px 24px 20px;
`;

const ConfirmIcon = styled.div`
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  color: ${({ $danger }) => ($danger ? 'var(--danger)' : 'var(--accent-primary)')};
  background: ${({ $danger }) =>
    $danger ? 'rgba(220, 38, 38, 0.09)' : 'var(--accent-soft)'};
`;

const ConfirmTitle = styled.h2`
  margin: 0 0 6px;
  color: var(--text-primary);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
`;

const ConfirmDescription = styled.p`
  margin: 0;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
`;

const ConfirmFooter = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 13px 24px;
  border-top: 1px solid var(--border-default);
  background: var(--bg-subtle);
`;

const ConfirmButton = styled.button`
  min-width: 88px;
  height: 38px;
  padding: 0 16px;
  border: 1px solid var(--border-default);
  border-radius: 9px;
  background: var(--bg-panel);
  color: var(--text-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;

  &:hover {
    color: var(--text-primary);
    border-color: var(--text-tertiary);
  }

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: 2px;
  }

  ${({ $primary, $danger }) =>
    $primary &&
    `
      border-color: ${$danger ? 'var(--danger)' : 'var(--accent-primary)'};
      background: ${$danger ? 'var(--danger)' : 'var(--accent-primary)'};
      color: #fff;

      &:hover {
        color: #fff;
        filter: brightness(0.94);
      }
    `}
`;

export const useAppFeedback = () => {
  const context = useContext(AppFeedbackContext);
  if (!context) {
    throw new Error('useAppFeedback must be used within an AppFeedbackProvider');
  }
  return context;
};

export const AppFeedbackProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<any[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<any>(null);
  const toastIdRef = useRef(0);
  const timersRef = useRef(new Map<number, number>());
  const confirmResolveRef = useRef<((value: boolean) => void) | null>(null);

  const dismissToast = useCallback((toastId) => {
    const timer = timersRef.current.get(toastId);
    if (timer) {
      window.clearTimeout(timer);
      timersRef.current.delete(toastId);
    }
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }, []);

  const pushToast = useCallback(
    (type: keyof typeof DEFAULT_DURATION, content: any, options: any = {}) => {
      const toastId = toastIdRef.current + 1;
      toastIdRef.current = toastId;
      const duration = options.duration ?? DEFAULT_DURATION[type];
      const toast = {
        id: toastId,
        type,
        content,
        title: options.title || TYPE_META[type].label,
      };

      setToasts((current) => [...current.slice(-3), toast]);
      if (duration > 0) {
        const timer = window.setTimeout(() => dismissToast(toastId), duration);
        timersRef.current.set(toastId, timer);
      }
      return toastId;
    },
    [dismissToast]
  );

  const message = useMemo(
    () => ({
      success: (content, options) => pushToast('success', content, options),
      info: (content, options) => pushToast('info', content, options),
      warning: (content, options) => pushToast('warning', content, options),
      error: (content, options) => pushToast('error', content, options),
      dismiss: dismissToast,
    }),
    [dismissToast, pushToast]
  );

  const settleConfirm = useCallback((result) => {
    setConfirmDialog(null);
    const resolve = confirmResolveRef.current;
    confirmResolveRef.current = null;
    resolve?.(result);
  }, []);

  const confirm = useCallback(
    (options: any = {}) => {
      const normalized = typeof options === 'string' ? { content: options } : options;
      if (confirmResolveRef.current) {
        confirmResolveRef.current(false);
        confirmResolveRef.current = null;
      }

      setConfirmDialog({
        title: normalized.title || '确认操作',
        content: normalized.content || '',
        okText: normalized.okText || '确定',
        cancelText: normalized.cancelText || '取消',
        danger: Boolean(normalized.danger),
      });

      return new Promise((resolve) => {
        confirmResolveRef.current = resolve;
      });
    },
    []
  );

  useEffect(() => {
    if (!confirmDialog) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') settleConfirm(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmDialog, settleConfirm]);

  useEffect(
    () => () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current.clear();
      confirmResolveRef.current?.(false);
      confirmResolveRef.current = null;
    },
    []
  );

  const value = useMemo(() => ({ message, confirm }), [confirm, message]);

  return (
    <AppFeedbackContext.Provider value={value}>
      {children}

      <ToastViewport aria-live="polite" aria-label="系统提示">
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const meta = TYPE_META[toast.type];
            const Icon = meta.icon;
            return (
              <ToastCard
                key={toast.id}
                $color={meta.color}
                role={toast.type === 'error' ? 'alert' : 'status'}
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.18 }}
              >
                <ToastIcon $color={meta.color} $soft={meta.soft}>
                  <Icon size={18} />
                </ToastIcon>
                <ToastBody>
                  <ToastTitle>{toast.title}</ToastTitle>
                  <ToastContent>{toast.content}</ToastContent>
                </ToastBody>
                <ToastClose
                  type="button"
                  aria-label="关闭提示"
                  onClick={() => dismissToast(toast.id)}
                >
                  <X size={16} />
                </ToastClose>
              </ToastCard>
            );
          })}
        </AnimatePresence>
      </ToastViewport>

      <AnimatePresence>
        {confirmDialog && (
          <ConfirmOverlay
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={() => settleConfirm(false)}
          >
            <ConfirmCard
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="app-confirm-title"
              aria-describedby="app-confirm-description"
              initial={{ opacity: 0, y: 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <ConfirmBody>
                <ConfirmIcon $danger={confirmDialog.danger}>
                  {confirmDialog.danger ? <ShieldAlert size={21} /> : <AlertTriangle size={21} />}
                </ConfirmIcon>
                <div>
                  <ConfirmTitle id="app-confirm-title">{confirmDialog.title}</ConfirmTitle>
                  <ConfirmDescription id="app-confirm-description">
                    {confirmDialog.content}
                  </ConfirmDescription>
                </div>
              </ConfirmBody>
              <ConfirmFooter>
                <ConfirmButton type="button" autoFocus onClick={() => settleConfirm(false)}>
                  {confirmDialog.cancelText}
                </ConfirmButton>
                <ConfirmButton
                  type="button"
                  $primary
                  $danger={confirmDialog.danger}
                  onClick={() => settleConfirm(true)}
                >
                  {confirmDialog.okText}
                </ConfirmButton>
              </ConfirmFooter>
            </ConfirmCard>
          </ConfirmOverlay>
        )}
      </AnimatePresence>
    </AppFeedbackContext.Provider>
  );
};
