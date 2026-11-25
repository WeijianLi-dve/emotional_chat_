import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Card,
  Col,
  Progress,
  Row,
  Segmented,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import {
  DollarOutlined,
  FunnelPlotOutlined,
  SafetyCertificateOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '../api/client';

interface InsightData {
  emotion_trends: {
    series: Array<{ date: string; count: number; average_intensity: number }>;
    distribution: Array<{ emotion: string; count: number }>;
  };
  funnel: Array<{ key: string; label: string; count: number }>;
  risk_heatmap: {
    dates: string[];
    cells: Array<{
      date: string;
      hours: number[];
      total: number;
      critical: number;
    }>;
    total_events: number;
    critical_events: number;
  };
  model_cost: {
    series: Array<{ date: string; cost: number; tokens: number }>;
    by_model: Array<{ model: string; calls: number; cost: number }>;
    totals: {
      calls: number;
      input_tokens: number;
      output_tokens: number;
      estimated_cost: number;
    };
  };
}

const EMOTION_NAMES: Record<string, string> = {
  joy: '开心',
  happy: '开心',
  calm: '平静',
  neutral: '平静',
  sadness: '低落',
  sad: '低落',
  anxiety: '焦虑',
  anxious: '焦虑',
  fear: '紧张',
  anger: '生气',
  surprise: '惊讶',
};

const emotionName = (value: string) => EMOTION_NAMES[value] || value;

const TrendChart = ({
  values,
}: {
  values: Array<{ date: string; count: number; average_intensity: number }>;
}) => {
  const chart = useMemo(() => {
    const width = 900;
    const height = 220;
    const padding = 24;
    const maxCount = Math.max(1, ...values.map((item) => item.count));
    const points = values.map((item, index) => {
      const x =
        values.length <= 1
          ? padding
          : padding + (index / (values.length - 1)) * (width - padding * 2);
      const y =
        height -
        padding -
        (item.count / maxCount) * (height - padding * 2);
      return { x, y, ...item };
    });
    const line = points.map((point) => `${point.x},${point.y}`).join(' ');
    const area =
      points.length > 0
        ? `${padding},${height - padding} ${line} ${
            width - padding
          },${height - padding}`
        : '';
    return { width, height, points, line, area, maxCount };
  }, [values]);

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${chart.width} ${chart.height}`}
        className="min-w-[700px] w-full"
        role="img"
        aria-label="用户情绪趋势图"
      >
        <defs>
          <linearGradient id="emotionArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <line
            key={ratio}
            x1="24"
            y1={chart.height - 24 - ratio * (chart.height - 48)}
            x2={chart.width - 24}
            y2={chart.height - 24 - ratio * (chart.height - 48)}
            stroke="#edf1f7"
            strokeWidth="1"
          />
        ))}
        {chart.area && <polygon points={chart.area} fill="url(#emotionArea)" />}
        {chart.line && (
          <polyline
            points={chart.line}
            fill="none"
            stroke="#2563eb"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {chart.points
          .filter((_, index) => index % Math.max(1, Math.floor(chart.points.length / 8)) === 0)
          .map((point) => (
            <g key={point.date}>
              <circle cx={point.x} cy={point.y} r="3.5" fill="#fff" stroke="#2563eb" strokeWidth="2" />
              <text
                x={point.x}
                y={chart.height - 5}
                textAnchor="middle"
                fill="#98a2b3"
                fontSize="10"
              >
                {dayjs(point.date).format('MM-DD')}
              </text>
            </g>
          ))}
        <text x="24" y="14" fontSize="10" fill="#98a2b3">
          最高 {chart.maxCount} 条
        </text>
      </svg>
    </div>
  );
};

const CostChart = ({
  values,
}: {
  values: Array<{ date: string; cost: number; tokens: number }>;
}) => {
  const max = Math.max(0.000001, ...values.map((item) => item.cost));
  return (
    <div className="flex h-48 items-end gap-1 overflow-x-auto pt-5">
      {values.map((item) => (
        <div key={item.date} className="flex min-w-[10px] flex-1 flex-col items-center gap-2">
          <div
            className="w-full max-w-8 rounded-t-md bg-gradient-to-t from-blue-600 to-sky-400 transition-all"
            style={{ height: `${Math.max(4, (item.cost / max) * 145)}px` }}
            title={`${item.date}: ¥${item.cost.toFixed(6)} / ${item.tokens} tokens`}
          />
          {values.length <= 14 && (
            <span className="whitespace-nowrap text-[9px] text-slate-400">
              {dayjs(item.date).format('MM-DD')}
            </span>
          )}
        </div>
      ))}
    </div>
  );
};

export const InsightsPage = () => {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<InsightData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get<InsightData>('/admin/insights/overview', { params: { days } })
      .then((response) => {
        setData(response.data);
        setError('');
      })
      .catch((err) => {
        setError(err.response?.data?.detail || '加载数据洞察失败');
      });
  }, [days]);

  const funnelMax = Math.max(1, ...(data?.funnel.map((item) => item.count) || [1]));
  const riskMax = Math.max(
    1,
    ...(data?.risk_heatmap.cells.flatMap((item) => item.hours) || [1])
  );
  const feedbackRate =
    data?.funnel?.length && data.funnel[0].count
      ? (data.funnel[3].count / data.funnel[0].count) * 100
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Typography.Title level={2} className="!mb-1 !text-2xl">
            数据洞察
          </Typography.Title>
          <Typography.Text type="secondary">
            情绪趋势、用户转化、危机分布与模型成本
          </Typography.Text>
        </div>
        <Segmented
          value={days}
          onChange={(value) => setDays(Number(value))}
          options={[
            { label: '近 7 天', value: 7 },
            { label: '近 30 天', value: 30 },
            { label: '近 90 天', value: 90 },
          ]}
        />
      </div>

      {error && <Alert type="error" showIcon message={error} />}

      <Row gutter={[16, 16]}>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="情绪分析记录"
              value={data?.emotion_trends.series.reduce((sum, item) => sum + item.count, 0) || 0}
              prefix={<ThunderboltOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="反馈转化率"
              value={feedbackRate}
              precision={1}
              suffix="%"
              prefix={<FunnelPlotOutlined />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="7 天危机事件"
              value={data?.risk_heatmap.total_events || 0}
              prefix={<SafetyCertificateOutlined />}
              valueStyle={{ color: data?.risk_heatmap.critical_events ? '#dc2626' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} xl={6}>
          <Card>
            <Statistic
              title="模型估算成本"
              value={data?.model_cost.totals.estimated_cost || 0}
              precision={4}
              prefix={<DollarOutlined />}
              suffix="CNY"
            />
          </Card>
        </Col>
      </Row>

      <div className="grid gap-5 xl:grid-cols-[1.45fr_.85fr]">
        <Card title="用户情绪趋势" extra={<Tag color="blue">按日聚合</Tag>}>
          <TrendChart values={data?.emotion_trends.series || []} />
        </Card>
        <Card title="情绪分布">
          <div className="space-y-4">
            {(data?.emotion_trends.distribution || []).slice(0, 8).map((item) => (
              <div key={item.emotion}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span>{emotionName(item.emotion)}</span>
                  <strong>{item.count}</strong>
                </div>
                <Progress
                  percent={Math.round(
                    (item.count /
                      Math.max(1, data?.emotion_trends.distribution[0]?.count || 1)) *
                      100
                  )}
                  showInfo={false}
                  strokeColor="#60a5fa"
                />
              </div>
            ))}
            {!data?.emotion_trends.distribution.length && (
              <div className="py-16 text-center text-sm text-slate-400">暂无可分析情绪数据</div>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="运营漏斗">
          <div className="space-y-3">
            {(data?.funnel || []).map((item, index) => {
              const previous = index === 0 ? item.count : data?.funnel[index - 1]?.count || 0;
              const conversion = previous ? (item.count / previous) * 100 : 0;
              return (
                <div key={item.key}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-700">
                      {index + 1}. {item.label}
                    </span>
                    <Space size={8}>
                      <strong>{item.count}</strong>
                      {index > 0 && <span className="text-xs text-slate-400">{conversion.toFixed(1)}%</span>}
                    </Space>
                  </div>
                  <div className="h-7 overflow-hidden rounded-lg bg-slate-100">
                    <div
                      className="h-full rounded-lg bg-gradient-to-r from-blue-600 to-sky-400"
                      style={{ width: `${Math.max(4, (item.count / funnelMax) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card
          title="风险热力图"
          extra={
            <Tag color={data?.risk_heatmap.critical_events ? 'red' : 'green'}>
              高危 {data?.risk_heatmap.critical_events || 0}
            </Tag>
          }
        >
          <div className="overflow-x-auto">
            <div className="min-w-[650px]">
              <div
                className="mb-2 ml-16 grid gap-1"
                style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
              >
                {Array.from({ length: 24 }, (_, hour) => (
                  <span key={hour} className="text-center text-[8px] text-slate-400">
                    {hour % 3 === 0 ? hour : ''}
                  </span>
                ))}
              </div>
              {(data?.risk_heatmap.cells || []).map((row) => (
                <div key={row.date} className="mb-1 flex items-center gap-2">
                  <span className="w-14 text-[10px] text-slate-500">
                    {dayjs(row.date).format('MM-DD')}
                  </span>
                  <div
                    className="grid flex-1 gap-1"
                    style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
                  >
                    {row.hours.map((count, hour) => (
                      <span
                        key={hour}
                        className="h-5 rounded-[3px] border border-white"
                        style={{
                          backgroundColor:
                            count === 0
                              ? '#f1f5f9'
                              : `rgba(220, 38, 38, ${0.16 + (count / riskMax) * 0.78})`,
                        }}
                        title={`${row.date} ${String(hour).padStart(2, '0')}:00 · ${count} 个事件`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 flex items-center justify-end gap-2 text-[10px] text-slate-400">
            低
            {[0.12, 0.28, 0.45, 0.66, 0.88].map((opacity) => (
              <span
                key={opacity}
                className="h-3 w-5 rounded-sm"
                style={{ backgroundColor: `rgba(220,38,38,${opacity})` }}
              />
            ))}
            高
          </div>
        </Card>
      </div>

      <Card
        title="模型成本看板"
        extra={
          <Space>
            <Tag>{data?.model_cost.totals.calls || 0} 次调用</Tag>
            <Tag>
              {(data?.model_cost.totals.input_tokens || 0) +
                (data?.model_cost.totals.output_tokens || 0)}{' '}
              tokens
            </Tag>
          </Space>
        }
      >
        <CostChart values={data?.model_cost.series || []} />
        <Table
          className="admin-table mt-4"
          rowKey="model"
          size="small"
          pagination={false}
          dataSource={data?.model_cost.by_model || []}
          columns={[
            { title: '模型', dataIndex: 'model' },
            { title: '调用次数', dataIndex: 'calls', width: 120 },
            {
              title: '估算成本',
              dataIndex: 'cost',
              width: 160,
              render: (value: number) => `¥ ${Number(value).toFixed(6)}`,
            },
          ]}
        />
      </Card>
    </div>
  );
};
