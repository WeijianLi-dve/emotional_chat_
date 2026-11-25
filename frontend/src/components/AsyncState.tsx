import type { ReactNode } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

type AsyncStateProps = {
  kind: 'loading' | 'empty' | 'error';
  title: string;
  detail?: ReactNode;
  onRetry?: () => void;
  compact?: boolean;
};

const AsyncState = ({
  kind,
  title,
  detail,
  onRetry,
  compact = false,
}: AsyncStateProps) => {
  if (kind === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: compact ? '12px 0' : 20,
          color: 'var(--text-tertiary)',
          fontSize: 12,
        }}
      >
        <Loader2 size={14} className="spinner" />
        <span>{title}</span>
      </div>
    );
  }

  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      style={{
        display: 'grid',
        gap: 7,
        padding: compact ? '12px 0' : '18px 16px',
        color: 'var(--text-tertiary)',
        fontSize: 12,
        lineHeight: 1.55,
      }}
    >
      <strong
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          color:
            kind === 'error'
              ? 'var(--danger)'
              : 'var(--text-secondary)',
          fontSize: 12,
        }}
      >
        {kind === 'error' && <AlertCircle size={14} />}
        {title}
      </strong>
      {detail && <span>{detail}</span>}
      {kind === 'error' && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          style={{
            justifySelf: 'start',
            marginTop: 2,
            padding: '5px 9px',
            color: 'var(--accent-primary)',
            background: 'var(--accent-soft)',
            border: 0,
            borderRadius: 7,
            cursor: 'pointer',
            font: 'inherit',
            fontSize: 11,
            fontWeight: 650,
          }}
        >
          重新加载
        </button>
      )}
    </div>
  );
};

export default AsyncState;
