import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Space,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  GithubOutlined,
  KeyOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { api, apiBaseUrl } from '../api/client';
import { useAuth } from '../auth/AuthContext';

interface MfaStatus {
  enabled: boolean;
  recovery_codes_remaining: number;
  issuer: string;
}

interface MfaSetup {
  secret: string;
  otpauth_uri: string;
  issuer: string;
  digits: number;
  period: number;
}

export const SecurityPage = () => {
  const { user } = useAuth();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [providers, setProviders] = useState<Array<{ id: string; enabled: boolean; name: string }>>([]);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [disableOpen, setDisableOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [enableForm] = Form.useForm();
  const [disableForm] = Form.useForm();

  const load = async () => {
    const [statusResponse, providerResponse] = await Promise.all([
      api.get<MfaStatus>('/auth/mfa/status'),
      api.get('/auth/sso/providers'),
    ]);
    setStatus(statusResponse.data);
    setProviders(providerResponse.data.providers || []);
  };

  useEffect(() => {
    load().catch((err) => {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '加载账户安全状态失败');
    });
  }, []);

  const beginSetup = async () => {
    setLoading(true);
    try {
      const { data } = await api.post<MfaSetup>('/auth/mfa/setup');
      setSetup(data);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '无法开始 MFA 设置');
    } finally {
      setLoading(false);
    }
  };

  const enable = async ({ code }: { code: string }) => {
    setLoading(true);
    try {
      const { data } = await api.post('/auth/mfa/enable', { code });
      setRecoveryCodes(data.recovery_codes || []);
      setSetup(null);
      await load();
      message.success('MFA 已启用');
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '动态验证码不正确');
    } finally {
      setLoading(false);
    }
  };

  const disable = async (values: { password: string; code: string }) => {
    try {
      await api.post('/auth/mfa/disable', values);
      setDisableOpen(false);
      disableForm.resetFields();
      await load();
      message.success('MFA 已关闭');
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '关闭 MFA 失败');
    }
  };

  const github = providers.find((provider) => provider.id === 'github');

  return (
    <div className="space-y-5">
      <div>
        <Typography.Title level={2} className="!mb-1 !text-2xl">账户安全</Typography.Title>
        <Typography.Text type="secondary">
          为管理账号启用多因素认证和安全单点登录
        </Typography.Text>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card
          title={<span><KeyOutlined className="mr-2 text-blue-600" />多因素认证 MFA</span>}
          extra={
            status?.enabled ? (
              <Tag color="green" icon={<CheckCircleOutlined />}>已启用</Tag>
            ) : (
              <Tag>未启用</Tag>
            )
          }
        >
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="当前账号">{user?.username}</Descriptions.Item>
            <Descriptions.Item label="验证方式">TOTP 动态验证码</Descriptions.Item>
            <Descriptions.Item label="恢复码剩余">{status?.recovery_codes_remaining || 0} 个</Descriptions.Item>
          </Descriptions>
          <Alert
            className="!mt-4"
            type="info"
            showIcon
            message="建议所有管理员启用 MFA"
            description="启用后，登录时需要输入身份验证器生成的 6 位动态验证码；恢复码只能使用一次。"
          />
          <Space className="mt-5">
            {!status?.enabled ? (
              <Button type="primary" loading={loading} onClick={beginSetup}>
                开始设置 MFA
              </Button>
            ) : (
              <Button danger onClick={() => setDisableOpen(true)}>
                关闭 MFA
              </Button>
            )}
          </Space>
        </Card>

        <Card title={<span><GithubOutlined className="mr-2" />单点登录 SSO</span>}>
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label="GitHub SSO">
              <Tag color={github?.enabled ? 'green' : 'default'}>
                {github?.enabled ? '已配置' : '未配置'}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="账号关联规则">
              使用 GitHub 已验证邮箱匹配现有管理员邮箱
            </Descriptions.Item>
          </Descriptions>
          <Alert
            className="!mt-4"
            type={github?.enabled ? 'success' : 'warning'}
            showIcon
            message={github?.enabled ? 'GitHub SSO 可用于登录' : '需要先配置 GitHub OAuth'}
            description={
              github?.enabled
                ? '退出后可在登录页选择 GitHub SSO。首次登录会自动绑定 GitHub 身份。'
                : '请配置 GITHUB_CLIENT_ID、GITHUB_CLIENT_SECRET 和 GITHUB_REDIRECT_URI。'
            }
          />
          {github?.enabled && (
            <Button
              className="mt-5"
              icon={<GithubOutlined />}
              onClick={() => {
                window.location.assign(`${apiBaseUrl}/auth/sso/github/start?return_to=/security`);
              }}
            >
              验证 SSO 登录
            </Button>
          )}
        </Card>
      </div>

      <Modal
        open={Boolean(setup)}
        title="设置 MFA"
        footer={null}
        onCancel={() => setSetup(null)}
      >
        <Alert
          type="info"
          showIcon
          message="在身份验证器中添加以下密钥"
          description="支持 Google Authenticator、Microsoft Authenticator、1Password 等 TOTP 应用。"
          className="mb-4"
        />
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="账号">{user?.username}</Descriptions.Item>
          <Descriptions.Item label="密钥">
            <code className="break-all">{setup?.secret}</code>
          </Descriptions.Item>
          <Descriptions.Item label="OTP URI">
            <code className="break-all text-xs">{setup?.otpauth_uri}</code>
          </Descriptions.Item>
        </Descriptions>
        <Form form={enableForm} layout="vertical" className="mt-4" onFinish={enable}>
          <Form.Item
            name="code"
            label="输入应用生成的 6 位验证码"
            rules={[{ required: true, message: '请输入动态验证码' }]}
          >
            <Input
              prefix={<SafetyCertificateOutlined />}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            验证并启用
          </Button>
        </Form>
      </Modal>

      <Modal
        open={Boolean(recoveryCodes.length)}
        title="请保存 MFA 恢复码"
        onCancel={() => setRecoveryCodes([])}
        footer={<Button type="primary" onClick={() => setRecoveryCodes([])}>我已保存</Button>}
      >
        <Alert
          type="warning"
          showIcon
          message="恢复码只会显示一次"
          description="每个恢复码只能使用一次。请保存在安全的位置，不要发送给他人。"
          className="mb-4"
        />
        <div className="grid grid-cols-2 gap-2">
          {recoveryCodes.map((code) => (
            <code key={code} className="rounded-lg bg-slate-100 px-3 py-2 text-center">
              {code}
            </code>
          ))}
        </div>
      </Modal>

      <Modal
        open={disableOpen}
        title="关闭 MFA"
        onCancel={() => setDisableOpen(false)}
        onOk={() => disableForm.submit()}
        okText="确认关闭"
        okButtonProps={{ danger: true }}
      >
        <Alert
          type="warning"
          showIcon
          message="关闭后账号安全性会降低"
          description="需要同时验证密码和当前动态验证码。"
          className="mb-4"
        />
        <Form form={disableForm} layout="vertical" onFinish={disable}>
          <Form.Item name="password" label="当前密码" rules={[{ required: true }]}>
            <Input.Password />
          </Form.Item>
          <Form.Item name="code" label="动态验证码或恢复码" rules={[{ required: true }]}>
            <Input maxLength={32} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
