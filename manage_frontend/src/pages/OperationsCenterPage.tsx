import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  ExperimentOutlined,
  NotificationOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import type { EChartsOption } from 'echarts';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';
import { EChart } from '../components/ABStatsCharts';
import { OperationsGovernancePanel } from '../components/OperationsGovernancePanel';

const requestError = (error: any) =>
  error?.response?.data?.detail || error?.message || '请求失败';

export const OperationsCenterPage = () => {
  const [loading, setLoading] = useState(false);
  const [system, setSystem] = useState<any>(null);
  const [experiments, setExperiments] = useState<any[]>([]);
  const [selectedExperiment, setSelectedExperiment] = useState('');
  const [insights, setInsights] = useState<any>(null);
  const [insightDays, setInsightDays] = useState(14);
  const [modelStrategy, setModelStrategy] = useState<string>();
  const [feedbackType, setFeedbackType] = useState<string>();
  const [memory, setMemory] = useState<any>(null);
  const [memoryUser, setMemoryUser] = useState('');
  const [memoryReason, setMemoryReason] = useState('');
  const [selectedConflicts, setSelectedConflicts] = useState<string[]>([]);
  const [vectorCheck, setVectorCheck] = useState<any>(null);
  const [notifications, setNotifications] = useState<any>(null);
  const [retention, setRetention] = useState<any>(null);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [crisis, setCrisis] = useState<any>(null);
  const [rag, setRag] = useState<any>(null);
  const [ragReason, setRagReason] = useState('');
  const [flagReasons, setFlagReasons] = useState<Record<string, string>>({});
  const [announcementForm] = Form.useForm();

  const loadBase = useCallback(async () => {
    setLoading(true);
    {
      const settled = await Promise.allSettled([
        api.get('/admin/operations/system'),
        api.get('/ab-testing/experiments'),
        api.get('/admin/operations/memory-quality'),
        api.get('/admin/operations/notification-quality'),
        api.get('/admin/operations/announcements'),
        api.get('/admin/operations/crisis-quality'),
        api.get('/admin/operations/rag-quality'),
        api.get('/admin/operations/data-retention'),
      ]);
      const value = (index: number, fallback: any = null) =>
        settled[index].status === 'fulfilled'
          ? (settled[index] as PromiseFulfilledResult<any>).value.data
          : fallback;
      const failures = settled.filter((item) => item.status === 'rejected');
      setSystem(value(0));
      const rows = value(1, []) || [];
      setExperiments(rows);
      setSelectedExperiment((current) => current || rows[0]?.experiment_id || '');
      setMemory(value(2));
      setNotifications(value(3));
      setAnnouncements(value(4, { announcements: [] }).announcements || []);
      setCrisis(value(5));
      setRag(value(6));
      setRetention(value(7));
      if (failures.length) {
        message.warning(`${failures.length} 个运维模块暂无权限或加载失败`);
      }
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadInsights = useCallback(async () => {
    if (!selectedExperiment) return;
    try {
      const { data } = await api.get(
        `/ab-testing/experiments/${selectedExperiment}/insights`,
        {
          params: {
            days: insightDays,
            model_strategy: modelStrategy || undefined,
            feedback_type: feedbackType || undefined,
          },
        },
      );
      setInsights(data);
    } catch (error) {
      message.error(requestError(error));
    }
  }, [feedbackType, insightDays, modelStrategy, selectedExperiment]);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  const loadMemoryUser = async (includeContent = false) => {
    try {
      const { data } = await api.get('/admin/operations/memory-quality', {
        params: {
          user_id: memoryUser.trim() || undefined,
          include_content: includeContent,
          reason: memoryReason,
        },
      });
      setMemory(data);
      setSelectedConflicts([]);
    } catch (error) {
      message.error(requestError(error));
    }
  };

  const checkVectors = async () => {
    try {
      const { data } = await api.get('/admin/operations/memory-vector-check');
      setVectorCheck(data);
      message.success('向量一致性检查完成');
    } catch (error) {
      message.error(requestError(error));
    }
  };

  const resolveConflicts = async (resolution: string) => {
    if (!selectedConflicts.length) return;
    Modal.confirm({
      title: '确认批量处理记忆冲突？',
      content: `将处理 ${selectedConflicts.length} 条冲突，并执行不可逆的记忆失效或合并策略。`,
      okText: '确认处理',
      okButtonProps: { danger: resolution !== 'keep_both' },
      onOk: async () => {
        await api.post('/admin/operations/memory-conflicts/batch-resolve', {
          conflict_ids: selectedConflicts,
          resolution,
        });
        message.success('记忆冲突已处理');
        await loadMemoryUser();
      },
    });
  };

  const retryNotification = async (id: string) => {
    try {
      await api.post(`/admin/operations/notifications/${id}/retry`);
      message.success('已提交重新投递');
      const { data } = await api.get('/admin/operations/notification-quality');
      setNotifications(data);
    } catch (error) {
      message.error(requestError(error));
    }
  };

  const createAnnouncement = async (values: any) => {
    try {
      await api.post('/admin/operations/announcements', {
        ...values,
        starts_at: values.starts_at?.toISOString(),
        ends_at: values.ends_at?.toISOString(),
      });
      message.success('公告已创建');
      announcementForm.resetFields();
      const { data } = await api.get('/admin/operations/announcements');
      setAnnouncements(data.announcements || []);
    } catch (error) {
      message.error(requestError(error));
    }
  };

  const toggleAnnouncement = async (announcementId: string, enabled: boolean) => {
    try {
      await api.patch(`/admin/operations/announcements/${announcementId}`, {
        enabled,
      });
      message.success(enabled ? '公告已启用' : '公告已停用');
      const { data } = await api.get('/admin/operations/announcements');
      setAnnouncements(data.announcements || []);
    } catch (error) {
      message.error(requestError(error));
    }
  };

  const updateFlag = async (flag: any, checked: boolean) => {
    const reason = (flagReasons[flag.key] || '').trim();
    if (reason.length < 5) {
      message.warning('请先填写至少 5 个字符的变更原因');
      return;
    }
    Modal.confirm({
      title: `确认${checked ? '开启' : '关闭'}「${flag.label}」？`,
      content: '该操作会立即影响用户端，并写入配置审计。',
      okText: '确认变更',
      okButtonProps: { danger: !checked },
      onOk: async () => {
        await api.patch(`/admin/operations/flags/${flag.key}`, {
          value: checked,
          reason,
        });
        message.success('运行时开关已更新');
        const { data } = await api.get('/admin/operations/system');
        setSystem(data);
      },
    });
  };

  const rollbackConfig = (auditId: number) => {
    Modal.confirm({
      title: '回滚这次运行时配置？',
      content: '系统会恢复到变更前的值，并新增一条回滚审计。',
      okText: '确认回滚',
      okButtonProps: { danger: true },
      onOk: async () => {
        await api.post(`/admin/operations/config-audits/${auditId}/rollback`, {
          reason: `管理员回滚配置审计 #${auditId}`,
        });
        message.success('配置已回滚');
        const { data } = await api.get('/admin/operations/system');
        setSystem(data);
      },
    });
  };

  const quarantineRagSource = (sourceId: string) => {
    if (ragReason.trim().length < 5) {
      message.warning('请先填写至少 5 个字符的隔离原因');
      return;
    }
    Modal.confirm({
      title: '隔离这条知识来源？',
      content: '该来源会停止参与后续治理发布，并写入审计日志。',
      okText: '确认隔离',
      okButtonProps: { danger: true },
      onOk: async () => {
        await api.post(`/admin/operations/rag-sources/${sourceId}/quarantine`, {
          reason: ragReason,
        });
        message.success('知识来源已隔离');
        const { data } = await api.get('/admin/operations/rag-quality');
        setRag(data);
      },
    });
  };

  const rebuildRagGovernance = async () => {
    try {
      await api.post('/api/rag/governance/backfill');
      message.success('知识治理元数据已重建');
      const { data } = await api.get('/admin/operations/rag-quality');
      setRag(data);
    } catch (error) {
      message.error(requestError(error));
    }
  };

  const trendOption: EChartsOption = {
    color: ['#2563eb', '#8b5cf6', '#10b981', '#f59e0b'],
    tooltip: { trigger: 'axis' },
    legend: { top: 0 },
    grid: { left: 40, right: 20, top: 42, bottom: 30 },
    xAxis: {
      type: 'category',
      data: (insights?.trend || []).map((item: any) => item.date),
    },
    yAxis: { type: 'value', minInterval: 1 },
    series: ['A', 'B'].flatMap((group, index) => [
      {
        name: `${group} 组回复`,
        type: 'line',
        smooth: true,
        data: (insights?.trend || []).map(
          (item: any) => item[group]?.responses || 0
        ),
      },
      {
        name: `${group} 组用户`,
        type: 'line',
        smooth: true,
        lineStyle: { type: 'dashed' },
        data: (insights?.trend || []).map(
          (item: any) => item[group]?.users || 0
        ),
      },
    ]),
  };

  const funnelOption: EChartsOption = {
    color: ['#2563eb', '#8b5cf6'],
    tooltip: { trigger: 'axis' },
    legend: { top: 0 },
    grid: { left: 42, right: 18, top: 42, bottom: 30 },
    xAxis: {
      type: 'category',
      data: ['进入实验', '完成回复', '提交反馈', '次日继续'],
    },
    yAxis: { type: 'value', minInterval: 1 },
    series: ['A', 'B'].map((group) => ({
      name: `${group} 组`,
      type: 'bar',
      barMaxWidth: 32,
      data: [
        insights?.funnel?.[group]?.assigned_users || 0,
        insights?.funnel?.[group]?.responded_users || 0,
        insights?.funnel?.[group]?.feedback_users || 0,
        insights?.funnel?.[group]?.next_day_users || 0,
      ],
    })),
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">
            智能运维中心
          </Typography.Title>
          <Typography.Text type="secondary">
            实验结论、记忆质量、通知、危机、RAG 与运行时配置
          </Typography.Text>
        </div>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={loadBase}>
          刷新全部
        </Button>
      </div>

      <Tabs
        items={[
          {
            key: 'experiments',
            label: <span><ExperimentOutlined /> A/B 洞察</span>,
            children: (
              <div className="space-y-4">
                <Card size="small">
                  <Space wrap>
                    <Select
                      style={{ minWidth: 320 }}
                      value={selectedExperiment}
                      onChange={setSelectedExperiment}
                      options={experiments.map((item) => ({
                        value: item.experiment_id,
                        label: `${item.name} · ${item.experiment_id}`,
                      }))}
                    />
                    <InputNumber
                      min={1}
                      max={90}
                      value={insightDays}
                      onChange={(value) => setInsightDays(Number(value || 14))}
                      addonAfter="天"
                    />
                    <Select
                      allowClear
                      placeholder="模型策略"
                      value={modelStrategy}
                      onChange={setModelStrategy}
                      options={[
                        { value: 'fast', label: '快速' },
                        { value: 'balanced', label: '均衡' },
                        { value: 'deep', label: '深度' },
                      ]}
                    />
                    <Select
                      allowClear
                      placeholder="反馈类型"
                      value={feedbackType}
                      onChange={setFeedbackType}
                      options={[
                        'felt_heard',
                        'too_long',
                        'too_preachy',
                        'not_this',
                        'need_space',
                      ].map((value) => ({ value, label: value }))}
                    />
                    <Button type="primary" onClick={loadInsights}>应用筛选</Button>
                  </Space>
                </Card>
                {insights?.sample_status === 'insufficient' && (
                  <Alert
                    type="warning"
                    showIcon
                    message="当前样本不足，暂不能形成稳定结论"
                    description="建议每组至少积累 20 次反馈，再判断差异是否可靠。"
                  />
                )}
                {insights?.guardrails?.map((item: any) => (
                  <Alert
                    key={item.metric}
                    type="error"
                    showIcon
                    message="实验安全护栏告警"
                    description={item.message}
                  />
                ))}
                <Row gutter={[16, 16]}>
                  <Col xs={24} xl={14}>
                    <Card title="实验时间趋势">
                      <EChart option={trendOption} height={280} />
                    </Card>
                  </Col>
                  <Col xs={24} xl={10}>
                    <Card title="用户转化漏斗">
                      <EChart option={funnelOption} height={280} />
                    </Card>
                  </Col>
                </Row>
                <Card title="A/B 质量对比">
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="group"
                    dataSource={Object.entries(insights?.quality || {}).map(
                      ([group, value]: any) => ({ group, ...value })
                    )}
                    columns={[
                      { title: '组', dataIndex: 'group' },
                      { title: '回复数', dataIndex: 'responses' },
                      { title: '反馈数', dataIndex: 'feedback' },
                      { title: '有帮助率', dataIndex: 'helpful_rate', render: (v) => `${Math.round((v || 0) * 100)}%` },
                      { title: '负面率', dataIndex: 'negative_rate', render: (v) => `${Math.round((v || 0) * 100)}%` },
                      { title: '平均评分', dataIndex: 'average_rating' },
                      { title: '响应耗时', dataIndex: 'average_response_time', render: (v) => `${v || 0}s` },
                      { title: '危机触发率', dataIndex: 'crisis_rate', render: (v) => `${Math.round((v || 0) * 100)}%` },
                    ]}
                  />
                </Card>
              </div>
            ),
          },
          {
            key: 'memory',
            label: '记忆质量',
            children: (
              <div className="space-y-4">
                <Row gutter={[12, 12]}>
                  {[
                    ['记忆总数', memory?.total],
                    ['未确认', memory?.unconfirmed],
                    ['已过期', memory?.expired],
                    ['开放冲突', memory?.conflict_open],
                    ['敏感记忆', memory?.sensitive],
                    ['重复组', memory?.duplicate_groups],
                  ].map(([label, value]) => (
                    <Col xs={12} md={8} xl={4} key={String(label)}>
                      <Card size="small"><Statistic title={String(label)} value={Number(value || 0)} /></Card>
                    </Col>
                  ))}
                </Row>
                <Card size="small" title="用户级排查与隐私审计">
                  <Space wrap>
                    <Input
                      placeholder="用户 ID（留空查看全局聚合）"
                      value={memoryUser}
                      onChange={(event) => setMemoryUser(event.target.value)}
                      style={{ width: 300 }}
                    />
                    <Input
                      placeholder="查看正文原因（至少 10 字）"
                      value={memoryReason}
                      onChange={(event) => setMemoryReason(event.target.value)}
                      style={{ width: 300 }}
                    />
                    <Button onClick={() => loadMemoryUser(false)}>查看聚合</Button>
                    <Can permission="system:configure">
                      <Button danger onClick={() => loadMemoryUser(true)}>审计查看正文</Button>
                    </Can>
                    <Button onClick={checkVectors}>向量一致性检查</Button>
                  </Space>
                  {vectorCheck && (
                    <Descriptions size="small" column={4} className="!mt-4">
                      <Descriptions.Item label="状态">{vectorCheck.status}</Descriptions.Item>
                      <Descriptions.Item label="数据库">{vectorCheck.db_vectors}</Descriptions.Item>
                      <Descriptions.Item label="缺失向量">{vectorCheck.missing_vectors}</Descriptions.Item>
                      <Descriptions.Item label="孤立向量">{vectorCheck.orphan_vectors}</Descriptions.Item>
                    </Descriptions>
                  )}
                </Card>
                <Card title="冲突审核队列">
                  <div className="mb-3 flex flex-wrap gap-2">
                    <Button onClick={() => resolveConflicts('keep_left')}>保留左侧</Button>
                    <Button onClick={() => resolveConflicts('keep_right')}>保留右侧</Button>
                    <Button onClick={() => resolveConflicts('keep_both')}>两者保留</Button>
                  </div>
                  <Table
                    size="small"
                    rowKey="conflict_id"
                    dataSource={(memory?.conflicts || []).filter((item: any) => item.status === 'open')}
                    rowSelection={{
                      selectedRowKeys: selectedConflicts,
                      onChange: (keys) => setSelectedConflicts(keys as string[]),
                    }}
                    columns={[
                      { title: '冲突', dataIndex: 'conflict_id', ellipsis: true },
                      { title: '置信度', dataIndex: 'confidence', render: (v) => Number(v || 0).toFixed(2) },
                      { title: '原因', dataIndex: 'rationale', ellipsis: true },
                      { title: '时间', dataIndex: 'created_at', render: (v) => v ? dayjs(v).format('MM-DD HH:mm') : '-' },
                    ]}
                  />
                </Card>
              </div>
            ),
          },
          {
            key: 'notifications',
            label: <span><NotificationOutlined /> 通知运营</span>,
            children: (
              <div className="space-y-4">
                <Row gutter={[12, 12]}>
                  <Col xs={12} md={6}><Card><Statistic title="通知总数" value={notifications?.total || 0} /></Card></Col>
                  <Col xs={12} md={6}><Card><Statistic title="失败通知" value={notifications?.by_status?.failed || 0} /></Card></Col>
                  <Col xs={12} md={6}><Card><Statistic title="有效推送订阅" value={notifications?.push_enabled || 0} /></Card></Col>
                  <Col xs={12} md={6}><Card><Statistic title="暂停关怀用户" value={notifications?.paused_users || 0} /></Card></Col>
                </Row>
                <Row gutter={[12, 12]}>
                  <Col xs={12} md={8}><Card><Statistic title="通知点击率" value={Number(notifications?.click_rate || 0) * 100} precision={1} suffix="%" /></Card></Col>
                  <Col xs={12} md={8}><Card><Statistic title="点击后 24h 转化" value={Number(notifications?.conversion_rate || 0) * 100} precision={1} suffix="%" /></Card></Col>
                  <Col xs={12} md={8}><Card><Statistic title="已点击通知" value={notifications?.clicked || 0} /></Card></Col>
                </Row>
                <Card title="分渠道成功率">
                  <pre className="text-xs">{JSON.stringify(notifications?.channel_success_rate || {}, null, 2)}</pre>
                </Card>
                <Card title="失败记录">
                  <Table
                    size="small"
                    rowKey="notification_id"
                    dataSource={notifications?.failed || []}
                    columns={[
                      { title: '渠道', dataIndex: 'channel' },
                      { title: '模板', dataIndex: 'template_key' },
                      { title: '用户', dataIndex: 'user_id' },
                      { title: '错误', dataIndex: 'error', ellipsis: true },
                      {
                        title: '操作',
                        render: (_: unknown, row: any) => (
                          <Can permission="system:configure">
                            <Button size="small" onClick={() => retryNotification(row.notification_id)}>重试</Button>
                          </Can>
                        ),
                      },
                    ]}
                  />
                </Card>
                <Card title="创建系统公告">
                  <Form form={announcementForm} layout="vertical" onFinish={createAnnouncement}>
                    <Form.Item name="title" label="标题" rules={[{ required: true }]}><Input /></Form.Item>
                    <Form.Item name="body" label="内容" rules={[{ required: true }]}><Input.TextArea rows={3} /></Form.Item>
                    <Form.Item name="severity" label="级别" initialValue="info">
                      <Select options={[
                        { value: 'info', label: '普通信息' },
                        { value: 'warning', label: '重要提醒' },
                        { value: 'maintenance', label: '维护通知' },
                      ]} />
                    </Form.Item>
                    <Button type="primary" htmlType="submit">发布公告</Button>
                  </Form>
                  <Table
                    className="!mt-4"
                    size="small"
                    rowKey="announcement_id"
                    dataSource={announcements}
                    columns={[
                      { title: '标题', dataIndex: 'title' },
                      { title: '级别', dataIndex: 'severity', render: (v) => <Tag>{v}</Tag> },
                      { title: '创建时间', dataIndex: 'created_at', render: (v) => v ? dayjs(v).format('MM-DD HH:mm') : '-' },
                      {
                        title: '状态',
                        dataIndex: 'enabled',
                        render: (value) => (
                          <Tag color={value ? 'green' : 'default'}>
                            {value ? '已启用' : '已停用'}
                          </Tag>
                        ),
                      },
                      {
                        title: '操作',
                        render: (_: unknown, row: any) => (
                          <Button
                            size="small"
                            onClick={() =>
                              toggleAnnouncement(
                                row.announcement_id,
                                !row.enabled
                              )
                            }
                          >
                            {row.enabled ? '停用' : '启用'}
                          </Button>
                        ),
                      },
                    ]}
                  />
                </Card>
              </div>
            ),
          },
          {
            key: 'crisis',
            label: <span><SafetyCertificateOutlined /> 危机质量</span>,
            children: (
              <div className="space-y-4">
                <Row gutter={[12, 12]}>
                  {[
                    ['危机事件', crisis?.total],
                    ['人工转接率', crisis?.handoff_rate],
                    ['平均处理分钟', crisis?.average_resolution_minutes],
                    ['超时未处理', crisis?.overdue_open],
                    ['安全基准失败', crisis?.safety_benchmark_failures],
                  ].map(([label, value]) => (
                    <Col xs={12} md={8} xl={4} key={String(label)}>
                      <Card size="small"><Statistic title={String(label)} value={Number(value || 0)} /></Card>
                    </Col>
                  ))}
                </Row>
                <Row gutter={[16, 16]}>
                  <Col xs={24} lg={12}><Card title="风险等级"><pre className="text-xs">{JSON.stringify(crisis?.risk_counts || {}, null, 2)}</pre></Card></Col>
                  <Col xs={24} lg={12}><Card title="误判纠正原因"><pre className="text-xs">{JSON.stringify(crisis?.correction_reasons || {}, null, 2)}</pre></Card></Col>
                </Row>
                <Alert type="info" showIcon message="隐私边界" description="该页面只统计风险、状态、时长和原因代码，不展示用户原始危机文本。" />
              </div>
            ),
          },
          {
            key: 'rag',
            label: <span><ThunderboltOutlined /> RAG 质量</span>,
            children: (
              <div className="space-y-4">
                <Row gutter={[12, 12]}>
                  {[
                    ['助手消息', rag?.assistant_messages],
                    ['使用 RAG', rag?.rag_used],
                    ['无证据', rag?.no_sources],
                    ['低置信度', rag?.low_confidence_sources],
                    ['引用缺失', rag?.citation_missing],
                    ['不支撑 Claim', rag?.unsupported_claims],
                  ].map(([label, value]) => (
                    <Col xs={12} md={8} xl={4} key={String(label)}>
                      <Card size="small"><Statistic title={String(label)} value={Number(value || 0)} /></Card>
                    </Col>
                  ))}
                </Row>
                <Row gutter={[16, 16]}>
                  <Col xs={24} lg={12}><Card title="知识来源治理">
                    <Descriptions size="small" column={1}>
                      <Descriptions.Item label="知识条目">{rag?.knowledge_total || 0}</Descriptions.Item>
                      <Descriptions.Item label="来源记录">{rag?.content_sources || 0}</Descriptions.Item>
                      <Descriptions.Item label="待审核来源">{rag?.pending_sources || 0}</Descriptions.Item>
                      <Descriptions.Item label="已过期来源">{rag?.expired_sources || 0}</Descriptions.Item>
                    </Descriptions>
                  </Card></Col>
                  <Col xs={24} lg={12}><Card title="高频引用来源">
                    <Table
                      size="small"
                      pagination={false}
                      rowKey="title"
                      dataSource={(rag?.top_sources || []).map(([title, count]: any) => ({ title, count }))}
                      columns={[
                        { title: '来源', dataIndex: 'title', ellipsis: true },
                        { title: '引用次数', dataIndex: 'count' },
                      ]}
                    />
                  </Card></Col>
                </Row>
                <Card
                  title="待处理知识来源"
                  extra={(
                    <Can permission="system:configure">
                      <Button onClick={rebuildRagGovernance}>重建治理元数据</Button>
                    </Can>
                  )}
                >
                  <Input
                    className="!mb-3"
                    placeholder="隔离原因（至少 5 字）"
                    value={ragReason}
                    onChange={(event) => setRagReason(event.target.value)}
                  />
                  <Table
                    size="small"
                    rowKey="source_id"
                    dataSource={rag?.sources_detail || []}
                    columns={[
                      { title: '来源', dataIndex: 'title', ellipsis: true },
                      {
                        title: '状态',
                        dataIndex: 'review_status',
                        render: (value, row: any) => (
                          <Tag color={row.is_active ? 'orange' : 'red'}>
                            {value}
                          </Tag>
                        ),
                      },
                      {
                        title: '过期时间',
                        dataIndex: 'expires_at',
                        render: (value) =>
                          value ? dayjs(value).format('YYYY-MM-DD') : '-',
                      },
                      {
                        title: '操作',
                        render: (_: unknown, row: any) => (
                          <Can permission="system:configure">
                            <Button
                              danger
                              size="small"
                              onClick={() => quarantineRagSource(row.source_id)}
                            >
                              隔离
                            </Button>
                          </Can>
                        ),
                      },
                    ]}
                  />
                </Card>
              </div>
            ),
          },
          {
            key: 'runtime',
            label: <span><SettingOutlined /> 运行时配置</span>,
            children: (
              <div className="space-y-4">
                <Alert
                  type="warning"
                  showIcon
                  message="高风险配置区"
                  description="维护模式和 Kill Switch 会立即影响用户端。变更需要填写原因并二次确认。"
                />
                <Row gutter={[12, 12]}>
                  {(system?.flags || []).map((flag: any) => (
                    <Col xs={24} lg={12} key={flag.key}>
                      <Card
                        size="small"
                        title={flag.label}
                        extra={(
                          <Can permission="system:configure">
                            <Switch
                              checked={Boolean(flag.value)}
                              onChange={(checked) => updateFlag(flag, checked)}
                            />
                          </Can>
                        )}
                      >
                        <p className="m-0 text-xs text-slate-500">{flag.description}</p>
                        <Input
                          className="!mt-3"
                          placeholder="填写变更原因"
                          value={flagReasons[flag.key] || ''}
                          onChange={(event) => setFlagReasons((current) => ({
                            ...current,
                            [flag.key]: event.target.value,
                          }))}
                        />
                        <div className="mt-2 text-xs text-slate-400">
                          Key: {flag.key} · 更新人 {flag.updated_by || '-'}
                        </div>
                      </Card>
                    </Col>
                  ))}
                </Row>
                <Card title="配置变更审计">
                  <Table
                    size="small"
                    rowKey="id"
                    dataSource={system?.audits || []}
                    columns={[
                      { title: '配置', dataIndex: 'config_key' },
                      { title: '变更前', dataIndex: 'before_value' },
                      { title: '变更后', dataIndex: 'after_value' },
                      { title: '原因', dataIndex: 'reason', ellipsis: true },
                      { title: '操作人', dataIndex: 'changed_by' },
                      { title: '时间', dataIndex: 'created_at', render: (v) => v ? dayjs(v).format('MM-DD HH:mm') : '-' },
                      {
                        title: '操作',
                        render: (_: unknown, row: any) => (
                          <Can permission="system:configure">
                            <Button size="small" onClick={() => rollbackConfig(row.id)}>
                              回滚
                            </Button>
                          </Can>
                        ),
                      },
                    ]}
                  />
                </Card>
                <Card title="系统维护状态">
                  <Descriptions size="small" column={2}>
                    <Descriptions.Item label="运行中实验">{system?.running_experiments || 0}</Descriptions.Item>
                    <Descriptions.Item label="最近备份">
                      {system?.latest_backup
                        ? `${system.latest_backup.name} · ${dayjs(system.latest_backup.updated_at).format('MM-DD HH:mm')}`
                        : '暂无备份记录'}
                    </Descriptions.Item>
                    <Descriptions.Item label="记忆维护状态">
                      {system?.maintenance?.status || '尚未运行'}
                    </Descriptions.Item>
                  </Descriptions>
                </Card>
                <Card title="数据保留与清理">
                  <Row gutter={[12, 12]}>
                    <Col xs={12} md={6}><Statistic title="有效附件" value={retention?.attachments_active || 0} /></Col>
                    <Col xs={12} md={6}><Statistic title="已过期附件" value={retention?.attachments_expired || 0} /></Col>
                    <Col xs={12} md={6}><Statistic title="孤立上传文件" value={retention?.orphan_upload_files || 0} /></Col>
                    <Col xs={12} md={6}><Statistic title="占用空间" value={Number(retention?.attachment_bytes || 0) / 1024 / 1024} precision={2} suffix=" MB" /></Col>
                  </Row>
                  <Button
                    className="!mt-4"
                    danger
                    onClick={() => Modal.confirm({
                      title: '清理过期附件？',
                      content: '将删除已超过保留期的附件文件和元数据，不可恢复。',
                      okText: '确认清理',
                      okButtonProps: { danger: true },
                      onOk: async () => {
                        await api.post('/privacy/attachments/cleanup');
                        const { data } = await api.get('/admin/operations/data-retention');
                        setRetention(data);
                        message.success('过期附件已清理');
                      },
                    })}
                  >
                    立即清理过期附件
                  </Button>
                </Card>
              </div>
            ),
          },
          {
            key: 'governance-flow',
            label: <span><SafetyCertificateOutlined /> 流程治理</span>,
            children: <OperationsGovernancePanel />,
          },
        ]}
      />
    </div>
  );
};
