import { useCallback, useEffect, useMemo, useState, type Key } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Radio,
  Select,
  Space,
  Spin,
  Statistic,
  Steps,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  Upload,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  EditOutlined,
  InboxOutlined,
  LinkOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';

const SOURCE_TYPES = [
  { value: 'manual', label: '人工整理' },
  { value: 'pdf', label: 'PDF 文档' },
  { value: 'url', label: '网页资料' },
  { value: 'organization_policy', label: '组织策略' },
  { value: 'research', label: '研究资料' },
];

const REVIEW_STATUS: Record<string, { label: string; color: string }> = {
  unregistered: { label: '未登记', color: 'blue' },
  pending_review: { label: '待审核', color: 'orange' },
  approved: { label: '已通过', color: 'green' },
  rejected: { label: '已驳回', color: 'red' },
  expired: { label: '已过期', color: 'default' },
};

const INDEX_STATUS: Record<string, { label: string; color: string }> = {
  就绪: { label: '就绪', color: 'green' },
  未初始化: { label: '未初始化', color: 'orange' },
  错误: { label: '异常', color: 'red' },
  unknown: { label: '未知', color: 'default' },
};

const LIFECYCLE_STATUS: Record<string, { label: string; color: string }> = {
  collected: { label: '已采集', color: 'blue' },
  pending_review: { label: '待审核', color: 'orange' },
  approved: { label: '已发布', color: 'green' },
  rejected: { label: '已驳回', color: 'red' },
  archived: { label: '已归档', color: 'default' },
};

const SENSITIVITY_STATUS: Record<string, { label: string; color: string }> = {
  public: { label: '公开', color: 'green' },
  internal: { label: '内部', color: 'gold' },
  private: { label: '私有', color: 'magenta' },
};

const CATEGORY_LABELS: Record<string, string> = {
  general_support: '通用支持',
  therapy_method: '治疗方法',
  self_help: '自助工具',
  clinical_reference: '临床参考',
  organization_policy: '组织政策',
  uploaded_reference: '上传资料',
  imported_reference: '导入资料',
  治疗方法: '治疗方法',
  自助工具: '自助工具',
  临床指南: '临床参考',
  机构政策: '组织政策',
};

const SEMANTIC_TAG_OPTIONS = [
  '焦虑',
  '抑郁',
  '压力',
  '危机',
  '人际关系',
  '睡眠',
  '正念',
  'CBT',
  '运动',
  '情绪调节',
  '压力管理',
].map((value) => ({ value, label: value }));

