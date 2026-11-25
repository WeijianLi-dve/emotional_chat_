import React from 'react';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: any }
> {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Frontend render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <main
          role="alert"
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
            background: 'var(--bg-app)',
            color: 'var(--text-primary)',
          }}
        >
          <section
            style={{
              width: 'min(520px, 100%)',
              padding: 28,
              background: 'var(--bg-panel)',
              border: '1px solid var(--border-default)',
              borderRadius: 18,
            }}
          >
            <h1 style={{ margin: 0, fontSize: 20 }}>页面遇到了问题</h1>
            <p style={{ color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              你的会话数据仍然保存在服务器。可以重新加载页面，若问题持续出现请联系管理员。
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => window.location.reload()}>
                重新加载
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('emotional_chat_current_session');
                  window.location.reload();
                }}
              >
                清除当前页面状态
              </button>
            </div>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
