import { useCallback, useEffect, useState } from 'react';
import { Alert, Card, Select, Space, Table, Tabs, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { CursorPagination } from '../components/CursorPagination';
import { useCursorList } from '../hooks/useCursorList';

export const AuditPage = () => {
  const [toolAudits, setToolAudits] = useState<any[]>([]);
  const [skillAudits, setSkillAudits] = useState<any[]>([]);
  const [crises, setCrises] = useState<any[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<string | undefined>();
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [toolsResponse, skillsResponse, crisisResponse] = await Promise.all([
        api.get('/admin/audits/tools', { params: { limit: 500 } }),
        api.get('/admin/audits/skills', { params: { limit: 500 } }),
        api.get('/safety/crisis/queue', { params: { status: 'all', limit: 500 } }),
      ]);
      setToolAudits(toolsResponse.data.audits || []);
      setSkillAudits(skillsResponse.data.audits || []);
      setCrises(crisisResponse.data.events || []);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载审计数据失败');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const notificationFetcher = useCallback(async (cursor?: string) => {
    const { data } = await api.get('/admin/notifications', {
      params: { status: notificationStatus, cursor, page_size: 20 },
    });
    return {
      items: data.deliveries || [],
      total: Number(data.total || 0),
      next_cursor: data.next_cursor || null,
      has_more: Boolean(data.has_more),
      page_size: Number(data.page_size || 20),
    };
  }, [notificationStatus]);
  const notificationsPage = useCursorList<any>(
    notificationFetcher,
    notificationStatus || 'all',
  );

  return (
    <div className="space-y-5">
      <div>
        <Typography.Title level={2} className="!mb-1 !text-2xl">安全审计</Typography.Title>
        <Typography.Text type="secondary">超级管理员可查看工具、技能和安全事件审计</Typography.Text>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      <Card>
        <Tabs
          items={[
            {
              key: 'tools',
              label: `工具调用 (${toolAudits.length})`,
              children: (
                <Table
                  rowKey="invocation_id"
                  dataSource={toolAudits}
                  pagination={{ pageSize: 10, showSizeChanger: true }}
                  columns={[
                    { title: '工具', dataIndex: 'tool_name' },
                    { title: '用户', dataIndex: 'user_id', ellipsis: true },
                    { title: '状态', dataIndex: 'status', render: (value) => <Tag color={value === 'success' ? 'green' : 'red'}>{value}</Tag> },
                    { title: '延迟', dataIndex: 'latency_ms', render: (value) => `${value} ms` },
                    { title: '时间', dataIndex: 'created_at', render: (value) => dayjs(value).format('YYYY-MM-DD HH:mm:ss') },
                  ]}
                />
              ),
            },
            {
              key: 'skills',
              label: `技能执行 (${skillAudits.length})`,
              children: (
                <Table
                  rowKey="audit_id"
                  dataSource={skillAudits}
                  pagination={{ pageSize: 10, showSizeChanger: true }}
                  columns={[
                    { title: '技能', dataIndex: 'skill_name' },
                    { title: '用户', dataIndex: 'user_id', ellipsis: true },
                    { title: '状态', dataIndex: 'status', render: (value) => <Tag color={value === 'success' ? 'green' : 'red'}>{value}</Tag> },
                    { title: '延迟', dataIndex: 'latency_ms', render: (value) => `${value} ms` },
                    { title: '时间', dataIndex: 'created_at', render: (value) => dayjs(value).format('YYYY-MM-DD HH:mm:ss') },
                  ]}
                />
              ),
            },
            {
              key: 'crisis',
              label: `危机事件 (${crises.length})`,
              children: (
                <Table
                  rowKey="event_id"
                  dataSource={crises}
                  pagination={{ pageSize: 10, showSizeChanger: true }}
                  columns={[
                    { title: '风险', dataIndex: 'risk_level', render: (value) => <Tag color={value === 'critical' ? 'red' : 'orange'}>{value}</Tag> },
                    { title: '用户', dataIndex: 'user_id', ellipsis: true },
                    { title: '状态', dataIndex: 'status' },
                    { title: '信号', dataIndex: 'signals', render: (value: string[]) => value?.join(', ') },
                    { title: '时间', dataIndex: 'created_at', render: (value) => dayjs(value).format('YYYY-MM-DD HH:mm:ss') },
                  ]}
                />
              ),
            },
            {
              key: 'notifications',
              label: `外部通知 (${notificationsPage.total})`,
              children: (
                <>
                  <Space className="mb-3">
                    <Select
                      allowClear
                      placeholder="通知状态"
                      value={notificationStatus}
                      onChange={setNotificationStatus}
                      style={{ width: 140 }}
                      options={['pending', 'sent', 'failed'].map((value) => ({ value, label: value }))}
                    />
                    {notificationsPage.error && <Alert type="error" message={notificationsPage.error} />}
                  </Space>
                  <Table
                    rowKey="notification_id"
                    dataSource={notificationsPage.items}
                    loading={notificationsPage.loading}
                    pagination={false}
                    scroll={{ x: 900 }}
                    footer={() => (
                      <CursorPagination
                        pageIndex={notificationsPage.pageIndex}
                        pageSize={notificationsPage.pageSize}
                        total={notificationsPage.total}
                        canPrevious={notificationsPage.canPrevious}
                        canNext={notificationsPage.canNext}
                        loading={notificationsPage.loading}
                        onPrevious={notificationsPage.previousPage}
                        onNext={notificationsPage.nextPage}
                      />
                    )}
                    columns={[
                      { title: '模板', dataIndex: 'template_key', width: 180 },
                      { title: '渠道', dataIndex: 'channel', width: 100, render: (value) => <Tag>{value}</Tag> },
                      { title: '接收目标', dataIndex: 'target_masked', width: 180, render: (value) => value || '-' },
                      { title: '关联对象', dataIndex: 'related_id', ellipsis: true },
                      {
                        title: '状态',
                        dataIndex: 'status',
                        width: 100,
                        render: (value) => <Tag color={value === 'sent' ? 'green' : value === 'failed' ? 'red' : 'orange'}>{value}</Tag>,
                      },
                      {
                        title: '时间',
                        dataIndex: 'created_at',
                        width: 150,
                        render: (value) => value ? dayjs(value).format('MM-DD HH:mm:ss') : '-',
                      },
                    ]}
                  />
                </>
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
};
