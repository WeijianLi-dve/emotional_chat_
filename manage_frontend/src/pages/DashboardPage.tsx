import { useEffect, useState } from 'react';
import { Alert, Card, Col, Progress, Row, Statistic, Table, Tag, Typography } from 'antd';
import {
  AlertOutlined,
  MessageOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';

interface Overview {
  users: { total: number; active: number; admins: number; super_admins: number; disabled: number };
  chat: { sessions: number; messages: number; messages_24h: number };
  quality: { feedback: number; unresolved_feedback: number; evaluations: number; average_score: number };
  safety: { open_crisis: number; handoff_requested: number };
  model_usage_24h: { calls: number; input_tokens: number; output_tokens: number; estimated_cost: number };
}

export const DashboardPage = () => {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [crises, setCrises] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      api.get<Overview>('/admin/overview'),
      api.get('/health'),
      api.get('/safety/crisis/queue', { params: { status: 'handoff_requested', limit: 5 } }),
    ])
      .then(([overviewResponse, healthResponse, crisisResponse]) => {
        setOverview(overviewResponse.data);
        setHealth(healthResponse.data);
        setCrises(crisisResponse.data.events || []);
      })
      .catch((err) => setError(err.response?.data?.detail || '加载运营总览失败'));
  }, []);

  return (
    <div className="space-y-5">
      {error && <Alert type="error" showIcon message={error} />}
      <div>
        <Typography.Title level={2} className="!mb-1 !text-2xl">运营总览</Typography.Title>
        <Typography.Text type="secondary">用户、对话、安全与模型成本的实时摘要</Typography.Text>
      </div>

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} xl={6}>
          <Card><Statistic title="活跃用户" value={overview?.users.active || 0} prefix={<TeamOutlined />} suffix={`/ ${overview?.users.total || 0}`} /></Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card><Statistic title="24h 消息" value={overview?.chat.messages_24h || 0} prefix={<MessageOutlined />} /></Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card><Statistic title="待处理危机" value={overview?.safety.open_crisis || 0} prefix={<SafetyCertificateOutlined />} valueStyle={{ color: overview?.safety.open_crisis ? '#dc2626' : undefined }} /></Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card><Statistic title="24h 模型调用" value={overview?.model_usage_24h.calls || 0} prefix={<ThunderboltOutlined />} /></Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={10}>
          <Card title="服务质量">
            <div className="space-y-5">
              <div>
                <div className="mb-2 flex justify-between text-sm">
                  <span>平均评估分</span>
                  <strong>{Number(overview?.quality.average_score || 0).toFixed(2)} / 5</strong>
                </div>
                <Progress percent={Math.round(((overview?.quality.average_score || 0) / 5) * 100)} showInfo={false} />
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-2xl font-bold">{overview?.quality.unresolved_feedback || 0}</div>
                  <div className="text-xs text-slate-500">未处理反馈</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-2xl font-bold">{overview?.quality.evaluations || 0}</div>
                  <div className="text-xs text-slate-500">自动评估</div>
                </div>
              </div>
            </div>
          </Card>
        </Col>
        <Col xs={24} xl={14}>
          <Card title={<span><AlertOutlined className="mr-2 text-red-500" />人工支持队列</span>}>
            <Table
              size="small"
              pagination={false}
              rowKey="event_id"
              locale={{ emptyText: '暂无待人工支持事件' }}
              dataSource={crises}
              columns={[
                { title: '风险', dataIndex: 'risk_level', render: (v) => <Tag color={v === 'critical' ? 'red' : 'orange'}>{v}</Tag> },
                { title: '用户', dataIndex: 'user_id', ellipsis: true },
                { title: '状态', dataIndex: 'status' },
                { title: '时间', dataIndex: 'created_at', render: (v) => v ? dayjs(v).format('MM-DD HH:mm') : '-' },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card title="运行状态">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-100 p-4">
            <div className="text-xs text-slate-500">API</div>
            <Tag color={health?.status === 'healthy' ? 'green' : 'red'} className="!mt-2">
              {String(health?.status || 'unknown')}
            </Tag>
          </div>
          <div className="rounded-xl border border-slate-100 p-4">
            <div className="text-xs text-slate-500">数据库</div>
            <Tag color="green" className="!mt-2">{String(health?.database || 'unknown')}</Tag>
          </div>
          <div className="rounded-xl border border-slate-100 p-4">
            <div className="text-xs text-slate-500">24h 估算成本</div>
            <div className="mt-2 text-lg font-semibold">¥ {Number(overview?.model_usage_24h.estimated_cost || 0).toFixed(4)}</div>
          </div>
        </div>
      </Card>
    </div>
  );
};
