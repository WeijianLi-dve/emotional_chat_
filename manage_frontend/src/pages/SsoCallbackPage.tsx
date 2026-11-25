import { useEffect, useState } from 'react';
import { Alert, Spin } from 'antd';
import { authApi } from '../api/client';

export const SsoCallbackPage = () => {
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const returnTo = params.get('return_to') || '/dashboard';
    if (!code) {
      setError('缺少 SSO 登录码');
      return;
    }
    authApi
      .completeSso(code)
      .then(() => {
        const safeReturn = returnTo.startsWith('/') ? returnTo : '/dashboard';
        window.location.replace(safeReturn);
      })
      .catch((err) => {
        setError(err.response?.data?.detail || 'SSO 登录失败');
      });
  }, []);

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 p-6">
      {error ? (
        <Alert
          type="error"
          showIcon
          message="SSO 登录失败"
          description={error}
          action={<a href="/login">返回登录</a>}
        />
      ) : (
        <div className="flex flex-col items-center gap-4">
          <Spin size="large" />
          <span className="text-sm text-slate-500">正在完成安全登录…</span>
        </div>
      )}
    </div>
  );
};