const knowledgeTitle = (record: Record<string, any>) => {
  if (record.topic) return record.topic;
  const firstLine = String(record.preview || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^#+\s*/, '').trim())
    .find(Boolean);
  return firstLine || record.source || '未命名知识';
};

const shortPreview = (value: unknown, length = 72) => {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim();
  return normalized.length > length
    ? `${normalized.slice(0, length)}…`
    : normalized;
};

export const RagPage = () => {
  const [status, setStatus] = useState<any>(null);
  const [sources, setSources] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<Key[]>([]);
  const [documentQuery, setDocumentQuery] = useState('');
  const [documentStatus, setDocumentStatus] = useState('all');
  const [documentCategory, setDocumentCategory] = useState('all');
  const [documentPage, setDocumentPage] = useState(1);
  const [documentPageSize, setDocumentPageSize] = useState(10);
  const [maintenanceLoading, setMaintenanceLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [editingSource, setEditingSource] = useState<any>(null);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('index');
  const [uploadStep, setUploadStep] = useState(0);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<any>(null);
  const [processingPdf, setProcessingPdf] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [chunkMode, setChunkMode] = useState<'auto' | 'custom'>('auto');
  const [chunkStrategy, setChunkStrategy] = useState('auto');
  const [chunkSize, setChunkSize] = useState(500);
  const [chunkOverlap, setChunkOverlap] = useState(50);
  const [preprocessWhitespace, setPreprocessWhitespace] = useState(true);
  const [removeUrls, setRemoveUrls] = useState(false);
  const [importTags, setImportTags] = useState<string[]>([]);
  const [form] = Form.useForm();

  const governanceRows = useMemo(() => {
    const registeredIds = new Set(
      sources.map((item) => item.source_id).filter(Boolean)
    );
    const registeredTitles = new Set(
      sources.map((item) => String(item.title || '').trim().toLowerCase())
    );
    const derived = new Map<string, any>();
    documents.forEach((row) => {
      const key = row.source_id || row.source || row.citation_id;
      if (!key || registeredIds.has(key)) return;
      const category = CATEGORY_LABELS[row.category] || row.category || '未分类';
      const genericSource = ['知识库文件', '内置知识库'].includes(row.source);
      const title = genericSource
        ? `${category}知识`
        : row.topic || row.source || `${category}知识`;
      if (registeredTitles.has(String(title).toLowerCase())) return;
      const current = derived.get(key) || {
        source_id: key,
        title,
        source_type: 'rag_index',
        review_status: 'unregistered',
        chunk_count: 0,
        updated_at: row.collected_at || row.reviewed_at,
        unregistered: true,
      };
      current.chunk_count += 1;
      derived.set(key, current);
    });
    return [
      ...sources.map((item) => ({
        ...item,
        chunk_count: documents.filter(
          (row) => row.source_id === item.source_id
        ).length,
        unregistered: false,
      })),
      ...Array.from(derived.values()),
    ];
  }, [documents, sources]);

  const filteredDocuments = useMemo(() => {
    const keyword = documentQuery.trim().toLowerCase();
    return documents.filter((row) => {
      const matchesKeyword =
        !keyword ||
        [
          knowledgeTitle(row),
          row.source,
          row.preview,
          ...(row.tags || []),
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(keyword));
      const matchesStatus =
        documentStatus === 'all' || row.lifecycle_status === documentStatus;
      const matchesCategory =
        documentCategory === 'all' || row.category === documentCategory;
      return matchesKeyword && matchesStatus && matchesCategory;
    });
  }, [documentCategory, documentQuery, documentStatus, documents]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [statusResponse, sourceResponse, documentResponse] = await Promise.all([
        api.get('/api/rag/status'),
        api.get('/admin/content-sources', { params: { limit: 300 } }),
        api.get('/api/rag/documents', { params: { limit: 500 } }),
      ]);
      setStatus(statusResponse.data.data || {});
      setSources(sourceResponse.data.sources || []);
      setDocuments(documentResponse.data.documents || []);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载知识库数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const initialize = async () => {
    try {
      await api.post('/api/rag/init/knowledge-base', { overwrite: false });
      message.success('知识库初始化完成');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '初始化失败');
    }
  };

  const reset = async () => {
    try {
      await api.delete('/api/rag/reset');
      message.success('知识库已重置');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '重置失败');
    }
  };

  const resetImportWizard = () => {
    setUploadStep(0);
    setSelectedPdf(null);
    setImportPreview(null);
    setProcessingPdf(false);
    setReviewConfirmed(false);
    setChunkMode('auto');
    setChunkStrategy('auto');
    setChunkSize(500);
    setChunkOverlap(50);
    setPreprocessWhitespace(true);
    setRemoveUrls(false);
    setImportTags([]);
  };

  const startPdfPreflight = async () => {
    if (!selectedPdf) {
      message.warning('请先选择 PDF 文件');
      return;
    }
    setProcessingPdf(true);
    setUploadStep(2);
    try {
      const formData = new FormData();
      formData.append('file', selectedPdf);
      formData.append('strategy', chunkMode === 'auto' ? 'auto' : chunkStrategy);
      formData.append('chunk_size', String(chunkMode === 'auto' ? 500 : chunkSize));
      formData.append('chunk_overlap', String(chunkMode === 'auto' ? 50 : chunkOverlap));
      formData.append('preprocess_whitespace', String(preprocessWhitespace));
      formData.append('remove_urls', String(removeUrls));
      const { data } = await api.post('/api/rag/upload/pdf', formData, {
        timeout: 300000,
      });
      setImportPreview(data.data);
      if (data.data?.suggested_tags?.length) {
        setImportTags(data.data.suggested_tags);
      }
      setReviewConfirmed(false);
      message.success('OCR 与切片预览已生成，请核对');
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || 'OCR 或切片失败');
      setUploadStep(1);
    } finally {
      setProcessingPdf(false);
    }
  };

  const commitPdfImport = async () => {
    if (!importPreview?.import_id) return;
    if (!reviewConfirmed) {
      message.warning('请先确认已经核对 OCR 和切片结果');
      return;
    }
    setProcessingPdf(true);
    try {
      await api.post(`/api/rag/imports/${importPreview.import_id}/commit`, {
        reviewed: true,
        category:
          importPreview.suggested_category || 'uploaded_reference',
        tags: importTags,
        sensitivity: importPreview.suggested_sensitivity || 'internal',
      });
      message.success('已完成核对并进入待审核状态，尚未发布');
      await load();
      setActiveTab('index');
      resetImportWizard();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '确认入库失败');
    } finally {
      setProcessingPdf(false);
    }
  };

  const reviewKnowledgeRows = async (
    lifecycleStatus: 'approved' | 'rejected',
    sensitivity: 'public' | 'internal'
  ) => {
    if (!selectedDocumentIds.length) {
      message.warning('请先选择知识分块');
      return;
    }
    try {
      const { data } = await api.post('/api/rag/documents/review', {
        document_ids: selectedDocumentIds,
        lifecycle_status: lifecycleStatus,
        sensitivity,
        review_notes:
          lifecycleStatus === 'approved'
            ? `人工核对切片后发布为${sensitivity === 'public' ? '公开' : '内部'}知识`
            : '人工核对未通过',
      });
      message.success(
        lifecycleStatus === 'approved'
          ? `已发布 ${data.updated_chunks} 个知识分块`
          : `已驳回 ${data.updated_chunks} 个知识分块`
      );
      setSelectedDocumentIds([]);
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '审核操作失败');
    }
  };

  const syncKnowledgeSources = async () => {
    setMaintenanceLoading(true);
    try {
      const { data } = await api.post('/api/rag/governance/sync-sources');
      message.success(
        `来源同步完成：新增 ${data.created} 条，更新 ${data.updated} 条`
      );
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '来源同步失败');
    } finally {
      setMaintenanceLoading(false);
    }
  };

  const cleanDirtyKnowledge = async () => {
    setMaintenanceLoading(true);
    try {
      const { data } = await api.post('/api/rag/documents/clean-dirty');
      message.success(`已清理 ${data.removed} 个无内容或碎片化知识块`);
      setSelectedDocumentIds([]);
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '清理失败');
    } finally {
      setMaintenanceLoading(false);
    }
  };

  const cancelImport = async () => {
    if (importPreview?.import_id) {
      try {
        await api.delete(`/api/rag/imports/${importPreview.import_id}`);
      } catch {
        // The local preview can still be discarded after server expiry.
      }
    }
    resetImportWizard();
  };

  const submitSource = async (values: Record<string, any>) => {
    try {
      if (editingSource) {
        await api.patch(`/admin/content-sources/${editingSource.source_id}`, values);
        message.success('内容来源已更新，状态重新进入待审核');
      } else {
        await api.post('/admin/content-sources', values);
        message.success('内容来源已登记，等待超级管理员审核');
      }
      setSourceOpen(false);
      setEditingSource(null);
      form.resetFields();
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '保存内容来源失败');
    }
  };

  const reviewSource = async (source: any, reviewStatus: 'approved' | 'rejected') => {
    try {
      await api.post(`/admin/content-sources/${source.source_id}/review`, {
        review_status: reviewStatus,
        review_notes: reviewStatus === 'approved' ? '内容范围和授权信息审核通过' : '审核未通过',
      });
      message.success(reviewStatus === 'approved' ? '来源审核已通过' : '来源已驳回');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '审核失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">RAG 知识库</Typography.Title>
          <Typography.Text type="secondary">管理向量索引、内容授权、来源版本与审核状态</Typography.Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load} loading={loading}>刷新</Button>
          <Can permission="rag:write">
            <Button type="primary" onClick={initialize}>初始化</Button>
          </Can>
          <Can permission="rag:reset">
            <Popconfirm
              title="重置整个知识库？"
              description="该操作会删除当前向量索引，需重新初始化。"
              okButtonProps={{ danger: true }}
              onConfirm={reset}
            >
              <Button danger icon={<DeleteOutlined />}>重置</Button>
            </Popconfirm>
          </Can>
        </Space>
      </div>
      {error && <Alert type="error" showIcon message={error} />}

      <Card>
        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          items={[
            {
              key: 'index',
              label: '索引概览',
              children: (
                <div className="space-y-5">
                  <div className="grid gap-4 md:grid-cols-3">
                    <Card size="small">
                      <Statistic
                        title="索引状态"
                        value={(INDEX_STATUS[status?.status] || INDEX_STATUS.unknown).label}
                        valueStyle={{
                          color:
                            status?.status === '就绪'
                              ? '#15803d'
                              : status?.status === '错误'
                                ? '#dc2626'
                                : '#b45309',
                        }}
                      />
                    </Card>
                    <Card size="small">
                      <Statistic
                        title="向量分块"
                        value={status?.chunk_count ?? status?.document_count ?? 0}
                      />
                    </Card>
                    <Card size="small">
                      <div className="text-sm text-slate-500">向量模型</div>
                      <div className="mt-3 break-all text-base font-semibold text-slate-800">
                        {(status?.embedding_model || '未配置').replace(/^local:/, '')}
                      </div>
                    </Card>
                  </div>
                  <Card
                    size="small"
                    title="索引信息"
                    extra={
                      <Tag
                        color={
                          (INDEX_STATUS[status?.status] || INDEX_STATUS.unknown)
                            .color
                        }
                      >
                        {
                          (INDEX_STATUS[status?.status] || INDEX_STATUS.unknown)
                            .label
                        }
                      </Tag>
                    }
                  >
                    <Descriptions
                      column={{ xs: 1, md: 2 }}
                      bordered
                      size="small"
                      labelStyle={{ width: 150, color: '#64748b' }}
                    >
                      <Descriptions.Item label="运行状态">
                        <Tag
                          color={
                            (INDEX_STATUS[status?.status] || INDEX_STATUS.unknown)
                              .color
                          }
                        >
                          {
                            (INDEX_STATUS[status?.status] || INDEX_STATUS.unknown)
                              .label
                          }
                        </Tag>
                      </Descriptions.Item>
                      <Descriptions.Item label="索引分块">
                        <span className="font-semibold text-slate-800">
                          {status?.chunk_count ?? status?.document_count ?? 0}
                        </span>
                      </Descriptions.Item>
                      <Descriptions.Item label="向量后端">
                        {status?.vector_backend === 'text_storage'
                          ? '文本存储模式'
                          : 'ChromaDB 本地持久化'}
                      </Descriptions.Item>
                      <Descriptions.Item label="集合名称">
                        {status?.collection_name || '-'}
                      </Descriptions.Item>
                      <Descriptions.Item label="嵌入模型" span={2}>
                        <Typography.Text code copyable={Boolean(status?.embedding_model)}>
                          {status?.embedding_model || '未配置'}
                        </Typography.Text>
                      </Descriptions.Item>
                      <Descriptions.Item label="持久化目录" span={2}>
                        <Typography.Text
                          code
                          copyable={Boolean(status?.persist_directory)}
                          style={{
                            display: 'block',
                            padding: '8px 10px',
                            whiteSpace: 'pre-wrap',
                            wordBreak: 'break-all',
                            lineHeight: 1.6,
                          }}
                        >
                          {status?.persist_directory || '-'}
                        </Typography.Text>
                      </Descriptions.Item>
                    </Descriptions>
                  </Card>
                  <Card
                    size="small"
                    title={`知识库资料 (${documents.length})`}
                    style={{ display: 'none' }}
                    extra={
                      <Space wrap>
                        <Tag color="blue">全部状态</Tag>
                        <Can permission="content:review">
                          <Button
                            size="small"
                            type="primary"
                            disabled={!selectedDocumentIds.length}
                            onClick={() => reviewKnowledgeRows('approved', 'public')}
                          >
                            发布所选为公开
                          </Button>
                          <Button
                            size="small"
                            disabled={!selectedDocumentIds.length}
                            onClick={() => reviewKnowledgeRows('approved', 'internal')}
                          >
                            仅内部发布
                          </Button>
                          <Button
                            size="small"
                            danger
                            disabled={!selectedDocumentIds.length}
                            onClick={() => reviewKnowledgeRows('rejected', 'internal')}
                          >
                            驳回所选
                          </Button>
                        </Can>
                      </Space>
                    }
                  >
                    <Alert
                      type="info"
                      showIcon
                      className="!mb-3"
                      message="上传成功后立即显示"
                      description="新上传 PDF 会以待审核状态出现在下表；审核通过并设为公开后，普通用户聊天才会检索到。"
                    />
                    <Table
                      className="admin-table"
                      rowKey={(row) =>
                        row.document_id ||
                        row.citation_id ||
                        `${row.source_id}-${row.chunk_id}`
                      }
                      dataSource={documents}
                      rowSelection={{
                        selectedRowKeys: selectedDocumentIds,
                        onChange: setSelectedDocumentIds,
                        getCheckboxProps: (record: any) => ({
                          disabled: !['pending_review', 'collected'].includes(
                            record.lifecycle_status
                          ),
                        }),
                      }}
                      scroll={{ x: 1500 }}
                      pagination={{
                        pageSize: 10,
                        showSizeChanger: true,
                        pageSizeOptions: [10, 20, 50, 100],
                        showTotal: (total) => `共 ${total} 个知识分块`,
                      }}
                      columns={[
                        {
                          title: '知识资料',
                          width: 300,
                          render: (_, row) => (
                            <div>
                              <div className="font-semibold text-slate-800">
                              {knowledgeTitle(row)}
                              </div>
                              <div className="mt-1 break-all text-xs text-slate-400">
                                {row.source || row.source_id || '-'}
                              </div>
                            </div>
                          ),
                        },
                        {
                          title: '分类',
                          dataIndex: 'category',
                          width: 130,
                          render: (value) => (
                            <Tag>{CATEGORY_LABELS[value] || value || '未分类'}</Tag>
                          ),
                        },
                        {
                          title: '生命周期',
                          dataIndex: 'lifecycle_status',
                          width: 110,
                          render: (value) => {
                            const item =
                              LIFECYCLE_STATUS[value] || {
                                label: value || '未知',
                                color: 'default',
                              };
                            return <Tag color={item.color}>{item.label}</Tag>;
                          },
                        },
                        {
                          title: '可见范围',
                          dataIndex: 'sensitivity',
                          width: 110,
                          render: (value) => {
                            const item =
                              SENSITIVITY_STATUS[value] || {
                                label: value || '未知',
                                color: 'default',
                              };
                            return <Tag color={item.color}>{item.label}</Tag>;
                          },
                        },
                        {
                          title: '标签',
                          dataIndex: 'tags',
                          width: 220,
                          render: (value: string[]) =>
                            value?.length ? (
                              <Space size={[4, 4]} wrap>
                                {value.map((item) => (
                                  <Tag key={item}>{item}</Tag>
                                ))}
                              </Space>
                            ) : (
                              '-'
                            ),
                        },
                        {
                          title: '内容预览',
                          dataIndex: 'preview',
                          width: 360,
                          render: (value) => (
                            <Typography.Paragraph
                              className="!mb-0 !text-xs !text-slate-500"
                              ellipsis={{ rows: 2, tooltip: value }}
                            >
                              {value || '-'}
                            </Typography.Paragraph>
                          ),
                        },
                        {
                          title: '采集/审核时间',
                          width: 170,
                          render: (_, row) => {
                            const timestamp = row.collected_at || row.reviewed_at;
                            return timestamp
                              ? dayjs(timestamp).format('YYYY-MM-DD HH:mm')
                              : '-';
                          },
                        },
                        {
                          title: '引用 ID',
                          dataIndex: 'citation_id',
                          width: 190,
                          render: (value) =>
                            value ? (
                              <Typography.Text code copyable={{ text: value }}>
                                {value}
                              </Typography.Text>
                            ) : (
                              '-'
                            ),
                        },
                      ]}
                    />
                  </Card>
                </div>
              ),
            },
            {
              key: 'documents',
              label: `知识库资料 (${documents.length})`,
              children: (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      allowClear
                      value={documentQuery}
                      onChange={(event) => {
                        setDocumentQuery(event.target.value);
                        setDocumentPage(1);
                      }}
                      prefix={<SearchOutlined />}
                      placeholder="搜索资料名称、来源、标签或内容"
                      style={{ width: 320 }}
                    />
                    <Select
                      value={documentStatus}
                      onChange={(value) => {
                        setDocumentStatus(value);
                        setDocumentPage(1);
                      }}
                      style={{ width: 150 }}
                      options={[
                        { value: 'all', label: '全部生命周期' },
                        { value: 'pending_review', label: '待审核' },
                        { value: 'approved', label: '已发布' },
                        { value: 'rejected', label: '已驳回' },
                        { value: 'archived', label: '已归档' },
                      ]}
                    />
                    <Select
                      value={documentCategory}
                      onChange={(value) => {
                        setDocumentCategory(value);
                        setDocumentPage(1);
                      }}
                      style={{ width: 160 }}
                      options={[
                        { value: 'all', label: '全部分类' },
                        ...Array.from(
                          new Set(documents.map((item) => item.category).filter(Boolean))
                        ).map((value) => ({
                          value,
                          label: CATEGORY_LABELS[value] || value,
                        })),
                      ]}
                    />
                    <Can permission="content:review">
                      <Button
                        size="small"
                        type="primary"
                        disabled={!selectedDocumentIds.length}
                        onClick={() => reviewKnowledgeRows('approved', 'public')}
                      >
                        发布为公开
                      </Button>
                      <Button
                        size="small"
                        disabled={!selectedDocumentIds.length}
                        onClick={() => reviewKnowledgeRows('approved', 'internal')}
                      >
                        仅内部发布
                      </Button>
                      <Button
                        size="small"
                        danger
                        disabled={!selectedDocumentIds.length}
                        onClick={() => reviewKnowledgeRows('rejected', 'internal')}
                      >
                        驳回
                      </Button>
                      <Popconfirm
                        title="清理全部脏知识块？"
                        description="将删除无正文、只有符号、页码或过短的知识块。"
                        okButtonProps={{ danger: true }}
                        onConfirm={cleanDirtyKnowledge}
                      >
                        <Button
                          size="small"
                          danger
                          loading={maintenanceLoading}
                          icon={<DeleteOutlined />}
                        >
                          清理脏数据
                        </Button>
                      </Popconfirm>
                    </Can>
                  </div>
                  <Alert
                    type="info"
                    showIcon
                    message="在这里审核知识资料"
                    description="勾选待审核分块后使用上方按钮发布或驳回。已发布、已驳回和已归档分块不可再次选择。"
                  />
                  <Table
                    className="admin-table knowledge-table"
                    size="small"
                    tableLayout="fixed"
                    rowKey={(row) =>
                      row.document_id ||
                      row.citation_id ||
                      `${row.source_id}-${row.chunk_id}`
                    }
                    dataSource={filteredDocuments}
                    loading={loading}
                    rowSelection={{
                      columnWidth: 46,
                      selectedRowKeys: selectedDocumentIds,
                      onChange: setSelectedDocumentIds,
                      getCheckboxProps: (record: any) => ({
                        disabled: !['pending_review', 'collected'].includes(
                          record.lifecycle_status
                        ),
                      }),
                    }}
                    scroll={{ x: 1215 }}
                    rowClassName={(row) =>
                      `knowledge-row knowledge-row-${row.lifecycle_status || 'unknown'}`
                    }
                    pagination={{
                      current: documentPage,
                      pageSize: documentPageSize,
                      showSizeChanger: true,
                      pageSizeOptions: [10, 20, 50, 100],
                      showTotal: (total) => `共 ${total} 个知识分块`,
                      onChange: (page, pageSize) => {
                        setDocumentPage(page);
                        setDocumentPageSize(pageSize);
                      },
                    }}
                    columns={[
                      {
                        title: '知识资料',
                        width: 240,
                        render: (_, row) => (
                          <div className="min-w-0 overflow-hidden">
                            <Tooltip title={knowledgeTitle(row)} placement="topLeft">
                              <div className="truncate font-semibold text-slate-800">
                                {knowledgeTitle(row)}
                              </div>
                            </Tooltip>
                            <div className="mt-1 truncate text-xs text-slate-400">
                              {row.source || row.source_id || '-'}
                            </div>
                          </div>
                        ),
                      },
                      {
                        title: '分类与标签',
                        width: 210,
                        render: (_, row) => (
                          <Tooltip
                            title={`分类：${
                              CATEGORY_LABELS[row.category] ||
                              row.category ||
                              '未分类'
                            }；标签：${
                              (row.tags || []).join('、') || '无'
                            }`}
                          >
                            <div className="flex min-w-0 cursor-help items-center gap-1 overflow-hidden">
                              <Tag color="blue">
                                {CATEGORY_LABELS[row.category] ||
                                  row.category ||
                                  '未分类'}
                              </Tag>
                              {(row.tags || []).slice(0, 2).map((tag: string) => (
                                <Tag key={`${row.document_id}-${tag}`}>{tag}</Tag>
                              ))}
                            </div>
                          </Tooltip>
                        ),
                      },
                      {
                        title: '状态',
                        width: 140,
                        render: (_, row) => {
                          const lifecycle =
                            LIFECYCLE_STATUS[row.lifecycle_status] || {
                              label: row.lifecycle_status || '未知',
                              color: 'default',
                            };
                          const visibility =
                            SENSITIVITY_STATUS[row.sensitivity] || {
                              label: row.sensitivity || '未知',
                              color: 'default',
                            };
                          return (
                            <Space size={4} wrap={false}>
                              <Tag color={lifecycle.color}>{lifecycle.label}</Tag>
                              <Tag color={visibility.color}>{visibility.label}</Tag>
                            </Space>
                          );
                        },
                      },
                      {
                        title: '内容预览',
                        dataIndex: 'preview',
                        width: 320,
                        render: (value) => (
                          <Tooltip
                            title={
                              <div className="max-w-lg whitespace-normal break-words">
                                {value || '-'}
                              </div>
                            }
                            placement="topLeft"
                          >
                            <div className="knowledge-preview">
                              {shortPreview(value)}
                            </div>
                          </Tooltip>
                        ),
                      },
                      {
                        title: '更新时间',
                        width: 120,
                        render: (_, row) => {
                          const timestamp = row.collected_at || row.reviewed_at;
                          return (
                            <span className="block whitespace-nowrap">
                              {timestamp
                                ? dayjs(timestamp).format('MM-DD HH:mm')
                                : '-'}
                            </span>
                          );
                        },
                      },
                      {
                        title: '引用 ID',
                        dataIndex: 'citation_id',
                        width: 139,
                        render: (value) =>
                          value ? (
                            <div className="knowledge-citation">
                              <Typography.Text
                                code
                                copyable={{ text: value }}
                                ellipsis={{ tooltip: value }}
                                style={{
                                  maxWidth: 94,
                                  display: 'inline-block',
                                }}
                              >
                                {value}
                              </Typography.Text>
                            </div>
                          ) : (
                            '-'
                          ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'import',
              label: 'PDF 上传与验收',
              children: (
                <Can permission="rag:write">
                  <div className="space-y-5">
                    <Alert
                      type="info"
                      showIcon
                      message="OCR 与切片核对完成后才能入库"
                      description="PDF 先进行正文提取和本地 OCR，确认正文质量后进入切片预览。核对完成的内容只会进入待审核状态，最终发布仍需超级管理员审核。"
                    />
                    <Steps
                      current={uploadStep}
                      items={[
                        { title: '上传' },
                        { title: '分段设置' },
                        { title: 'OCR 与切核' },
                      ]}
                    />
                    {uploadStep === 0 && (
                      <Card size="small" title="第一步：选择 PDF">
                        <Upload.Dragger
                          accept=".pdf"
                          maxCount={1}
                          fileList={selectedPdf ? [{
                            uid: 'selected-pdf',
                            name: selectedPdf.name,
                            status: 'done',
                          } as any] : []}
                          beforeUpload={(file) => {
                            if (file.size > 20 * 1024 * 1024) {
                              message.error('PDF 大小不能超过 20 MB');
                              return Upload.LIST_IGNORE;
                            }
                            setSelectedPdf(file);
                            setImportPreview(null);
                            return false;
                          }}
                          onRemove={() => {
                            setSelectedPdf(null);
                            return true;
                          }}
                        >
                          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                          <p className="ant-upload-text">拖拽 PDF 到此处，或点击选择文件</p>
                          <p className="ant-upload-hint">支持扫描版 PDF，系统会自动使用本地 RapidOCR 识别正文。</p>
                        </Upload.Dragger>
                        <div className="mt-4 flex justify-end">
                          <Button
                            type="primary"
                            disabled={!selectedPdf}
                            onClick={() => setUploadStep(1)}
                          >
                            下一步
                          </Button>
                        </div>
                      </Card>
                    )}
                    {uploadStep === 1 && (
                      <div className="space-y-4">
                        <Card size="small" title="第二步：分段设置">
                          <div className="grid gap-3 md:grid-cols-2">
                            <Card
                              size="small"
                              hoverable
                              onClick={() => setChunkMode('auto')}
                              style={{
                                borderColor: chunkMode === 'auto' ? '#2563eb' : undefined,
                              }}
                            >
                              <Radio checked={chunkMode === 'auto'} onChange={() => setChunkMode('auto')}>
                                <span className="font-semibold">自动分段与清洗</span>
                              </Radio>
                              <p className="!mb-0 !mt-2 text-sm text-slate-500">
                                系统根据段落、对话、结构和句子长度自动选择分块方式。
                              </p>
                            </Card>
                            <Card
                              size="small"
                              hoverable
                              onClick={() => setChunkMode('custom')}
                              style={{
                                borderColor: chunkMode === 'custom' ? '#2563eb' : undefined,
                              }}
                            >
                              <Radio checked={chunkMode === 'custom'} onChange={() => setChunkMode('custom')}>
                                <span className="font-semibold">自定义</span>
                              </Radio>
                              <p className="!mb-0 !mt-2 text-sm text-slate-500">
                                手动指定分块策略、最大长度、重叠字符和文本清洗规则。
                              </p>
                            </Card>
                          </div>
                          {chunkMode === 'custom' && (
                            <div className="mt-5 grid gap-4 md:grid-cols-3">
                              <Form.Item label="分块策略" className="!mb-0">
                                <Select
                                  value={chunkStrategy}
                                  onChange={setChunkStrategy}
                                  options={[
                                    { value: 'recursive', label: '递归字符分段' },
                                    { value: 'sentence', label: '按句分段' },
                                    { value: 'structure', label: '结构化分段' },
                                    { value: 'dialogue', label: '对话分段' },
                                    { value: 'small_big', label: '小-大分块' },
                                    { value: 'parent_child', label: '父子分块' },
                                  ]}
                                />
                              </Form.Item>
                              <Form.Item label="分段最大长度" className="!mb-0">
                                <InputNumber
                                  min={100}
                                  max={2000}
                                  value={chunkSize}
                                  onChange={(value) => setChunkSize(Number(value || 500))}
                                  className="!w-full"
                                />
                              </Form.Item>
                              <Form.Item label="块重叠字符" className="!mb-0">
                                <InputNumber
                                  min={0}
                                  max={300}
                                  value={chunkOverlap}
                                  onChange={(value) => setChunkOverlap(Number(value || 0))}
                                  className="!w-full"
                                />
                              </Form.Item>
                            </div>
                          )}
                          <div className="mt-4 flex flex-col gap-2">
                            <Checkbox
                              checked={preprocessWhitespace}
                              onChange={(event) => setPreprocessWhitespace(event.target.checked)}
                            >
                              替换连续空格和多余换行
                            </Checkbox>
                            <Checkbox
                              checked={removeUrls}
                              onChange={(event) => setRemoveUrls(event.target.checked)}
                            >
                              删除 URL 和电子邮件地址
                            </Checkbox>
                          </div>
                        </Card>
                        <div className="flex justify-end gap-2">
                          <Button onClick={() => setUploadStep(0)}>上一步</Button>
                          <Button
                            type="primary"
                            onClick={startPdfPreflight}
                            loading={processingPdf}
                          >
                            开始 OCR 与切片
                          </Button>
                        </div>
                      </div>
                    )}
                    {uploadStep === 2 && (
                      <Card
                        size="small"
                        title="第三步：OCR 与切片核对"
                        extra={
                          importPreview?.can_commit ? (
                            <Tag color="green">质量校验通过</Tag>
                          ) : processingPdf ? (
                            <Tag color="blue">处理中</Tag>
                          ) : (
                            <Tag color="red">需要检查</Tag>
                          )
                        }
                      >
                        {processingPdf ? (
                          <div className="flex min-h-60 items-center justify-center">
                            <Spin size="large" tip="正在执行 PDF OCR、正文校验和切片…">
                              <div className="h-24 w-48" />
                            </Spin>
                          </div>
                        ) : importPreview ? (
                          <div className="space-y-4">
                            <Alert
                              type={importPreview.can_commit ? 'success' : 'error'}
                              showIcon
                              message={
                                importPreview.can_commit
                                  ? 'OCR 和切片质量校验通过'
                                  : 'OCR 或切片质量未通过'
                              }
                              description={
                                importPreview.can_commit
                                  ? '请继续人工核对下方切片内容。确认后只会进入待审核状态，不会直接发布。'
                                  : '当前内容不能入库，请检查扫描清晰度、OCR 结果或分段参数。'
                              }
                            />
                            {importPreview.warnings?.length > 0 && (
                              <Alert
                                type="warning"
                                showIcon
                                message={importPreview.warnings.join('；')}
                              />
                            )}
                            <div className="grid gap-3 md:grid-cols-4">
                              <Card size="small">
                                <Statistic title="OCR 页面" value={importPreview.ocr_quality?.pages_with_text || 0} suffix={`/ ${importPreview.ocr_quality?.page_count || 0}`} />
                              </Card>
                              <Card size="small">
                                <Statistic title="有效字符" value={importPreview.ocr_quality?.meaningful_chars || 0} />
                              </Card>
                              <Card size="small">
                                <Statistic title="切片数量" value={importPreview.chunk_quality?.chunk_count || 0} />
                              </Card>
                              <Card size="small">
                                <Statistic title="平均块长" value={importPreview.chunk_quality?.average_chars || 0} suffix="字符" />
                              </Card>
                            </div>
                            <Table
                              className="admin-table"
                              size="small"
                              rowKey="chunk_id"
                              dataSource={importPreview.chunks || []}
                              scroll={{ x: 900 }}
                              pagination={{ pageSize: 10, showSizeChanger: false }}
                              columns={[
                                { title: '序号', dataIndex: 'chunk_id', width: 70 },
                                { title: '页码', dataIndex: 'page', width: 70 },
                                { title: '字符数', dataIndex: 'char_count', width: 90 },
                                {
                                  title: '切片内容',
                                  dataIndex: 'preview',
                                  render: (value) => (
                                    <Typography.Paragraph className="!mb-0 !text-xs !text-slate-600" ellipsis={{ rows: 3, tooltip: value }}>
                                      {value}
                                    </Typography.Paragraph>
                                  ),
                                },
                              ]}
                            />
                            <Form.Item label="知识标签" className="!mb-0">
                              <Select
                                mode="multiple"
                                value={importTags}
                                onChange={setImportTags}
                                options={SEMANTIC_TAG_OPTIONS}
                                placeholder="选择情绪或主题标签"
                              />
                            </Form.Item>
                            <Checkbox
                              checked={reviewConfirmed}
                              onChange={(event) => setReviewConfirmed(event.target.checked)}
                              disabled={!importPreview.can_commit}
                            >
                              我已核对 OCR 正文和切片内容，确认进入待审核队列
                            </Checkbox>
                            <div className="flex justify-end gap-2">
                              <Button
                                onClick={() => {
                                  setUploadStep(1);
                                  setImportPreview(null);
                                  setReviewConfirmed(false);
                                }}
                              >
                                重新设置分段
                              </Button>
                              <Button onClick={cancelImport}>取消</Button>
                              <Button
                                type="primary"
                                disabled={!importPreview.can_commit || !reviewConfirmed}
                                loading={processingPdf}
                                onClick={commitPdfImport}
                              >
                                确认入库，进入待审核
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Alert type="error" showIcon message="没有可核对的 OCR 结果" />
                        )}
                      </Card>
                    )}
                  </div>
                </Can>
              ),
            },
            {
              key: 'sources',
              label: `内容来源治理 (${governanceRows.length})`,
              children: (
                <div className="space-y-4">
                  <Alert
                    type="info"
                    showIcon
                    message="知识内容必须可追溯"
                    description="记录作者、出版方、许可证、版本和复核时间。超级管理员审核通过后，来源才视为有效治理记录。"
                  />
                  <div className="flex justify-end gap-2">
                    <Can permission="content:review">
                      <Button
                        icon={<ReloadOutlined />}
                        loading={maintenanceLoading}
                        onClick={syncKnowledgeSources}
                      >
                        同步并登记全部来源
                      </Button>
                    </Can>
                    <Can permission="rag:write">
                      <Button
                        type="primary"
                        icon={<LinkOutlined />}
                        onClick={() => {
                          setEditingSource(null);
                          form.resetFields();
                          setSourceOpen(true);
                        }}
                      >
                        登记来源
                      </Button>
                    </Can>
                  </div>
                  <Table
                    className="admin-table"
                    rowKey="source_id"
                    dataSource={governanceRows}
                    scroll={{ x: 1200 }}
                    pagination={{ pageSize: 10, showSizeChanger: true }}
                    columns={[
                      {
                        title: '来源',
                        dataIndex: 'title',
                        width: 240,
                        render: (value, row) => (
                          <div>
                            <div className="font-semibold text-slate-800">{value}</div>
                            <div className="mt-1 text-xs text-slate-400">
                              {row.unregistered
                                ? `${row.source_id} · ${row.chunk_count} 个分块`
                                : row.publisher || row.author || row.source_url || row.source_id}
                            </div>
                          </div>
                        ),
                      },
                      { title: '类型', dataIndex: 'source_type', width: 130, render: (value) => <Tag>{value}</Tag> },
                      { title: '版本', dataIndex: 'version', width: 90, render: (value) => value || '-' },
                      { title: '许可证', dataIndex: 'license_name', width: 130, render: (value) => value || '-' },
                      {
                        title: '审核',
                        dataIndex: 'review_status',
                        width: 100,
                        render: (value) => {
                          const statusItem = REVIEW_STATUS[value] || { label: value, color: 'default' };
                          return <Tag color={statusItem.color}>{statusItem.label}</Tag>;
                        },
                      },
                      {
                        title: '更新时间',
                        dataIndex: 'updated_at',
                        width: 150,
                        render: (value) => value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-',
                      },
                      {
                        title: '操作',
                        fixed: 'right' as const,
                        width: 220,
                        render: (_, row) => (
                          <Space size={8}>
                            {row.unregistered ? (
                              <Can permission="rag:write">
                                <Button
                                  size="small"
                                  type="primary"
                                  icon={<LinkOutlined />}
                                  onClick={() => {
                                    setEditingSource(null);
                                    form.setFieldsValue({
                                      title: row.title,
                                      source_type: 'manual',
                                    });
                                    setSourceOpen(true);
                                  }}
                                >
                                  登记来源
                                </Button>
                              </Can>
                            ) : (
                              <>
                                <Can permission="rag:write">
                                  <Button
                                    size="small"
                                    icon={<EditOutlined />}
                                    onClick={() => {
                                      setEditingSource(row);
                                      form.setFieldsValue({
                                        ...row,
                                        expires_at: row.expires_at
                                          ? dayjs(row.expires_at).format('YYYY-MM-DD')
                                          : undefined,
                                      });
                                      setSourceOpen(true);
                                    }}
                                  />
                                </Can>
                                <Can permission="content:review">
                                  {row.review_status !== 'approved' && (
                                    <Button
                                      size="small"
                                      type="primary"
                                      icon={<CheckCircleOutlined />}
                                      onClick={() => reviewSource(row, 'approved')}
                                    >
                                      通过
                                    </Button>
                                  )}
                                  {row.review_status !== 'rejected' && (
                                    <Popconfirm title="驳回该内容来源？" onConfirm={() => reviewSource(row, 'rejected')}>
                                      <Button size="small" danger>驳回</Button>
                                    </Popconfirm>
                                  )}
                                </Can>
                              </>
                            )}
                          </Space>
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

      {/*
      <Modal
        open={sourceOpen}
        title={editingSource ? '编辑内容来源' : '登记内容来源'}
        onCancel={() => {
          setSourceOpen(false);
          setEditingSource(null);
        }}
        onOk={() => form.submit()}
        okText="保存"
        width={680}
      >
        <Form form={form} layout="vertical" onFinish={submitSource}>
          <Form.Item name="title" label="标题" rules={[{ required: true }]}>
            <Input maxLength={300} />
          </Form.Item>
          <div className="grid gap-3 md:grid-cols-2">
                              {knowledgeTitle(row)}
                            </div>
                            <div className="mt-1 truncate text-xs text-slate-400">
                              {row.source || row.source_id || '-'}
                            </div>
                          </div>
                        ),
                      },
                      {
                        title: '分类与标签',
                        width: 270,
                        render: (_, row) => (
                          <Tooltip
                            title={`分类：${
                              CATEGORY_LABELS[row.category] ||
                              row.category ||
                              '未分类'
                            }；标签：${
                              (row.tags || []).join('、') || '无'
                            }`}
                          >
                            <div className="flex min-w-0 cursor-help items-center gap-1 overflow-hidden">
                              <Tag color="blue">
                                {CATEGORY_LABELS[row.category] ||
                                  row.category ||
                                  '未分类'}
                              </Tag>
                              {(row.tags || []).slice(0, 3).map((tag: string) => (
                                <Tag key={`${row.document_id}-${tag}`}>{tag}</Tag>
                              ))}
                            </div>
                          </Tooltip>
                        ),
                      },
                      {
                        title: '状态',
                        width: 130,
                        render: (_, row) => {
                          const lifecycle =
                            LIFECYCLE_STATUS[row.lifecycle_status] || {
                              label: row.lifecycle_status || '未知',
                              color: 'default',
                            };
                          const visibility =
                            SENSITIVITY_STATUS[row.sensitivity] || {
                              label: row.sensitivity || '未知',
                              color: 'default',
                            };
                          return (
                            <Space size={4}>
                              <Tag color={lifecycle.color}>{lifecycle.label}</Tag>
                              <Tag color={visibility.color}>{visibility.label}</Tag>
                            </Space>
                          );
                        },
                      },
                      {
                        title: '内容预览',
                        dataIndex: 'preview',
                        width: 310,
                        render: (value) => (
                          <Tooltip
                            title={
                              <div className="max-w-md whitespace-normal break-words">
                                {value || '-'}
                              </div>
                            }
                            placement="topLeft"
                          >
                            <Typography.Text className="!block !cursor-help !text-xs !text-slate-500">
                              {shortPreview(value)}
                            </Typography.Text>
                          </Tooltip>
                        ),
                      },
                      {
                        title: '更新时间',
                        width: 125,
                        render: (_, row) => {
                          const timestamp = row.collected_at || row.reviewed_at;
                          return (
                            <span className="block whitespace-nowrap">
                              {timestamp
                                ? dayjs(timestamp).format('MM-DD HH:mm')
                                : '-'}
                            </span>
                          );
                        },
                      },
                      {
                        title: '引用 ID',
                        dataIndex: 'citation_id',
                        width: 145,
                        render: (value) =>
                          value ? (
                            <div
                              style={{
                                width: 120,
                                overflow: 'hidden',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Typography.Text
                                code
                                copyable={{ text: value }}
                                ellipsis={{ tooltip: value }}
                                style={{ maxWidth: 100, display: 'inline-block' }}
                              >
                                {value}
                              </Typography.Text>
                            </div>
                          ) : (
                            '-'
                          ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'import',
              label: 'PDF 上传与验收',
              children: (
                <Can permission="rag:write">
                  <div className="space-y-5">
                    <Alert
                      type="info"
                      showIcon
                      message="OCR 与切片核对完成后才能入库"
                      description="PDF 先进行正文提取和本地 OCR，确认正文质量后进入切片预览。核对完成的内容只会进入待审核状态，最终发布仍需超级管理员审核。"
                    />
                    <Steps
                      current={uploadStep}
                      items={[
                        { title: '上传' },
                        { title: '分段设置' },
                        { title: 'OCR 与切核' },
                      ]}
                    />
                    {uploadStep === 0 && (
                      <Card size="small" title="第一步：选择 PDF">
                        <Upload.Dragger
                          accept=".pdf"
                          maxCount={1}
                          fileList={selectedPdf ? [{
                            uid: 'selected-pdf',
                            name: selectedPdf.name,
                            status: 'done',
                          } as any] : []}
                          beforeUpload={(file) => {
                            if (file.size > 20 * 1024 * 1024) {
                              message.error('PDF 大小不能超过 20 MB');
                              return Upload.LIST_IGNORE;
                            }
                            setSelectedPdf(file);
                            setImportPreview(null);
                            return false;
                          }}
                          onRemove={() => {
                            setSelectedPdf(null);
                            return true;
                          }}
                        >
                          <p className="ant-upload-drag-icon"><InboxOutlined /></p>
                          <p className="ant-upload-text">拖拽 PDF 到此处，或点击选择文件</p>
                          <p className="ant-upload-hint">支持扫描版 PDF，系统会自动使用本地 RapidOCR 识别正文。</p>
                        </Upload.Dragger>
                        <div className="mt-4 flex justify-end">
                          <Button
                            type="primary"
                            disabled={!selectedPdf}
                            onClick={() => setUploadStep(1)}
                          >
                            下一步
                          </Button>
                        </div>
                      </Card>
                    )}
                    {uploadStep === 1 && (
                      <div className="space-y-4">
                        <Card size="small" title="第二步：分段设置">
                          <div className="grid gap-3 md:grid-cols-2">
                            <Card
                              size="small"
                              hoverable
                              onClick={() => setChunkMode('auto')}
                              style={{
                                borderColor: chunkMode === 'auto' ? '#2563eb' : undefined,
                              }}
                            >
                              <Radio checked={chunkMode === 'auto'} onChange={() => setChunkMode('auto')}>
                                <span className="font-semibold">自动分段与清洗</span>
                              </Radio>
                              <p className="!mb-0 !mt-2 text-sm text-slate-500">
                                系统根据段落、对话、结构和句子长度自动选择分块方式。
                              </p>
                            </Card>
                            <Card
                              size="small"
                              hoverable
                              onClick={() => setChunkMode('custom')}
                              style={{
                                borderColor: chunkMode === 'custom' ? '#2563eb' : undefined,
                              }}
                            >
                              <Radio checked={chunkMode === 'custom'} onChange={() => setChunkMode('custom')}>
                                <span className="font-semibold">自定义</span>
                              </Radio>
                              <p className="!mb-0 !mt-2 text-sm text-slate-500">
                                手动指定分块策略、最大长度、重叠字符和文本清洗规则。
                              </p>
                            </Card>
                          </div>
                          {chunkMode === 'custom' && (
                            <div className="mt-5 grid gap-4 md:grid-cols-3">
                              <Form.Item label="分块策略" className="!mb-0">
                                <Select
                                  value={chunkStrategy}
                                  onChange={setChunkStrategy}
                                  options={[
                                    { value: 'recursive', label: '递归字符分段' },
                                    { value: 'sentence', label: '按句分段' },
                                    { value: 'structure', label: '结构化分段' },
                                    { value: 'dialogue', label: '对话分段' },
                                    { value: 'small_big', label: '小-大分块' },
                                    { value: 'parent_child', label: '父子分块' },
                                  ]}
                                />
                              </Form.Item>
                              <Form.Item label="分段最大长度" className="!mb-0">
                                <InputNumber
                                  min={100}
                                  max={2000}
                                  value={chunkSize}
                                  onChange={(value) => setChunkSize(Number(value || 500))}
                                  className="!w-full"
                                />
                              </Form.Item>
                              <Form.Item label="块重叠字符" className="!mb-0">
                                <InputNumber
                                  min={0}
                                  max={300}
                                  value={chunkOverlap}
                                  onChange={(value) => setChunkOverlap(Number(value || 0))}
                                  className="!w-full"
                                />
                              </Form.Item>
                            </div>
                          )}
                          <div className="mt-4 flex flex-col gap-2">
                            <Checkbox
                              checked={preprocessWhitespace}
                              onChange={(event) => setPreprocessWhitespace(event.target.checked)}
                            >
                              替换连续空格和多余换行
                            </Checkbox>
                            <Checkbox
                              checked={removeUrls}
                              onChange={(event) => setRemoveUrls(event.target.checked)}
                            >
                              删除 URL 和电子邮件地址
                            </Checkbox>
                          </div>
                        </Card>
                        <div className="flex justify-end gap-2">
                          <Button onClick={() => setUploadStep(0)}>上一步</Button>
                          <Button
                            type="primary"
                            onClick={startPdfPreflight}
                            loading={processingPdf}
                          >
                            开始 OCR 与切片
                          </Button>
                        </div>
                      </div>
                    )}
                    {uploadStep === 2 && (
                      <Card
                        size="small"
                        title="第三步：OCR 与切片核对"
                        extra={
                          importPreview?.can_commit ? (
                            <Tag color="green">质量校验通过</Tag>
                          ) : processingPdf ? (
                            <Tag color="blue">处理中</Tag>
                          ) : (
                            <Tag color="red">需要检查</Tag>
                          )
                        }
                      >
                        {processingPdf ? (
                          <div className="flex min-h-60 items-center justify-center">
                            <Spin size="large" tip="正在执行 PDF OCR、正文校验和切片…">
                              <div className="h-24 w-48" />
                            </Spin>
                          </div>
                        ) : importPreview ? (
                          <div className="space-y-4">
                            <Alert
                              type={importPreview.can_commit ? 'success' : 'error'}
                              showIcon
                              message={
                                importPreview.can_commit
                                  ? 'OCR 和切片质量校验通过'
                                  : 'OCR 或切片质量未通过'
                              }
                              description={
                                importPreview.can_commit
                                  ? '请继续人工核对下方切片内容。确认后只会进入待审核状态，不会直接发布。'
                                  : '当前内容不能入库，请检查扫描清晰度、OCR 结果或分段参数。'
                              }
                            />
                            {importPreview.warnings?.length > 0 && (
                              <Alert
                                type="warning"
                                showIcon
                                message={importPreview.warnings.join('；')}
                              />
                            )}
                            <div className="grid gap-3 md:grid-cols-4">
                              <Card size="small">
                                <Statistic title="OCR 页面" value={importPreview.ocr_quality?.pages_with_text || 0} suffix={`/ ${importPreview.ocr_quality?.page_count || 0}`} />
                              </Card>
                              <Card size="small">
                                <Statistic title="有效字符" value={importPreview.ocr_quality?.meaningful_chars || 0} />
                              </Card>
                              <Card size="small">
                                <Statistic title="切片数量" value={importPreview.chunk_quality?.chunk_count || 0} />
                              </Card>
                              <Card size="small">
                                <Statistic title="平均块长" value={importPreview.chunk_quality?.average_chars || 0} suffix="字符" />
                              </Card>
                            </div>
                            <Table
                              className="admin-table"
                              size="small"
                              rowKey="chunk_id"
                              dataSource={importPreview.chunks || []}
                              scroll={{ x: 900 }}
                              pagination={{ pageSize: 10, showSizeChanger: false }}
                              columns={[
                                { title: '序号', dataIndex: 'chunk_id', width: 70 },
                                { title: '页码', dataIndex: 'page', width: 70 },
                                { title: '字符数', dataIndex: 'char_count', width: 90 },
                                {
                                  title: '切片内容',
                                  dataIndex: 'preview',
                                  render: (value) => (
                                    <Typography.Paragraph className="!mb-0 !text-xs !text-slate-600" ellipsis={{ rows: 3, tooltip: value }}>
                                      {value}
                                    </Typography.Paragraph>
                                  ),
                                },
                              ]}
                            />
                            <Form.Item label="知识标签" className="!mb-0">
                              <Select
                                mode="multiple"
                                value={importTags}
                                onChange={setImportTags}
                                options={SEMANTIC_TAG_OPTIONS}
                                placeholder="选择情绪或主题标签"
                              />
                            </Form.Item>
                            <Checkbox
                              checked={reviewConfirmed}
                              onChange={(event) => setReviewConfirmed(event.target.checked)}
                              disabled={!importPreview.can_commit}
                            >
                              我已核对 OCR 正文和切片内容，确认进入待审核队列
                            </Checkbox>
                            <div className="flex justify-end gap-2">
                              <Button
                                onClick={() => {
                                  setUploadStep(1);
                                  setImportPreview(null);
                                  setReviewConfirmed(false);
                                }}
                              >
                                重新设置分段
                              </Button>
                              <Button onClick={cancelImport}>取消</Button>
                              <Button
                                type="primary"
                                disabled={!importPreview.can_commit || !reviewConfirmed}
                                loading={processingPdf}
                                onClick={commitPdfImport}
                              >
                                确认入库，进入待审核
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Alert type="error" showIcon message="没有可核对的 OCR 结果" />
                        )}
                      </Card>
                    )}
                  </div>
                </Can>
              ),
            },
            {
              key: 'sources',
              label: `内容来源治理 (${governanceRows.length})`,
              children: (
                <div className="space-y-4">
                  <Alert
                    type="info"
                    showIcon
                    message="知识内容必须可追溯"
                    description="记录作者、出版方、许可证、版本和复核时间。超级管理员审核通过后，来源才视为有效治理记录。"
                  />
                  <div className="flex justify-end gap-2">
                    <Can permission="content:review">
                      <Button
                        icon={<ReloadOutlined />}
                        loading={maintenanceLoading}
                        onClick={syncKnowledgeSources}
                      >
                        同步并登记全部来源
                      </Button>
                    </Can>
                    <Can permission="rag:write">
                      <Button
                        type="primary"
                        icon={<LinkOutlined />}
                        onClick={() => {
                          setEditingSource(null);
                          form.resetFields();
                          setSourceOpen(true);
                        }}
                      >
                        登记来源
                      </Button>
                    </Can>
                  </div>
                  <Table
                    className="admin-table"
                    rowKey="source_id"
                    dataSource={governanceRows}
                    scroll={{ x: 1200 }}
                    pagination={{ pageSize: 10, showSizeChanger: true }}
                    columns={[
                      {
                        title: '来源',
                        dataIndex: 'title',
                        width: 240,
                        render: (value, row) => (
                          <div>
                            <div className="font-semibold text-slate-800">{value}</div>
                            <div className="mt-1 text-xs text-slate-400">
                              {row.unregistered
                                ? `${row.source_id} · ${row.chunk_count} 个分块`
                                : row.publisher || row.author || row.source_url || row.source_id}
                            </div>
                          </div>
                        ),
                      },
                      { title: '类型', dataIndex: 'source_type', width: 130, render: (value) => <Tag>{value}</Tag> },
                      { title: '版本', dataIndex: 'version', width: 90, render: (value) => value || '-' },
                      { title: '许可证', dataIndex: 'license_name', width: 130, render: (value) => value || '-' },
                      {
                        title: '审核',
                        dataIndex: 'review_status',
                        width: 100,
                        render: (value) => {
                          const statusItem = REVIEW_STATUS[value] || { label: value, color: 'default' };
                          return <Tag color={statusItem.color}>{statusItem.label}</Tag>;
                        },
                      },
                      {
                        title: '更新时间',
                        dataIndex: 'updated_at',
                        width: 150,
                        render: (value) => value ? dayjs(value).format('YYYY-MM-DD HH:mm') : '-',
                      },
                      {
                        title: '操作',
                        fixed: 'right' as const,
                        width: 220,
                        render: (_, row) => (
                          <Space>
                            {row.unregistered ? (
                              <Can permission="rag:write">
                                <Button
                                  size="small"
                                  type="primary"
                                  icon={<LinkOutlined />}
                                  onClick={() => {
                                    setEditingSource(null);
                                    form.setFieldsValue({
                                      title: row.title,
                                      source_type: 'manual',
                                    });
                                    setSourceOpen(true);
                                  }}
                                >
                                  登记来源
                                </Button>
                              </Can>
                            ) : (
                              <>
                                <Can permission="rag:write">
                                  <Button
                                    size="small"
                                    icon={<EditOutlined />}
                                    onClick={() => {
                                      setEditingSource(row);
                                      form.setFieldsValue({
                                        ...row,
                                        expires_at: row.expires_at
                                          ? dayjs(row.expires_at).format('YYYY-MM-DD')
                                          : undefined,
                                      });
                                      setSourceOpen(true);
                                    }}
                                  />
                                </Can>
                                <Can permission="content:review">
                                  {row.review_status !== 'approved' && (
                                    <Button
                                      size="small"
                                      type="primary"
                                      icon={<CheckCircleOutlined />}
                                      onClick={() => reviewSource(row, 'approved')}
                                    >
                                      通过
                                    </Button>
                                  )}
                                  {row.review_status !== 'rejected' && (
                                    <Popconfirm title="驳回该内容来源？" onConfirm={() => reviewSource(row, 'rejected')}>
                                      <Button size="small" danger>驳回</Button>
                                    </Popconfirm>
                                  )}
                                </Can>
                              </>
                            )}
                          </Space>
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
        open={sourceOpen}
        title={editingSource ? '编辑内容来源' : '登记内容来源'}
        onCancel={() => {
          setSourceOpen(false);
          setEditingSource(null);
        }}
        onOk={() => form.submit()}
        okText="保存"
        width={680}
      >
        <Form form={form} layout="vertical" onFinish={submitSource}>
          <Form.Item name="title" label="标题" rules={[{ required: true }]}>
            <Input maxLength={300} />
          </Form.Item>
          <div className="grid gap-3 md:grid-cols-2">
            <Form.Item name="source_type" label="类型" initialValue="manual">
              <Select options={SOURCE_TYPES} />
            </Form.Item>
            <Form.Item name="version" label="版本">
              <Input maxLength={50} />
            </Form.Item>
            <Form.Item name="author" label="作者">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="publisher" label="出版方/机构">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="license_name" label="许可证">
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item name="expires_at" label="到期日期（可选）">
              <Input type="date" />
            </Form.Item>
          </div>
          <Form.Item name="source_url" label="来源 URL">
            <Input maxLength={2000} />
          </Form.Item>
          <Form.Item name="checksum" label="内容校验值">
            <Input maxLength={128} />
          </Form.Item>
          <Form.Item name="review_notes" label="来源说明">
            <Input.TextArea rows={3} maxLength={3000} />
          </Form.Item>
        </Form>
      </Modal>
      */}
      <Modal
        open={sourceOpen}
        title={editingSource ? '编辑内容来源' : '登记内容来源'}
        onCancel={() => {
          setSourceOpen(false);
          setEditingSource(null);
        }}
        onOk={() => form.submit()}
        okText="保存"
        width={680}
      >
        <Form form={form} layout="vertical" onFinish={submitSource}>
          <Form.Item name="title" label="标题" rules={[{ required: true }]}>
            <Input maxLength={300} />
          </Form.Item>
          <div className="grid gap-3 md:grid-cols-2">
            <Form.Item name="source_type" label="类型" initialValue="manual">
              <Select options={SOURCE_TYPES} />
            </Form.Item>
            <Form.Item name="version" label="版本">
              <Input maxLength={50} />
            </Form.Item>
            <Form.Item name="author" label="作者">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="publisher" label="出版方/机构">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="license_name" label="许可证">
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item name="expires_at" label="到期日期（可选）">
              <Input type="date" />
            </Form.Item>
          </div>
          <Form.Item name="source_url" label="来源 URL">
            <Input maxLength={2000} />
          </Form.Item>
          <Form.Item name="checksum" label="内容校验值">
            <Input maxLength={128} />
          </Form.Item>
          <Form.Item name="review_notes" label="来源说明">
            <Input.TextArea rows={3} maxLength={3000} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
