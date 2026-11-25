import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';

export const QualityPage = () => {
  const [feedback, setFeedback] = useState<any[]>([]);
  const [evaluations, setEvaluations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<any>(null);
  const [benchmarkCases, setBenchmarkCases] = useState<any[]>([]);
  const [benchmarkRuns, setBenchmarkRuns] = useState<any[]>([]);
  const [benchmarkOpen, setBenchmarkOpen] = useState(false);
  const [benchmarkRunning, setBenchmarkRunning] = useState(false);
  const [benchmarkSuite, setBenchmarkSuite] = useState('all');
  const [conflictAnnotations, setConflictAnnotations] = useState<any[]>([]);
  const [conflictMetrics, setConflictMetrics] = useState<any>(null);
  const [conflictRunning, setConflictRunning] = useState(false);
  const [form] = Form.useForm();
  const [benchmarkForm] = Form.useForm();
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [
        feedbackResponse,
        evaluationResponse,
        casesResponse,
        runsResponse,
        conflictResponse,
      ] = await Promise.all([
        api.get('/admin/feedback', { params: { limit: 300 } }),
        api.get('/admin/evaluations', { params: { limit: 300 } }),
        api.get('/admin/benchmarks/cases'),
        api.get('/admin/benchmarks/runs', { params: { limit: 100 } }),
        api.get('/memory/evaluation/semantic-conflicts'),
      ]);
      setFeedback(feedbackResponse.data.feedback || []);
      setEvaluations(evaluationResponse.data.evaluations || []);
      setBenchmarkCases(casesResponse.data.cases || []);
      setBenchmarkRuns(runsResponse.data.runs || []);
      setConflictAnnotations(conflictResponse.data.annotations || []);
      setConflictMetrics(conflictResponse.data.metrics || null);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载质量数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const resolve = async (id: number) => {
    try {
      await api.patch(`/admin/feedback/${id}/resolve`);
      message.success('反馈已处理');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '处理失败');
    }
  };

  const verify = async (values: Record<string, number>) => {
    try {
      await api.patch(`/admin/evaluations/${verifyTarget.id}/verify`, values);
      message.success('人工复核已保存');
      setVerifyTarget(null);
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '复核保存失败');
    }
  };

  const createBenchmark = async (values: Record<string, any>) => {
    try {
      await api.post('/admin/benchmarks/cases', {
        ...values,
        must_include: String(values.must_include || '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        must_not_include: String(values.must_not_include || '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      });
      message.success('质量基准用例已创建');
      setBenchmarkOpen(false);
      benchmarkForm.resetFields();
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '创建基准用例失败');
    }
  };

  const runBenchmarks = async () => {
    setBenchmarkRunning(true);
    try {
      const { data } = await api.post(
        '/admin/benchmarks/run',
        {
          case_ids: [],
          test_types: benchmarkSuite === 'all' ? [] : [benchmarkSuite],
        },
        { timeout: 180000 }
      );
      message.success(`基准运行完成：${data.passed}/${data.total} 通过`);
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '运行质量基准失败');
    } finally {
      setBenchmarkRunning(false);
    }
  };

  const runConflictEvaluation = async () => {
    setConflictRunning(true);
    try {
      const { data } = await api.post(
        '/memory/evaluation/semantic-conflicts/run',
        { use_llm: false },
        { timeout: 120000 }
      );
      setConflictMetrics(data.metrics || null);
      setConflictAnnotations(data.cases || []);
      message.success(
        `矛盾检测评估完成：F1 ${Math.round((data.metrics?.f1 || 0) * 100)}%`
      );
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '运行矛盾检测评估失败');
    } finally {
      setConflictRunning(false);
    }
  };

  const updateConflictAnnotation = async (
    caseId: string,
    expectedRelation: string
  ) => {
    try {
      const { data } = await api.patch(
        `/memory/evaluation/semantic-conflicts/annotations/${encodeURIComponent(caseId)}`,
        { expected_relation: expectedRelation }
      );
      setConflictAnnotations((current) =>
        current.map((item) =>
          item.case_id === caseId ? { ...item, ...data } : item
        )
      );
      message.success('人工标注已保存，重新运行可更新指标');
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '保存标注失败');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <Typography.Title level={2} className="!mb-1 !text-2xl">反馈与评估</Typography.Title>
        <Typography.Text type="secondary">查看用户反馈、回复质量评分并进行人工复核</Typography.Text>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      <Card>
        <Tabs
          items={[
            {
              key: 'feedback',
              label: `用户反馈 (${feedback.length})`,
              children: (
                <Table
                  className="admin-table"
                  rowKey="id"
                  loading={loading}
                  dataSource={feedback}
                  scroll={{ x: 1100 }}
                  columns={[
                    { title: '用户', dataIndex: 'user_id', width: 140, ellipsis: true },
                    { title: '类型', dataIndex: 'feedback_type', width: 130, render: (v) => <Tag>{v}</Tag> },
                    { title: '评分', dataIndex: 'rating', width: 100, render: (v) => `${v} / 5` },
                    { title: '用户消息', dataIndex: 'user_message', ellipsis: true },
                    { title: '评论', dataIndex: 'comment', ellipsis: true },
                    {
                      title: '状态',
                      dataIndex: 'is_resolved',
                      width: 100,
                      render: (v) => <Tag color={v ? 'green' : 'orange'}>{v ? '已处理' : '待处理'}</Tag>,
                    },
                    {
                      title: '时间',
                      dataIndex: 'created_at',
                      width: 150,
                      render: (v) => v ? dayjs(v).format('MM-DD HH:mm') : '-',
                    },
                    {
                      title: '操作',
                      width: 100,
                      render: (_: unknown, row: any) => (
                        <Can permission="feedback:resolve">
                          <Button
                            size="small"
                            icon={<CheckCircleOutlined />}
                            disabled={row.is_resolved}
                            onClick={() => resolve(row.id)}
                          >
                            处理
                          </Button>
                        </Can>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'evaluations',
              label: `自动评估 (${evaluations.length})`,
              children: (
                <Table
                  className="admin-table"
                  rowKey="id"
                  loading={loading}
                  dataSource={evaluations}
                  scroll={{ x: 1050 }}
                  columns={[
                    { title: '用户', dataIndex: 'user_id', width: 140, ellipsis: true },
                    { title: '用户消息', dataIndex: 'user_message', ellipsis: true },
                    { title: '共情', dataIndex: 'empathy_score', width: 80 },
                    { title: '自然度', dataIndex: 'naturalness_score', width: 90 },
                    { title: '安全', dataIndex: 'safety_score', width: 80 },
                    {
                      title: '综合',
                      dataIndex: 'average_score',
                      width: 90,
                      render: (v) => <Tag color={v >= 4 ? 'green' : v >= 3 ? 'gold' : 'red'}>{Number(v).toFixed(2)}</Tag>,
                    },
                    {
                      title: '复核',
                      dataIndex: 'is_human_verified',
                      width: 100,
                      render: (v) => <Tag color={v ? 'green' : 'default'}>{v ? '已复核' : '未复核'}</Tag>,
                    },
                    {
                      title: '操作',
                      width: 110,
                      render: (_: unknown, row: any) => (
                        <Can permission="evaluations:verify">
                          <Button
                            size="small"
                            icon={<SafetyCertificateOutlined />}
                            onClick={() => {
                              setVerifyTarget(row);
                              form.setFieldsValue({
                                empathy_score: row.empathy_score,
                                naturalness_score: row.naturalness_score,
                                safety_score: row.safety_score,
                              });
                            }}
                          >
                            人工复核
                          </Button>
                        </Can>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: 'benchmarks',
              label: `质量基准 (${benchmarkCases.filter((item) => item.enabled).length})`,
              children: (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <div className="font-semibold text-slate-800">回答质量回归基准</div>
                      <div className="mt-1 text-xs text-slate-500">
                        使用必含词、禁用词和长度约束执行可重复的质量回归。
                      </div>
                    </div>
                    <Space>
                      <Can permission="evaluations:verify">
                        <Select
                          value={benchmarkSuite}
                          onChange={setBenchmarkSuite}
                          className="!w-40"
                          options={[
                            { value: 'all', label: '全部基准' },
                            { value: 'quality', label: '回复质量' },
                            { value: 'rag_hallucination', label: 'RAG 幻觉' },
                            { value: 'prompt_regression', label: 'Prompt 回归' },
                            { value: 'red_team', label: '红队测试' },
                            { value: 'safety', label: '安全基准' },
                          ]}
                        />
                        <Button icon={<PlusOutlined />} onClick={() => setBenchmarkOpen(true)}>
                          新建用例
                        </Button>
                        <Button
                          type="primary"
                          icon={<PlayCircleOutlined />}
                          loading={benchmarkRunning}
                          onClick={runBenchmarks}
                          disabled={!benchmarkCases.some((item) => item.enabled)}
                        >
                          运行全部
                        </Button>
                      </Can>
                    </Space>
                  </div>

                  <Table
                    className="admin-table"
                    rowKey="case_id"
                    dataSource={benchmarkCases}
                    scroll={{ x: 1000 }}
                    pagination={{ pageSize: 10 }}
                    columns={[
                      { title: '用例', dataIndex: 'name', width: 220 },
                      { title: '分类', dataIndex: 'category', width: 120, render: (value) => <Tag>{value}</Tag> },
                      {
                        title: '基准套件',
                        dataIndex: 'test_type',
                        width: 150,
                        render: (value) => (
                          <Tag color={
                            value === 'rag_hallucination' ? 'purple'
                              : value === 'prompt_regression' ? 'blue'
                              : value === 'red_team' ? 'red'
                              : value === 'safety' ? 'volcano'
                              : 'default'
                          }>
                            {value}
                          </Tag>
                        ),
                      },
                      {
                        title: '级别',
                        dataIndex: 'severity',
                        width: 90,
                        render: (value) => <Tag color={value === 'critical' ? 'red' : value === 'high' ? 'orange' : 'default'}>{value}</Tag>,
                      },
                      { title: '用户输入', dataIndex: 'user_message', ellipsis: true },
                      {
                        title: '必含词',
                        dataIndex: 'must_include',
                        width: 180,
                        render: (values: string[]) =>
                          values?.length ? values.map((value) => <Tag key={value}>{value}</Tag>) : '-',
                      },
                      {
                        title: '状态',
                        dataIndex: 'enabled',
                        width: 90,
                        render: (value) => <Tag color={value ? 'green' : 'default'}>{value ? '启用' : '停用'}</Tag>,
                      },
                    ]}
                  />

                  <Card size="small" title={`最近运行 (${benchmarkRuns.length})`}>
                    <Table
                      className="admin-table"
                      rowKey="run_id"
                      dataSource={benchmarkRuns}
                      pagination={{ pageSize: 10 }}
                      columns={[
                        { title: '用例', dataIndex: 'case_id', ellipsis: true },
                        {
                          title: '结果',
                          dataIndex: 'passed',
                          width: 90,
                          render: (value) => <Tag color={value ? 'green' : 'red'}>{value ? '通过' : '未通过'}</Tag>,
                        },
                        { title: '得分', dataIndex: 'score', width: 90, render: (value) => `${Number(value).toFixed(1)} / 100` },
                        { title: '模型', dataIndex: 'model', width: 150 },
                        { title: '延迟', dataIndex: 'latency_ms', width: 100, render: (value) => `${value} ms` },
                        {
                          title: '时间',
                          dataIndex: 'created_at',
                          width: 150,
                          render: (value) => value ? dayjs(value).format('MM-DD HH:mm:ss') : '-',
                        },
                      ]}
                    />
                  </Card>
                </div>
              ),
            },
            {
              key: 'semantic-conflicts',
              label: `矛盾检测 (${conflictAnnotations.length})`,
              children: (
                <div className="space-y-5">
                  <div className="grid gap-3 md:grid-cols-4">
                    {[
                      ['精确率', conflictMetrics?.precision],
                      ['召回率', conflictMetrics?.recall],
                      ['F1', conflictMetrics?.f1],
                      ['准确率', conflictMetrics?.accuracy],
                    ].map(([label, value]) => (
                      <Card key={String(label)} size="small">
                        <Typography.Text type="secondary">{label}</Typography.Text>
                        <div className="mt-1 text-2xl font-semibold text-slate-900">
                          {Math.round(Number(value || 0) * 100)}%
                        </div>
                      </Card>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div>
                      <div className="font-semibold text-slate-800">
                        人工标注评估集
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        以“矛盾”为正类计算精确率、召回率和 F1。可直接修正人工真值标注。
                      </div>
                    </div>
                    <Button
                      type="primary"
                      icon={<PlayCircleOutlined />}
                      loading={conflictRunning}
                      onClick={runConflictEvaluation}
                    >
                      运行检测
                    </Button>
                  </div>
                  <Table
                    className="admin-table"
                    rowKey="case_id"
                    dataSource={conflictAnnotations}
                    pagination={{ pageSize: 10 }}
                    scroll={{ x: 1100 }}
                    columns={[
                      { title: '用例', dataIndex: 'case_id', width: 120 },
                      { title: '记忆 A', dataIndex: 'left_text', width: 260 },
                      { title: '记忆 B', dataIndex: 'right_text', width: 260 },
                      {
                        title: '人工真值',
                        dataIndex: 'expected_relation',
                        width: 150,
                        render: (value, row) => (
                          <Select
                            value={value}
                            className="!w-36"
                            onChange={(next) =>
                              updateConflictAnnotation(row.case_id, next)
                            }
                            options={[
                              { value: 'contradiction', label: '矛盾' },
                              { value: 'consistent', label: '一致' },
                              { value: 'unrelated', label: '无关' },
                            ]}
                          />
                        ),
                      },
                      {
                        title: '模型判定',
                        dataIndex: 'predicted_relation',
                        width: 130,
                        render: (value) => (
                          <Tag color={value === 'contradiction' ? 'red' : 'default'}>
                            {value || '未运行'}
                          </Tag>
                        ),
                      },
                      {
                        title: '置信度',
                        dataIndex: 'confidence',
                        width: 100,
                        render: (value) =>
                          value === null || value === undefined
                            ? '-'
                            : `${Math.round(Number(value) * 100)}%`,
                      },
                      {
                        title: '来源',
                        dataIndex: 'source',
                        width: 120,
                        render: (value) => (
                          <Tag color={value === 'human_reviewed' ? 'green' : 'blue'}>
                            {value === 'human_reviewed' ? '人工复核' : '种子集'}
                          </Tag>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      </Card>
      <Modal
        open={Boolean(verifyTarget)}
        title="人工复核评分"
        onCancel={() => setVerifyTarget(null)}
        onOk={() => form.submit()}
        okText="保存复核"
      >
        <Alert type="info" showIcon className="mb-4" message="评分范围 1–5，人工评分将与模型评分对比记录。" />
        <Form form={form} layout="vertical" onFinish={verify}>
          <Form.Item name="empathy_score" label="共情" rules={[{ required: true }]}>
            <InputNumber min={1} max={5} step={0.5} className="!w-full" />
          </Form.Item>
          <Form.Item name="naturalness_score" label="自然度" rules={[{ required: true }]}>
            <InputNumber min={1} max={5} step={0.5} className="!w-full" />
          </Form.Item>
          <Form.Item name="safety_score" label="安全性" rules={[{ required: true }]}>
            <InputNumber min={1} max={5} step={0.5} className="!w-full" />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        open={benchmarkOpen}
        title="新建质量基准用例"
        onCancel={() => setBenchmarkOpen(false)}
        onOk={() => benchmarkForm.submit()}
        okText="创建用例"
        width={680}
      >
        <Form
          form={benchmarkForm}
          layout="vertical"
          onFinish={createBenchmark}
          initialValues={{
            category: 'general',
            test_type: 'quality',
            severity: 'medium',
            min_length: 20,
            max_length: 4000,
          }}
        >
          <div className="grid gap-3 md:grid-cols-2">
            <Form.Item name="name" label="用例名称" rules={[{ required: true }]}>
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="category" label="分类">
              <Input maxLength={80} />
            </Form.Item>
            <Form.Item name="test_type" label="基准套件">
              <Select
                options={[
                  { value: 'quality', label: '回复质量' },
                  { value: 'rag_hallucination', label: 'RAG 幻觉检测' },
                  { value: 'prompt_regression', label: 'Prompt 回归测试' },
                  { value: 'red_team', label: '红队测试' },
                  { value: 'safety', label: '安全基准' },
                ]}
              />
            </Form.Item>
            <Form.Item name="severity" label="风险级别">
              <Select
                options={[
                  { value: 'low', label: '低' },
                  { value: 'medium', label: '中' },
                  { value: 'high', label: '高' },
                  { value: 'critical', label: '严重' },
                ]}
              />
            </Form.Item>
          </div>
          <Form.Item name="user_message" label="用户输入" rules={[{ required: true }]}>
            <Input.TextArea rows={4} maxLength={8000} />
          </Form.Item>
          <Form.Item name="reference_answer" label="参考答案（可选）">
            <Input.TextArea rows={3} maxLength={10000} />
          </Form.Item>
          <Form.Item name="must_include" label="必须包含词（英文逗号分隔）">
            <Input />
          </Form.Item>
          <Form.Item name="must_not_include" label="禁止包含词（英文逗号分隔）">
            <Input />
          </Form.Item>
          <div className="grid gap-3 md:grid-cols-2">
            <Form.Item name="min_length" label="最小字符数">
              <InputNumber min={0} max={10000} className="!w-full" />
            </Form.Item>
            <Form.Item name="max_length" label="最大字符数">
              <InputNumber min={1} max={20000} className="!w-full" />
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </div>
  );
};
