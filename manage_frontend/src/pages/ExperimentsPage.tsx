import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  BarChartOutlined,
  CopyOutlined,
  ExperimentOutlined,
  InboxOutlined,
  InfoCircleOutlined,
  PlusOutlined,
  StopOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';
import { ABStatsCharts } from '../components/ABStatsCharts';

const EVENT_LABELS: Record<string, string> = {
  session_start: '进入实验组',
  response_received: 'AI 回复完成',
  user_rating_submitted: '用户评分',
  conversation_interrupted: '对话中断',
  feedback_submitted: '提交反馈',
  session_end: '会话结束',
};

export const ExperimentsPage = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [form] = Form.useForm();
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/ab-testing/experiments');
      setRows(data || []);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载 A/B 实验失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async (values: any) => {
    try {
      await api.post('/ab-testing/experiments', {
        experiment_id: values.experiment_id,
        name: values.name,
        description: values.description || '',
        groups: ['A', 'B'],
        weights: [0.5, 0.5],
        start_date: new Date().toISOString(),
        end_date: undefined,
        enabled: true,
        metadata: {
          prompt_variants: {
            A: values.prompt_a,
            B: values.prompt_b,
          },
        },
      });
      message.success('实验已创建');
      setCreating(false);
      form.resetFields();
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '创建实验失败');
    }
  };

  const disable = async (id: string) => {
    try {
      await api.delete(`/ab-testing/experiments/${id}`);
      message.success('实验已停用');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '停用失败');
    }
  };

  const copyExperiment = (row: any) => {
    const nextId = `${row.experiment_id}_copy_${dayjs().format('YYYYMMDD_HHmm')}`;
    Modal.confirm({
      title: '复制实验',
      content: `将创建停用状态的副本 ${nextId}，不会复制历史事件。`,
      okText: '创建副本',
      onOk: async () => {
        await api.post(`/ab-testing/experiments/${row.experiment_id}/copy`, {
          experiment_id: nextId,
          name: `${row.name}（副本）`,
        });
        message.success('实验副本已创建');
        await load();
      },
    });
  };

  const archiveExperiment = (id: string) => {
    Modal.confirm({
      title: '归档实验？',
      content: '实验将停用并标记为归档，历史事件和统计不会删除。',
      okText: '停用并归档',
      okButtonProps: { danger: true },
      onOk: async () => {
        await api.post(`/ab-testing/experiments/${id}/archive`);
        message.success('实验已归档');
        await load();
      },
    });
  };

  const showStats = async (id: string) => {
    try {
      const { data } = await api.get(`/ab-testing/experiments/${id}/stats`);
      setStats(data);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '加载统计失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">A/B 实验</Typography.Title>
          <Typography.Text type="secondary">按用户稳定分流，比较 Prompt、人格与回复策略</Typography.Text>
        </div>
        <Can permission="experiments:manage">
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
            创建实验
          </Button>
        </Can>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      <Card>
        <Table
          className="admin-table"
          rowKey="experiment_id"
          loading={loading}
          dataSource={rows}
          columns={[
            {
              title: '实验',
              dataIndex: 'name',
              render: (value, row) => (
                <div>
                  <div className="font-semibold">{value}</div>
                  <div className="text-xs text-slate-400">{row.experiment_id}</div>
                </div>
              ),
            },
            {
              title: '分组',
              dataIndex: 'groups',
              render: (value: string[], row) => value?.map((group, index) => (
                <Tag key={group} color={index === 0 ? 'blue' : 'purple'}>
                  {group} · {Math.round((row.weights?.[index] || 0) * 100)}%
                </Tag>
              )),
            },
            {
              title: 'Prompt 变体',
              dataIndex: 'metadata',
              render: (value) => (
                <div className="max-w-md space-y-1 text-xs text-slate-500">
                  {Object.entries(value?.prompt_variants || {}).map(([group, prompt]) => (
                    <div key={group}><strong>{group}:</strong> {String(prompt)}</div>
                  ))}
                </div>
              ),
            },
            {
              title: '状态',
              dataIndex: 'enabled',
              width: 100,
              render: (value) => <Tag color={value ? 'green' : 'default'}>{value ? '运行中' : '已停用'}</Tag>,
            },
            {
              title: '时间',
              dataIndex: 'start_date',
              width: 160,
              render: (value) => value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-',
            },
            {
              title: '操作',
              width: 190,
              render: (_: unknown, row: any) => (
                <Space>
                  <Button size="small" icon={<BarChartOutlined />} onClick={() => showStats(row.experiment_id)}>
                    统计
                  </Button>
                  <Can permission="experiments:manage">
                    <Button size="small" icon={<CopyOutlined />} onClick={() => copyExperiment(row)}>
                      复制
                    </Button>
                  </Can>
                  <Can permission="experiments:manage">
                    <Button
                      danger
                      size="small"
                      icon={<StopOutlined />}
                      disabled={!row.enabled}
                      onClick={() => disable(row.experiment_id)}
                    >
                      停用
                    </Button>
                    <Button
                      size="small"
                      icon={<InboxOutlined />}
                      onClick={() => archiveExperiment(row.experiment_id)}
                    >
                      归档
                    </Button>
                  </Can>
                </Space>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        open={creating}
        title={<span><ExperimentOutlined className="mr-2" />创建 A/B 实验</span>}
        onCancel={() => setCreating(false)}
        onOk={() => form.submit()}
        okText="创建"
        width={720}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            prompt_a: '回答保持简洁，直接回应。',
            prompt_b: '先共情，再给出一个具体可执行步骤。',
          }}
          onFinish={create}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Form.Item name="experiment_id" label="实验 ID" rules={[{ required: true }]}>
              <Input placeholder="prompt_tone_2026_11" />
            </Form.Item>
            <Form.Item name="name" label="实验名称" rules={[{ required: true }]}>
              <Input placeholder="温暖 vs 简洁回复" />
            </Form.Item>
          </div>
          <Form.Item name="description" label="描述">
            <Input.TextArea rows={2} />
          </Form.Item>
          <div className="grid gap-4 md:grid-cols-2">
            <Form.Item name="prompt_a" label="A 组 Prompt" rules={[{ required: true }]}>
              <Input.TextArea rows={4} />
            </Form.Item>
            <Form.Item name="prompt_b" label="B 组 Prompt" rules={[{ required: true }]}>
              <Input.TextArea rows={4} />
            </Form.Item>
          </div>
        </Form>
      </Modal>
      <Modal
        open={Boolean(stats)}
        title="实验统计"
        footer={null}
        width={960}
        onCancel={() => setStats(null)}
      >
        {stats && (
          <div className="space-y-4">
            <Alert
              type="info"
              showIcon
              icon={<InfoCircleOutlined />}
              message="这些数字代表什么？"
              description={(
                <div className="space-y-1 text-sm leading-6">
                  <div>
                    <strong>事件数：</strong>
                    用户进入实验组、完成一次 AI 回复、提交反馈等行为都会产生一条事件。
                  </div>
                  <div>
                    <strong>用户数：</strong>
                    按用户去重统计，同一用户聊天多次仍只计算 1 人。
                  </div>
                  <div>
                    <strong>分组事件/用户：</strong>
                    A、B 两组分别累计的事件数和参与用户数。
                  </div>
                  <div className="text-slate-400">
                    当前实验 ID：{stats.experiment_id}
                  </div>
                </div>
              )}
            />

            <Row gutter={[12, 12]}>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title={(
                      <Tooltip title="所有实验行为事件的总和">
                        <span>总事件数 <InfoCircleOutlined /></span>
                      </Tooltip>
                    )}
                    value={stats.total_events}
                    prefix={<ThunderboltOutlined />}
                  />
                </Card>
              </Col>
              <Col xs={12} md={6}>
                <Card size="small">
                  <Statistic
                    title={(
                      <Tooltip title="进入实验且被分流的去重用户数">
                        <span>参与用户 <InfoCircleOutlined /></span>
                      </Tooltip>
                    )}
                    value={stats.total_users}
                    prefix={<TeamOutlined />}
                  />
                </Card>
              </Col>
              {Object.entries(stats.event_type_counts || {}).map(([event, count]) => (
                <Col xs={12} md={6} key={event}>
                  <Card size="small">
                    <Statistic
                      title={EVENT_LABELS[event] || event}
                      value={Number(count)}
                    />
                  </Card>
                </Col>
              ))}
            </Row>

            <Row gutter={[12, 12]}>
              {Array.from(new Set([
                ...Object.keys(stats.group_event_counts || {}),
                ...Object.keys(stats.group_user_counts || {}),
              ])).sort().map((group) => (
                <Col xs={24} md={12} key={group}>
                  <Card
                    size="small"
                    title={`${group} 组`}
                    extra={(
                      <Tag color={group === 'A' ? 'blue' : 'purple'}>
                        {stats.group_user_counts?.[group] || 0} 位用户
                      </Tag>
                    )}
                  >
                    <div className="flex items-end gap-8">
                      <Statistic
                        title="事件数"
                        value={stats.group_event_counts?.[group] || 0}
                      />
                      <div className="text-xs leading-6 text-slate-500">
                        {Object.entries(
                          stats.group_event_type_counts?.[group] || {}
                        ).map(([event, count]) => (
                          <div key={event}>
                            {EVENT_LABELS[event] || event}：{String(count)}
                          </div>
                        ))}
                      </div>
                    </div>
                  </Card>
                </Col>
              ))}
            </Row>

            <ABStatsCharts stats={stats} />

            {!stats.total_events && (
              <Alert
                type="warning"
                showIcon
                message="还没有实验事件"
                description="请先使用测试账号正常发送消息，完成 AI 回复后再刷新统计。"
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
