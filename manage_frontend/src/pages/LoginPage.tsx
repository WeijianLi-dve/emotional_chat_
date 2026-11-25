import { useEffect, useState } from 'react';
import { Alert, Button, Divider, Form, Input, Typography, message } from 'antd';
import {
  GithubOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api, apiBaseUrl } from '../api/client';

export const LoginPage = () => {
  const { user, loading, login } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [githubEnabled, setGithubEnabled] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('sso_error')) {
      setError('SSO 登录未完成，请确认管理员账号已绑定已验证的 GitHub 邮箱。');
    }
    api.get('/auth/sso/providers')
      .then(({ data }) => {
        setGithubEnabled(
          Boolean(data.providers?.find((item: { id: string }) => item.id === 'github')?.enabled)
        );
      })
      .catch(() => setGithubEnabled(false));
  }, [location.search]);

  if (!loading && user) return <Navigate to="/dashboard" replace />;

  const submit = async (values: {
    username: string;
    password: string;
    mfa_code?: string;
  }) => {
    setSubmitting(true);
    setError('');
    try {
      await login(values.username.trim(), values.password, values.mfa_code);
      message.success('登录成功');
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from?.startsWith('/') ? from : '/dashboard', { replace: true });
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      const detail = requestError.response?.data?.detail;
      if (detail === 'MFA_REQUIRED') {
        setMfaRequired(true);
        setError('该账号已启用 MFA，请输入动态验证码。');
      } else if (detail === 'MFA_INVALID') {
        setError('动态验证码或恢复码不正确。');
      } else {
        setError(detail || '登录失败，请检查账号和密码');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[radial-gradient(circle_at_18%_8%,rgba(20,184,166,.16),transparent_32%),radial-gradient(circle_at_88%_88%,rgba(15,118,110,.12),transparent_30%)] p-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-300/40 lg:grid-cols-[1.05fr_.95fr]">
        <div className="hidden flex-col justify-between bg-[linear-gradient(155deg,#123a32,#0c211f)] p-12 text-white lg:flex">
          <div>
            <div className="mb-7 grid h-12 w-12 place-items-center rounded-2xl bg-white text-xl font-black text-slate-950">心</div>
            <Typography.Title level={1} className="!mb-4 !text-white !tracking-tight">
              心屿运营控制台
            </Typography.Title>
            <Typography.Paragraph className="!max-w-md !text-base !leading-7 !text-slate-300">
              管理用户、危机事件、回复质量、知识库与实验策略。所有高危操作均受角色权限与后端审计约束。
            </Typography.Paragraph>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-5 text-sm leading-7 text-slate-300">
            <SafetyCertificateOutlined className="mr-2 text-emerald-400" />
            管理端不提供注册入口，仅管理员和超级管理员可登录，普通用户账号会被拒绝。
          </div>
        </div>

        <div className="p-8 sm:p-12">
          <Typography.Title level={2} className="!mb-2 !text-slate-900">
            管理员登录
          </Typography.Title>
          <Typography.Paragraph className="!mb-8 !text-slate-500">
            使用已创建的管理账号进入系统
          </Typography.Paragraph>
          {error && <Alert type="error" showIcon message={error} className="mb-5" />}
          <Form layout="vertical" onFinish={submit} requiredMark={false} size="large">
            <Form.Item
              name="username"
              label="账号"
              rules={[{ required: true, message: '请输入管理账号' }]}
            >
              <Input prefix={<UserOutlined />} autoComplete="username" placeholder="admin / superAdmin" />
            </Form.Item>
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
            </Form.Item>
            {mfaRequired && (
              <Form.Item
                name="mfa_code"
                label="动态验证码"
                rules={[{ required: true, message: '请输入动态验证码或恢复码' }]}
              >
                <Input
                  prefix={<SafetyCertificateOutlined />}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6 位验证码或恢复码"
                  maxLength={32}
                />
              </Form.Item>
            )}
            <Button type="primary" htmlType="submit" block loading={submitting}>
              进入管理控制台
            </Button>
          </Form>
          {githubEnabled && (
            <>
              <Divider plain className="!my-6 !text-xs">
                或
              </Divider>
              <Button
                block
                icon={<GithubOutlined />}
                onClick={() => {
                  window.location.assign(
                    `${apiBaseUrl}/auth/sso/github/start?return_to=/dashboard`
                  );
                }}
              >
                使用 GitHub SSO 登录
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
