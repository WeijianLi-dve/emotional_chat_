import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  Modal,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import { CheckCircleOutlined, PhoneOutlined, SendOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';

type CrisisEvent = Record<string, any>;

export const CrisisPage = () => {
  const [events, setEvents] = useState<CrisisEvent[]>([]);
  const [status, setStatus] = useState<string>('open');
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CrisisEvent | null>(null);
  const [handoffEvent, setHandoffEvent] = useState<CrisisEvent | null>(null);
  const [handoffChannel, setHandoffChannel] = useState('webhook');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/safety/crisis/queue', {
        params: { status: status === 'all' ? undefined : status, limit: 200 },
      });
      setEvents(data.events || []);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载危机队列失败');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const resolve = async () => {
    if (!selected) return;
    try {
      await api.post(`/safety/crisis/queue/${selected.event_id}/resolve`, {
        resolution_note: note,
      });
      message.success('危机事件已处理完成');
      setSelected(null);
      setNote('');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '处理失败');
    }
  };

  const handoff = async () => {
    if (!handoffEvent) return;
    try {
      const { data } = await api.post(
        `/safety/crisis/queue/${handoffEvent.event_id}/handoff`,
        { channel: handoffChannel }
      );
      message.success(data.message);
      setHandoffEvent(null);
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '外部转接失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">危机干预</Typography.Title>
          <Typography.Text type="secondary">只展示脱敏信号、风险级别与处理状态</Typography.Text>
        </div>
        <Space>
          <Segmented
            value={status}
            onChange={(value) => setStatus(String(value))}
            options={[
              { label: '待处理', value: 'open' },
              { label: '请求人工', value: 'handoff_requested' },
              { label: '已反馈暂安全', value: 'self_reported_safe' },
              { label: '已解决', value: 'resolved' },
              { label: '全部', value: 'all' },
            ]}
          />
          <Button onClick={load}>刷新</Button>
        </Space>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      <Alert
        type="warning"
        showIcon
        message="安全边界"
        description="管理台只处理支持队列和审计，不会自动联系用户或第三方。立即危险应引导拨打 120、110。"
      />
      <Card>
        <Table<CrisisEvent>
          rowKey="event_id"
          loading={loading}
          dataSource={events}
          scroll={{ x: 1000 }}
          columns={[
            {
              title: '风险',
              dataIndex: 'risk_level',
              width: 100,
              render: (value: string) => (
                <Tag color={value === 'critical' ? 'red' : value === 'high' ? 'orange' : 'gold'}>
                  {value.toUpperCase()}
                </Tag>
              ),
            },
            { title: '用户', dataIndex: 'user_id', ellipsis: true },
            { title: '会话', dataIndex: 'session_id', ellipsis: true },
            {
              title: '信号',
              dataIndex: 'signals',
              render: (value: string[]) => (
                <Space wrap>{value?.map((item) => <Tag key={item}>{item}</Tag>)}</Space>
              ),
            },
            {
              title: '状态',
              dataIndex: 'status',
              render: (value: string) => (
                <Tag color={value === 'handoff_requested' ? 'red' : value === 'resolved' ? 'green' : 'blue'}>
                  {value}
                </Tag>
              ),
            },
            {
              title: '时间',
              dataIndex: 'created_at',
              width: 150,
              render: (value: string) => value ? dayjs(value).format('MM-DD HH:mm') : '-',
            },
            {
              title: '操作',
              width: 140,
              render: (_: unknown, row: CrisisEvent) => (
                <Space>
                  <Button
                    size="small"
                    icon={<PhoneOutlined />}
                    onClick={() => message.info('请依据当地流程联系紧急服务；系统不会自动呼叫。')}
                  >
                    支持
                  </Button>
                  <Can permission="crisis:resolve">
                    <Button
                      size="small"
                      icon={<SendOutlined />}
                      disabled={['resolved', 'self_reported_safe'].includes(row.status)}
                      onClick={() => {
                        setHandoffEvent(row);
                        setHandoffChannel('webhook');
                      }}
                    >
                      转接
                    </Button>
                    <Button
                      size="small"
                      type="primary"
                      icon={<CheckCircleOutlined />}
                      disabled={row.status === 'resolved'}
                      onClick={() => setSelected(row)}
                    >
                      完成
                    </Button>
                  </Can>
                </Space>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        open={Boolean(handoffEvent)}
        title="发送外部危机转接"
        onCancel={() => setHandoffEvent(null)}
        onOk={handoff}
        okText="确认转接"
      >
        <Alert
          type="warning"
          showIcon
          message="只发送最小必要信息"
          description="系统不会向外部渠道发送用户原始危机文本，只发送事件编号、风险级别和处理时间。"
          className="mb-4"
        />
        <Segmented
          block
          value={handoffChannel}
          onChange={(value) => setHandoffChannel(String(value))}
          options={[
            { value: 'webhook', label: '值班 Webhook' },
            { value: 'email', label: '用户邮箱' },
            { value: 'sms', label: '用户短信' },
          ]}
        />
        <div className="mt-3 text-xs text-slate-500">
          邮箱和短信仅发送给已绑定并验证的联系方式。
        </div>
      </Modal>
      <Modal
        open={Boolean(selected)}
        title="确认危机事件处理完成"
        onCancel={() => setSelected(null)}
        onOk={resolve}
        okText="标记完成"
      >
        <Alert type="warning" showIcon message="请只记录处理结论，不要填写用户原始危机文本。" className="mb-4" />
        <Input.TextArea
          rows={4}
          maxLength={2000}
          showCount
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="例如：已提示紧急资源，用户表示已联系可信任的人"
        />
      </Modal>
    </div>
  );
};
