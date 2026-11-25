import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
  message,
} from 'antd';
import { PlayCircleOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';
import { CursorPagination } from './CursorPagination';
import { useCursorList } from '../hooks/useCursorList';

const errorText = (error: any) =>
  error?.response?.data?.detail || error?.message || '请求失败';

export const OperationsGovernancePanel = () => {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [caseStatus, setCaseStatus] = useState<string | undefined>();
  const [approvalStatus, setApprovalStatus] = useState<string | undefined>();
  const [taskStatus, setTaskStatus] = useState<string | undefined>();
  const [caseOpen, setCaseOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [caseForm] = Form.useForm();
  const [approvalForm] = Form.useForm();

  const caseFetcher = useCallback(async (cursor?: string) => {
    const { data } = await api.get('/admin/operations/support-cases', {
      params: { status: caseStatus, cursor, page_size: 20 },
    });
    return {
      items: data.cases || [],
      total: Number(data.total || 0),
      next_cursor: data.next_cursor || null,
      has_more: Boolean(data.has_more),
      page_size: Number(data.page_size || 20),
    };
  }, [caseStatus]);
  const approvalFetcher = useCallback(async (cursor?: string) => {
    const { data } = await api.get('/admin/operations/approvals', {
      params: { status: approvalStatus, cursor, page_size: 20 },
    });
    return {
      items: data.approvals || [],
      total: Number(data.total || 0),
      next_cursor: data.next_cursor || null,
      has_more: Boolean(data.has_more),
      page_size: Number(data.page_size || 20),
    };
  }, [approvalStatus]);
  const taskFetcher = useCallback(async (cursor?: string) => {
    const { data } = await api.get('/admin/operations/background-tasks', {
      params: { status: taskStatus, cursor, page_size: 20 },
    });
    return {
      items: data.tasks || [],
      total: Number(data.total || 0),
      next_cursor: data.next_cursor || null,
      has_more: Boolean(data.has_more),
      page_size: Number(data.page_size || 20),
    };
  }, [taskStatus]);
  const casesPage = useCursorList<any>(caseFetcher, caseStatus || 'all');
  const approvalsPage = useCursorList<any>(
    approvalFetcher,
    approvalStatus || 'all',
  );
  const tasksPage = useCursorList<any>(taskFetcher, taskStatus || 'all');

  const load = useCallback(async () => {
    try {
      const [alertResult] = await Promise.all([
        api.get('/admin/operations/audit-alerts'),
        casesPage.refresh(),
        approvalsPage.refresh(),
        tasksPage.refresh(),
      ]);
      setAlerts(alertResult.data.alerts || []);
    } catch (error) {
      message.error(errorText(error));
    }
  }, [approvalsPage.refresh, casesPage.refresh, tasksPage.refresh]);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      tasksPage.refresh().catch(() => {});
    }, 5000);
    return () => window.clearInterval(timer);
  }, [load, tasksPage.refresh]);

  const createCase = async (values: any) => {
    try {
      await api.post('/admin/operations/support-cases', values);
      setCaseOpen(false);
      caseForm.resetFields();
      message.success('支持工单已创建');
      await load();
    } catch (error) {
      message.error(errorText(error));
    }
  };

  const updateCase = (row: any, status: string) => {
    Modal.confirm({
      title: `将工单标记为 ${status}？`,
      content: '状态变化将写入工单跟进记录。',
      onOk: async () => {
        await api.patch(`/admin/operations/support-cases/${row.case_id}`, {
          status,
          assignee_id: row.assignee_id,
          resolution: row.resolution || '',
        });
        message.success('工单状态已更新');
        await load();
      },
    });
  };

  const createApproval = async (values: any) => {
    try {
      await api.post('/admin/operations/approvals', {
        ...values,
        target_id: values.target_id || '',
        payload: {},
      });
      setApprovalOpen(false);
      approvalForm.resetFields();
      message.success('审批请求已提交');
      await load();
    } catch (error) {
      message.error(errorText(error));
    }
  };

  const reviewApproval = (row: any, status: string) => {
    Modal.confirm({
      title: status === 'approved' ? '通过审批请求？' : '拒绝审批请求？',
      content: '审批人和申请人不能是同一管理员。',
      okButtonProps: { danger: status === 'rejected' },
      onOk: async () => {
        await api.post(`/admin/operations/approvals/${row.approval_id}/review`, {
          status,
          review_note: status === 'approved' ? '审批通过' : '审批拒绝',
        });
        message.success('审批已处理');
        await load();
      },
    });
  };

  const startRagTask = async () => {
    try {
      await api.post('/admin/operations/background-tasks/rag-governance');
      message.success('RAG 治理任务已进入后台队列');
      await load();
    } catch (error) {
      message.error(errorText(error));
    }
  };

  const retryTask = async (taskId: string) => {
    try {
      await api.post(
        `/admin/operations/background-tasks/${encodeURIComponent(taskId)}/retry`,
      );
      message.success('任务已重新进入执行队列');
      await tasksPage.refresh();
    } catch (error) {
      message.error(errorText(error));
    }
  };

  return (
    <div className="space-y-4">
      {alerts.some((item) => item.triggered) && (
        <Alert
          type="error"
          showIcon
          message="审计告警已触发"
          description={alerts
            .filter((item) => item.triggered)
            .map((item) => `${item.name}：${item.current_value}`)
            .join('；')}
        />
      )}
      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}><Card><Statistic title="工单总数" value={casesPage.total} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="审批总数" value={approvalsPage.total} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="后台任务" value={tasksPage.total} /></Card></Col>
        <Col xs={12} md={6}><Card><Statistic title="告警规则" value={alerts.filter((item) => item.enabled).length} /></Card></Col>
      </Row>
      <Card
        title="用户支持工单"
        extra={(
          <Space>
            <Select
              allowClear
              placeholder="状态"
              value={caseStatus}
              onChange={setCaseStatus}
              style={{ width: 118 }}
              options={['open', 'in_progress', 'waiting', 'resolved', 'closed'].map((value) => ({ value, label: value }))}
            />
            <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCaseOpen(true)}>新建工单</Button>
          </Space>
        )}
      >
        <Table
          size="small"
          rowKey="case_id"
          dataSource={casesPage.items}
          loading={casesPage.loading}
          pagination={false}
          footer={() => (
            <CursorPagination
              pageIndex={casesPage.pageIndex}
              pageSize={casesPage.pageSize}
              total={casesPage.total}
              canPrevious={casesPage.canPrevious}
              canNext={casesPage.canNext}
              loading={casesPage.loading}
              onPrevious={casesPage.previousPage}
              onNext={casesPage.nextPage}
            />
          )}
          columns={[
            { title: '标题', dataIndex: 'title' },
            { title: '用户', dataIndex: 'user_id', ellipsis: true },
            { title: '分类', dataIndex: 'category' },
            { title: '优先级', dataIndex: 'priority', render: (value) => <Tag color={value === 'urgent' ? 'red' : value === 'high' ? 'orange' : 'blue'}>{value}</Tag> },
            { title: '状态', dataIndex: 'status' },
            { title: '更新时间', dataIndex: 'updated_at', render: (value) => value ? dayjs(value).format('MM-DD HH:mm') : '-' },
            {
              title: '操作',
              render: (_: unknown, row: any) => (
                <Space>
                  <Button size="small" onClick={() => updateCase(row, 'in_progress')}>处理中</Button>
                  <Button size="small" onClick={() => updateCase(row, 'resolved')}>解决</Button>
                </Space>
              ),
            },
          ]}
        />
      </Card>
      <Card
        title="双人审批队列"
        extra={(
          <Space>
            <Select
              allowClear
              placeholder="状态"
              value={approvalStatus}
              onChange={setApprovalStatus}
              style={{ width: 118 }}
              options={['pending', 'approved', 'rejected'].map((value) => ({ value, label: value }))}
            />
            <Button icon={<PlusOutlined />} onClick={() => setApprovalOpen(true)}>提交审批</Button>
          </Space>
        )}
      >
        <Table
          size="small"
          rowKey="approval_id"
          dataSource={approvalsPage.items}
          loading={approvalsPage.loading}
          pagination={false}
          footer={() => (
            <CursorPagination
              pageIndex={approvalsPage.pageIndex}
              pageSize={approvalsPage.pageSize}
              total={approvalsPage.total}
              canPrevious={approvalsPage.canPrevious}
              canNext={approvalsPage.canNext}
              loading={approvalsPage.loading}
              onPrevious={approvalsPage.previousPage}
              onNext={approvalsPage.nextPage}
            />
          )}
          columns={[
            { title: '动作', dataIndex: 'action_type' },
            { title: '目标', dataIndex: 'target_id', ellipsis: true },
            { title: '原因', dataIndex: 'reason', ellipsis: true },
            { title: '申请人', dataIndex: 'requested_by' },
            { title: '状态', dataIndex: 'status', render: (value) => <Tag color={value === 'approved' ? 'green' : value === 'rejected' ? 'red' : 'orange'}>{value}</Tag> },
            {
              title: '操作',
              render: (_: unknown, row: any) => row.status === 'pending' && (
                <Can permission="system:configure">
                  <Space>
                    <Button size="small" onClick={() => reviewApproval(row, 'approved')}>通过</Button>
                    <Button danger size="small" onClick={() => reviewApproval(row, 'rejected')}>拒绝</Button>
                  </Space>
                </Can>
              ),
            },
          ]}
        />
      </Card>
      <Card
        title="持久后台任务"
        extra={(
          <Space>
            <Select
              allowClear
              placeholder="状态"
              value={taskStatus}
              onChange={setTaskStatus}
              style={{ width: 118 }}
              options={['pending', 'running', 'retry_pending', 'completed', 'failed'].map((value) => ({ value, label: value }))}
            />
            <Can permission="system:configure">
              <Button icon={<PlayCircleOutlined />} onClick={startRagTask}>重建 RAG 治理</Button>
            </Can>
          </Space>
        )}
      >
        <Table
          size="small"
          rowKey="task_id"
          dataSource={tasksPage.items}
          loading={tasksPage.loading}
          pagination={false}
          footer={() => (
            <CursorPagination
              pageIndex={tasksPage.pageIndex}
              pageSize={tasksPage.pageSize}
              total={tasksPage.total}
              canPrevious={tasksPage.canPrevious}
              canNext={tasksPage.canNext}
              loading={tasksPage.loading}
              onPrevious={tasksPage.previousPage}
              onNext={tasksPage.nextPage}
            />
          )}
          columns={[
            { title: '任务', dataIndex: 'task_type' },
            { title: '状态', dataIndex: 'status' },
            { title: '进度', dataIndex: 'progress', render: (value) => <Progress percent={value || 0} size="small" /> },
            { title: '尝试', render: (_: unknown, row: any) => `${row.attempts || 0}/${row.max_attempts || 1}` },
            { title: '最近错误', dataIndex: 'last_error', ellipsis: true, render: (value) => value || '-' },
            { title: '创建人', dataIndex: 'created_by' },
            { title: '创建时间', dataIndex: 'created_at', render: (value) => value ? dayjs(value).format('MM-DD HH:mm') : '-' },
            {
              title: '操作',
              render: (_: unknown, row: any) => (
                <Button
                  size="small"
                  disabled={!['failed', 'retry_pending'].includes(row.status)}
                  onClick={() => retryTask(row.task_id)}
                >
                  重试
                </Button>
              ),
            },
          ]}
        />
      </Card>
      <Card title="审计告警规则">
        <Table
          size="small"
          rowKey="rule_id"
          dataSource={alerts}
          columns={[
            { title: '规则', dataIndex: 'name' },
            { title: '指标', dataIndex: 'metric' },
            { title: '阈值', dataIndex: 'threshold' },
            { title: '当前值', dataIndex: 'current_value' },
            { title: '状态', dataIndex: 'triggered', render: (value) => <Tag color={value ? 'red' : 'green'}>{value ? '已触发' : '正常'}</Tag> },
          ]}
        />
      </Card>
      <Modal open={caseOpen} title="新建支持工单" footer={null} onCancel={() => setCaseOpen(false)}>
        <Form form={caseForm} layout="vertical" onFinish={createCase}>
          <Form.Item name="user_id" label="用户 ID" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="title" label="标题" rules={[{ required: true }]}><Input /></Form.Item>
          <Form.Item name="category" label="分类" initialValue="general"><Input /></Form.Item>
          <Form.Item name="priority" label="优先级" initialValue="normal">
            <Select options={['low', 'normal', 'high', 'urgent'].map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item name="details" label="详情"><Input.TextArea rows={4} /></Form.Item>
          <Button type="primary" htmlType="submit">创建工单</Button>
        </Form>
      </Modal>
      <Modal open={approvalOpen} title="提交审批请求" footer={null} onCancel={() => setApprovalOpen(false)}>
        <Form form={approvalForm} layout="vertical" onFinish={createApproval}>
          <Form.Item name="action_type" label="动作类型" rules={[{ required: true }]}>
            <Select options={[
              { value: 'rag_quarantine', label: '隔离知识来源' },
              { value: 'config_rollback', label: '回滚运行时配置' },
              { value: 'attachment_cleanup', label: '清理过期附件' },
            ]} />
          </Form.Item>
          <Form.Item name="target_id" label="目标 ID"><Input /></Form.Item>
          <Form.Item name="reason" label="原因" rules={[{ required: true, min: 5 }]}><Input.TextArea rows={3} /></Form.Item>
          <Button type="primary" htmlType="submit">提交审批</Button>
        </Form>
      </Modal>
    </div>
  );
};
