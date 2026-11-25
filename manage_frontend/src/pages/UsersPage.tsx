import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  KeyOutlined,
  SearchOutlined,
  StopOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api, type AdminUser } from '../api/client';
import { Can, useAuth } from '../auth/AuthContext';
import { roleLabel } from '../rbac';
import { useCursorList } from '../hooks/useCursorList';
import { CursorPagination } from '../components/CursorPagination';

export const UsersPage = () => {
  const { user: currentUser, can } = useAuth();
  const [keyword, setKeyword] = useState('');
  const [role, setRole] = useState<string | undefined>();
  const [active, setActive] = useState<boolean | undefined>();
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [resetCredential, setResetCredential] = useState<{
    user_id: string;
    username: string;
    temporary_password: string;
    reset_at?: string | null;
    reset_by?: string;
  } | null>(null);
  const [form] = Form.useForm();
  const fetcher = useCallback(async (cursor?: string) => {
    const { data } = await api.get('/admin/users', {
      params: {
        keyword,
        role,
        is_active: active,
        cursor,
        page_size: 20,
      },
    });
    return {
      items: (data.users || []) as AdminUser[],
      total: Number(data.total || 0),
      next_cursor: data.next_cursor || null,
      has_more: Boolean(data.has_more),
      page_size: Number(data.page_size || 20),
    };
  }, [active, keyword, role]);
  const pager = useCursorList<AdminUser>(
    fetcher,
    `${keyword}|${role ?? ''}|${active ?? ''}`,
  );

  const actionsAllowed = (target: AdminUser) => {
    if (target.user_id === currentUser?.user_id) return false;
    if (currentUser?.role === 'admin' && target.role !== 'user') return false;
    return true;
  };

  const updateUser = async (target: AdminUser, values: Record<string, unknown>) => {
    try {
      await api.patch(`/auth/admin/users/${target.user_id}`, values);
      message.success('用户信息已更新');
      setEditing(null);
      await pager.refresh();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '更新失败');
    }
  };

  const deactivate = async (target: AdminUser) => {
    try {
      await api.delete(`/admin/users/${target.user_id}`);
      message.success('账号已停用');
      await pager.refresh();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '操作失败');
    }
  };

  const resetPassword = (target: AdminUser) => {
    Modal.confirm({
      title: `重置 ${target.username} 的密码？`,
      content: '只替换登录密码，不注销账号，已有会话历史、用户配置和当前登录状态都会保留。新密码会加密保存，只有超级管理员可以再次查看。',
      okText: '生成新密码',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          const { data } = await api.post(
            `/admin/users/${encodeURIComponent(target.user_id)}/reset-password`,
          );
          setResetCredential({
            user_id: data.user_id,
            username: data.username,
            temporary_password: data.temporary_password,
            reset_at: data.reset_at,
            reset_by: data.reset_by,
          });
          await pager.refresh();
        } catch (err) {
          const requestError = err as {
            response?: { data?: { detail?: string } };
          };
          message.error(requestError.response?.data?.detail || '重置密码失败');
          throw err;
        }
      },
    });
  };

  const viewResetPassword = async (target: AdminUser) => {
    try {
      const { data } = await api.get(
        `/admin/users/${encodeURIComponent(target.user_id)}/reset-password`,
      );
      if (!data.pending) {
        message.info('用户已修改过重置密码，旧凭据已清除。');
        await pager.refresh();
        return;
      }
      setResetCredential({
        user_id: data.user_id,
        username: data.username,
        temporary_password: data.temporary_password,
        reset_at: data.reset_at,
        reset_by: data.reset_by,
      });
    } catch (err) {
      const requestError = err as {
        response?: { data?: { detail?: string } };
      };
      message.error(requestError.response?.data?.detail || '读取重置密码失败');
    }
  };

  const copyResetPassword = async () => {
    if (!resetCredential?.temporary_password) return;
    try {
      await navigator.clipboard.writeText(resetCredential.temporary_password);
      message.success('重置密码已复制');
    } catch {
      message.warning('浏览器不允许自动复制，请手动选择密码');
    }
  };

  const columns = useMemo(() => [
    {
      title: '账号',
      dataIndex: 'username',
      render: (_: string, row: AdminUser) => (
        <div>
          <div className="font-semibold text-slate-800">{row.username}</div>
          <div className="text-xs text-slate-400">{row.user_id}</div>
        </div>
      ),
    },
    {
      title: '角色',
      dataIndex: 'role',
      width: 110,
      render: (value: AdminUser['role']) => (
        <Tag color={value === 'super_admin' ? 'red' : value === 'admin' ? 'blue' : 'default'}>
          {value === 'user' ? '普通用户' : roleLabel[value]}
        </Tag>
      ),
    },
    {
      title: '状态',
      dataIndex: 'is_active',
      width: 90,
      render: (value: boolean) => <Tag color={value ? 'green' : 'red'}>{value ? '正常' : '已停用'}</Tag>,
    },
    { title: '会话', dataIndex: 'session_count', width: 80 },
    { title: '消息', dataIndex: 'message_count', width: 80 },
    {
      title: '最近活跃',
      dataIndex: 'last_active_at',
      width: 150,
      render: (value: string) => value ? dayjs(value).format('MM-DD HH:mm') : '-',
    },
    {
      title: '联系方式',
      render: (_: unknown, row: AdminUser) => (
        <div className="text-xs leading-5">
          <div>{row.email || '未绑定邮箱'} {row.email_verified && <Tag color="green">已验证</Tag>}</div>
          <div>{row.phone || '未绑定手机'} {row.phone_verified && <Tag color="green">已验证</Tag>}</div>
        </div>
      ),
    },
    {
      title: '操作',
      fixed: 'right' as const,
      width: 320,
      render: (_: unknown, row: AdminUser) => (
        <Space>
          <Can permission="users:disable">
            <Button
              size="small"
              icon={<EditOutlined />}
              disabled={!actionsAllowed(row)}
              onClick={() => {
                setEditing(row);
                form.setFieldsValue({ is_active: row.is_active, role: row.role, disabled_reason: row.disabled_reason });
              }}
            >
              编辑
            </Button>
          </Can>
          <Can permission="users:delete">
            <Popconfirm
              title="停用该账号？"
              description="账号无法继续登录，但历史数据会保留。"
              okButtonProps={{ danger: true }}
              onConfirm={() => deactivate(row)}
              disabled={!actionsAllowed(row)}
            >
              <Tooltip title={!actionsAllowed(row) ? '当前角色不能操作该账号' : '停用账号'}>
                <Button danger size="small" icon={<StopOutlined />} disabled={!actionsAllowed(row)} />
              </Tooltip>
            </Popconfirm>
          </Can>
          {currentUser?.role === 'super_admin'
            && row.role !== 'super_admin'
            && row.user_id !== currentUser.user_id && (
              <>
                <Button
                  size="small"
                  icon={<KeyOutlined />}
                  onClick={() => resetPassword(row)}
                >
                  重置密码
                </Button>
                {row.has_temporary_password && (
                  <Button
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() => viewResetPassword(row)}
                  >
                    查看密码
                  </Button>
                )}
              </>
            )}
        </Space>
      ),
    },
  ], [
    currentUser?.role,
    currentUser?.user_id,
    form,
    pager.refresh,
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">用户管理</Typography.Title>
          <Typography.Text type="secondary">查看账号、状态、活跃度与角色边界</Typography.Text>
        </div>
        <Space wrap>
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="搜索用户名、邮箱或手机"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="!w-64"
          />
          <Select
            allowClear
            placeholder="角色"
            value={role}
            onChange={setRole}
            className="!w-36"
            options={[
              { value: 'user', label: '普通用户' },
              { value: 'admin', label: '管理员' },
              { value: 'super_admin', label: '超级管理员' },
            ]}
          />
          <Select
            allowClear
            placeholder="状态"
            value={active}
            onChange={setActive}
            className="!w-28"
            options={[
              { value: true, label: '正常' },
              { value: false, label: '已停用' },
            ]}
          />
          <Button onClick={pager.refresh}>刷新</Button>
        </Space>
      </div>
      {pager.error && <Alert type="error" showIcon message={pager.error} />}
      <Card className="!border-slate-200">
        <Table<AdminUser>
          className="admin-table"
          rowKey="user_id"
          loading={pager.loading}
          dataSource={pager.items}
          columns={columns}
          scroll={{ x: 1200 }}
          pagination={false}
          footer={() => (
            <CursorPagination
              pageIndex={pager.pageIndex}
              pageSize={pager.pageSize}
              total={pager.total}
              canPrevious={pager.canPrevious}
              canNext={pager.canNext}
              loading={pager.loading}
              onPrevious={pager.previousPage}
              onNext={pager.nextPage}
            />
          )}
        />
      </Card>
      <Modal
        open={Boolean(editing)}
        title={`编辑用户 · ${editing?.username || ''}`}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        okText="保存"
      >
        <Form form={form} layout="vertical" onFinish={(values) => editing && updateUser(editing, values)}>
          <Form.Item name="is_active" label="账号状态">
            <Select options={[{ value: true, label: '正常' }, { value: false, label: '停用' }]} />
          </Form.Item>
          <Can permission="users:change_role">
            <Form.Item name="role" label="角色">
              <Select
                options={[
                  { value: 'user', label: '普通用户' },
                  { value: 'admin', label: '管理员' },
                  { value: 'super_admin', label: '超级管理员' },
                ]}
              />
            </Form.Item>
          </Can>
          <Form.Item name="disabled_reason" label="停用/备注原因">
            <Input.TextArea rows={3} maxLength={255} />
          </Form.Item>
          {currentUser?.role === 'admin' && (
            <Alert type="info" showIcon message="普通管理员只能管理普通用户，不能修改角色。" />
          )}
        </Form>
      </Modal>
      <Modal
        open={Boolean(resetCredential)}
        title={`管理员重置密码 · ${resetCredential?.username || ''}`}
        onCancel={() => setResetCredential(null)}
        footer={(
          <Space>
            <Button onClick={() => setResetCredential(null)}>关闭</Button>
            <Button
              type="primary"
              icon={<CopyOutlined />}
              onClick={copyResetPassword}
            >
              复制密码
            </Button>
          </Space>
        )}
      >
        <Alert
          type="warning"
          showIcon
          message="请通过安全渠道把临时密码交给用户"
          description="该密码仅用于登录。用户通过找回密码流程修改密码后，这条记录会自动清除。"
          className="mb-4"
        />
        <Typography.Text strong>临时密码</Typography.Text>
        <Input
          readOnly
          value={resetCredential?.temporary_password || ''}
          className="mt-2 font-mono"
          onFocus={(event) => event.currentTarget.select()}
        />
        <div className="mt-3 text-xs text-slate-500">
          重置时间：{resetCredential?.reset_at
            ? dayjs(resetCredential.reset_at).format('YYYY-MM-DD HH:mm:ss')
            : '-'}
          <br />
          操作人：{resetCredential?.reset_by || '-'}
        </div>
      </Modal>
    </div>
  );
};
