import { useEffect, useRef } from 'react';
import { BarChart, PieChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { init, use } from 'echarts/core';
import type { EChartsOption } from 'echarts';
import { CanvasRenderer } from 'echarts/renderers';

use([
  BarChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
]);

type ABStats = {
  total_events?: number;
  event_type_counts?: Record<string, number>;
  group_event_counts?: Record<string, number>;
  group_user_counts?: Record<string, number>;
};

const EVENT_LABELS: Record<string, string> = {
  session_start: '进入实验',
  response_received: 'AI 回复完成',
  user_rating_submitted: '用户评分',
  conversation_interrupted: '对话中断',
  feedback_submitted: '反馈提交',
  session_end: '会话结束',
};

export const EChart = ({
  option,
  height = 260,
}: {
  option: EChartsOption;
  height?: number;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return undefined;
    const chart = init(containerRef.current, undefined, {
      renderer: 'canvas',
    });
    chart.setOption(option, { notMerge: true });
    const resize = () => chart.resize();
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(resize);
    observer?.observe(containerRef.current);
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      chart.dispose();
    };
  }, [option]);

  return <div ref={containerRef} style={{ width: '100%', height }} />;
};

export const ABStatsCharts = ({ stats }: { stats: ABStats }) => {
  const groups = Array.from(
    new Set([
      ...Object.keys(stats.group_event_counts || {}),
      ...Object.keys(stats.group_user_counts || {}),
    ])
  ).sort();
  const eventEntries = Object.entries(stats.event_type_counts || {});

  const groupOption: EChartsOption = {
    color: ['#2563eb', '#8b5cf6'],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { top: 0, right: 0, itemWidth: 12, itemHeight: 8 },
    grid: { left: 34, right: 12, top: 42, bottom: 24 },
    xAxis: {
      type: 'category',
      data: groups.map((group) => `${group} 组`),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#cbd5e1' } },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: '#eef2f7' } },
    },
    series: [
      {
        name: '事件数',
        type: 'bar',
        barMaxWidth: 34,
        itemStyle: { borderRadius: [6, 6, 0, 0] },
        data: groups.map((group) => stats.group_event_counts?.[group] || 0),
      },
      {
        name: '用户数',
        type: 'bar',
        barMaxWidth: 34,
        itemStyle: { borderRadius: [6, 6, 0, 0] },
        data: groups.map((group) => stats.group_user_counts?.[group] || 0),
      },
    ],
  };

  const eventOption: EChartsOption = {
    color: ['#2563eb', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444'],
    tooltip: { trigger: 'item', formatter: '{b}<br/>{c} 条（{d}%）' },
    legend: {
      bottom: 0,
      left: 'center',
      itemWidth: 10,
      itemHeight: 8,
      textStyle: { fontSize: 11 },
    },
    series: [
      {
        name: '事件构成',
        type: 'pie',
        radius: ['42%', '68%'],
        center: ['50%', '43%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderColor: '#fff',
          borderWidth: 2,
          borderRadius: 5,
        },
        label: {
          formatter: '{b}\n{c} 条',
          fontSize: 11,
        },
        data: eventEntries.map(([event, count]) => ({
          name: EVENT_LABELS[event] || event,
          value: count,
        })),
      },
    ],
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-1 text-sm font-semibold text-slate-800">
          各组规模对比
        </div>
        <div className="mb-2 text-xs text-slate-400">
          蓝色为事件数，紫色为去重用户数
        </div>
        <EChart option={groupOption} />
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-1 text-sm font-semibold text-slate-800">
          事件类型构成
        </div>
        <div className="mb-2 text-xs text-slate-400">
          查看当前 {stats.total_events || 0} 个事件分别由什么行为产生
        </div>
        <EChart option={eventOption} />
      </div>
    </div>
  );
};
