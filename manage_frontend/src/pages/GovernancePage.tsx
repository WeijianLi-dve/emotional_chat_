import { useCallback, useEffect, useState } from 'react';
import { Alert, Card, Space, Table, Tabs, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';

export const GovernancePage = () => {
  const { can } = useAuth();
  const [tools, setTools] = useState<any[]>([]);
  const [skills, setSkills] = useState<any[]>([]);
  const [toolAudits, setToolAudits] = useState<any[]>([]);
  const [skillAudits, setSkillAudits] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const requests = [
        api.get('/agent/tools'),
        api.get('/skills/catalog'),
        api.get('/admin/audits/tools', { params: { limit: 300 } }),
      ];
      if (can('audit:view')) requests.push(api.get('/admin/audits/skills', { params: { limit: 300 } }));
      const responses = await Promise.all(requests);
      const toolData = responses[0].data;
      setTools(toolData.data?.tools || toolData.tools || []);
      setSkills(responses[1].data.skills || []);
      setToolAudits(responses[2].data.audits || []);
      setSkillAudits(responses[3]?.data.audits || []);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载治理数据失败');
    } finally {
      setLoading(false);
    }
  }, [can]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <Typography.Title level={2} className="!mb-1 !text-2xl">工具与技能治理</Typography.Title>
        <Typography.Text type="secondary">工具能力、后端技能注册和调用审计</Typography.Text>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      <Card>
        <Tabs
          items={[
            {
              key: 'tools',
              label: `工具能力 (${tools.length})`,
              children: (
                <Table
                  rowKey="name"
                  loading={loading}
                  dataSource={tools}
                  pagination={false}
                  columns={[
                    { title: '名称', dataIndex: 'name', render: (v) => <code>{v}</code> },
                    { title: '分类', dataIndex: 'category', render: (v) => <Tag>{v || 'general'}</Tag> },
                    { title: '说明', dataIndex: 'description' },
                  ]}
                />
              ),
            },
            {
              key: 'skills',
              label: `技能目录 (${skills.length})`,
              children: (
                <Table
                  rowKey="name"
                  loading={loading}
                  dataSource={skills}
                  pagination={{ pageSize: 10, showSizeChanger: true }}
                  columns={[
                    { title: '技能', dataIndex: 'name', render: (v, r) => <div><div className="font-semibold">{v}</div><div className="text-xs text-slate-400">{r.version}</div></div> },
                    { title: '分类', dataIndex: 'category', render: (v) => <Tag>{v}</Tag> },
                    { title: '说明', dataIndex: 'description', ellipsis: true },
                    { title: '类型', dataIndex: 'builtin', render: (v) => <Tag color={v ? 'blue' : 'purple'}>{v ? '内置' : '自定义'}</Tag> },
                    { title: '权限', dataIndex: 'permissions', render: (v: string[]) => v?.map((p) => <Tag key={p}>{p}</Tag>) },
                  ]}
                />
              ),
            },
            {
              key: 'tool-audit',
              label: '工具审计',
              children: (
                <Table
                  rowKey="invocation_id"
                  loading={loading}
                  dataSource={toolAudits}
                  pagination={{ pageSize: 10, showSizeChanger: true }}
                  columns={[
                    { title: '工具', dataIndex: 'tool_name' },
                    { title: '用户', dataIndex: 'user_id', ellipsis: true },
                    { title: '状态', dataIndex: 'status', render: (v) => <Tag color={v === 'success' ? 'green' : v === 'cache_hit' ? 'blue' : 'red'}>{v}</Tag> },
                    { title: '延迟', dataIndex: 'latency_ms', render: (v) => `${v} ms` },
                    { title: '时间', dataIndex: 'created_at', render: (v) => v ? dayjs(v).format('MM-DD HH:mm:ss') : '-' },
                  ]}
                />
              ),
            },
            ...(can('audit:view') ? [{
              key: 'skill-audit',
              label: '技能审计',
              children: (
                <Table
                  rowKey="audit_id"
                  loading={loading}
                  dataSource={skillAudits}
                  pagination={{ pageSize: 10, showSizeChanger: true }}
                  columns={[
                    { title: '技能', dataIndex: 'skill_name' },
                    { title: '用户', dataIndex: 'user_id', ellipsis: true },
                    { title: '状态', dataIndex: 'status', render: (v) => <Tag color={v === 'success' ? 'green' : 'red'}>{v}</Tag> },
                    { title: '延迟', dataIndex: 'latency_ms', render: (v) => `${v} ms` },
                    { title: '时间', dataIndex: 'created_at', render: (v) => v ? dayjs(v).format('MM-DD HH:mm:ss') : '-' },
                  ]}
                />
              ),
            }] : []),
          ]}
        />
      </Card>
    </div>
  );
};
