import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  InputNumber,
  Row,
  Space,
  Statistic,
  Typography,
  message,
} from 'antd';
import { ClearOutlined, ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import { api } from '../api/client';
import { Can } from '../auth/AuthContext';

export const SystemPage = () => {
  const [health, setHealth] = useState<any>(null);
  const [metrics, setMetrics] = useState<any>(null);
  const [system, setSystem] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);
  const [maintenance, setMaintenance] = useState<any>(null);
  const [ttl, setTtl] = useState<number>(3600);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [healthResponse, metricsResponse, systemResponse, overviewResponse, maintenanceResponse] = await Promise.all([
        api.get('/health'),
        api.get('/performance/metrics'),
        api.get('/performance/system/info'),
        api.get('/admin/overview'),
        api.get('/admin/memory-maintenance/status'),
      ]);
      setHealth(healthResponse.data);
      setMetrics(metricsResponse.data);
      setSystem(systemResponse.data);
      setOverview(overviewResponse.data);
      setMaintenance(maintenanceResponse.data);
      setTtl(metricsResponse.data?.cache?.cache_ttl || metricsResponse.data?.cache?.cache_ttl || 3600);
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      setError(requestError.response?.data?.detail || '加载系统状态失败');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const clearCache = async () => {
    try {
      await api.post('/performance/cache/clear');
      message.success('缓存已清理');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '清理失败');
    }
  };

  const saveTtl = async () => {
    try {
      await api.post('/performance/optimization/config', { cache_ttl: ttl });
      message.success('性能配置已更新');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '配置更新失败');
    }
  };

  const runMemoryMaintenance = async () => {
    try {
      const { data } = await api.post('/admin/memory-maintenance/run', {
        user_id: null,
        dry_run: false,
      });
      setMaintenance(data);
      message.success('记忆维护任务已完成');
      await load();
    } catch (err) {
      const requestError = err as { response?: { data?: { detail?: string } } };
      message.error(requestError.response?.data?.detail || '记忆维护失败');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">系统运行</Typography.Title>
          <Typography.Text type="secondary">健康检查、缓存、进程与模型用量</Typography.Text>
        </div>
        <Space>
          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
          <Can permission="cache:manage">
            <Button danger icon={<ClearOutlined />} onClick={clearCache}>清空缓存</Button>
          </Can>
        </Space>
      </div>
      {error && <Alert type="error" showIcon message={error} />}
      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}><Card><Statistic title="API 状态" value={health?.status || 'unknown'} /></Card></Col>
        <Col xs={24} md={8}><Card><Statistic title="数据库" value={health?.database || 'unknown'} /></Card></Col>
        <Col xs={24} md={8}><Card><Statistic title="24h 模型成本" value={overview?.model_usage_24h?.estimated_cost || 0} precision={4} prefix="¥" /></Card></Col>
      </Row>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="运行指标">
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="缓存后端">{metrics?.cache_backend || '-'}</Descriptions.Item>
            <Descriptions.Item label="活跃流">{metrics?.active_streams ?? '-'}</Descriptions.Item>
            <Descriptions.Item label="进程 PID">{system?.process?.pid || '-'}</Descriptions.Item>
            <Descriptions.Item label="线程数">{system?.process?.threads || '-'}</Descriptions.Item>
            <Descriptions.Item label="运行平台">{system?.platform || '-'}</Descriptions.Item>
          </Descriptions>
        </Card>
        <Card title={<span><SettingOutlined className="mr-2" />性能配置</span>}>
          <Can permission="system:configure" fallback={<Alert type="info" showIcon message="只有超级管理员可修改性能配置。" />}>
            <div className="space-y-4">
              <div>
                <div className="mb-2 text-sm text-slate-600">缓存 TTL（秒）</div>
                <InputNumber min={0} max={86400} value={ttl} onChange={(value) => setTtl(Number(value || 0))} className="!w-full" />
              </div>
              <Button type="primary" onClick={saveTtl}>保存配置</Button>
            </div>
          </Can>
        </Card>
      </div>
      <Card title="模型用量">
        <div className="grid gap-4 sm:grid-cols-3">
          <Statistic title="24h 调用" value={overview?.model_usage_24h?.calls || 0} />
          <Statistic title="输入 tokens" value={overview?.model_usage_24h?.input_tokens || 0} />
          <Statistic title="输出 tokens" value={overview?.model_usage_24h?.output_tokens || 0} />
        </div>
      </Card>
      <Card
        title="记忆后台维护"
        extra={
          <Can permission="system:configure">
            <Button onClick={runMemoryMaintenance}>立即运行维护</Button>
          </Can>
        }
      >
        <Alert
          type="info"
          showIcon
          message="维护任务会自动清理过期向量、合并安全重复项并衰减旧记忆重要度。"
          className="mb-4"
        />
        <div className="grid gap-4 sm:grid-cols-4">
          <Statistic title="扫描记忆" value={maintenance?.scanned || 0} />
          <Statistic title="清理过期向量" value={maintenance?.expired_vectors_removed || 0} />
          <Statistic title="合并重复记忆" value={maintenance?.duplicates_merged || 0} />
          <Statistic title="重要度衰减" value={maintenance?.importance_decayed || 0} />
        </div>
      </Card>
    </div>
  );
};
