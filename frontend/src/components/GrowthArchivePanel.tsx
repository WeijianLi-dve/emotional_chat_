import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import {
  Check,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';
import { DateField, SelectMenu } from './FormControls';

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 5px;
  margin-bottom: 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  button {
    height: 30px;
    padding: 0 11px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--text-secondary);
    background: transparent;
    border: 1px solid transparent;
    border-radius: 7px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
    transition:
      color 0.16s ease,
      background 0.16s ease,
      border-color 0.16s ease;
  }

  button:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  button.active {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-color: color-mix(
      in srgb,
      var(--accent-primary) 20%,
      var(--border-default)
    );
  }

  button:last-child {
    margin-left: auto;
    color: var(--text-primary);
    background: var(--bg-panel);
    border-color: var(--border-default);
  }

  @media (max-width: 560px) {
    button:last-child {
      width: 100%;
      margin-left: 0;
      justify-content: center;
    }
  }
`;

const Stats = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 9px;
  margin-bottom: 14px;

  @media (max-width: 680px) {
    grid-template-columns: repeat(2, 1fr);
  }
`;

const Stat = styled.div`
  padding: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 11px;

  span {
    color: var(--text-tertiary);
    font-size: 9px;
  }

  strong {
    display: block;
    margin-top: 4px;
    font-size: 18px;
  }
`;

const Card = styled.article`
  padding: 15px;
  margin-bottom: 11px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 13px;

  h3 {
    margin: 0 0 8px;
    font-size: 14px;
  }

  p {
    margin: 6px 0 0;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.6;
  }
`;

const Period = styled.div`
  display: grid;
  grid-template-columns: 78px minmax(0, 1fr) 120px;
  gap: 9px;
  align-items: center;
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 10px;
`;

const Track = styled.div`
  height: 7px;
  overflow: hidden;
  background: var(--border-default);
  border-radius: 999px;

  div {
    width: ${(props) => `${Math.max(0, props.$value || 0)}%`};
    height: 100%;
    background: var(--accent-primary);
  }
`;

const EventForm = styled.div`
  display: grid;
  gap: 8px;
  padding: 13px;
  margin-bottom: 12px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 12px;

  input,
  textarea {
    width: 100%;
    padding: 8px 9px;
    color: var(--text-primary);
    background: var(--bg-subtle);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    font: inherit;
    font-size: 11px;
    resize: vertical;
  }

  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
`;

const Event = styled.div`
  display: grid;
  grid-template-columns: 75px minmax(0, 1fr) auto;
  gap: 10px;
  padding: 11px;
  margin-top: 8px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;

  .date {
    color: var(--text-tertiary);
    font-size: 10px;
  }

  strong {
    font-size: 12px;
  }
`;

const SmallButton = styled.button`
  min-height: 28px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 7px;
  cursor: pointer;
  font: inherit;
  font-size: 9px;
  font-weight: 650;
`;

const EVENT_TYPES = [
  { value: 'event', label: '普通事件' },
  { value: 'sleep', label: '睡眠' },
  { value: 'exercise', label: '运动' },
  { value: 'social', label: '社交' },
  { value: 'work', label: '工作压力' },
  { value: 'mood', label: '情绪' },
  { value: 'milestone', label: '里程碑' },
];

const PERIOD_OPTIONS = [
  ['week', '周报'],
  ['month', '月报'],
  ['quarter', '季度'],
  ['year', '年度'],
];

const GrowthArchivePanel = ({ userId }) => {
  const { message, confirm } = useAppFeedback();
  const [granularity, setGranularity] = useState('month');
  const [archive, setArchive] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState('event');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [tags, setTags] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      setArchive(await ChatAPI.getGrowthArchive(granularity, 8));
    } catch (error) {
      message.error(error.response?.data?.detail || '加载长期成长档案失败。');
    } finally {
      setLoading(false);
    }
  }, [granularity, message, userId]);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setEventType('event');
    setEventDate(new Date().toISOString().slice(0, 10));
    setTags('');
    setShowForm(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    const payload = {
      title,
      description,
      event_type: eventType,
      event_date: eventDate,
      tags: tags
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    };
    try {
      if (editingId) {
        await ChatAPI.updateGrowthTimelineEvent(editingId, payload);
        message.success('成长事件已更新。');
      } else {
        await ChatAPI.createGrowthTimelineEvent(payload);
        message.success('成长事件已添加。');
      }
      resetForm();
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '保存成长事件失败。');
    }
  };

  const edit = (item) => {
    setEditingId(item.event_id);
    setTitle(item.title);
    setDescription(item.description || '');
    setEventType(item.event_type || 'event');
    setEventDate((item.event_date || '').slice(0, 10));
    setTags((item.tags || []).join(', '));
    setShowForm(true);
  };

  const remove = async (eventId) => {
    const accepted = await confirm({
      title: '删除这条成长事件？',
      content: '删除后，该事件会从你的成长时间线中移除，且无法恢复。',
      okText: '删除事件',
      danger: true,
    });
    if (!accepted) return;
    await ChatAPI.deleteGrowthTimelineEvent(eventId);
    message.success('成长事件已删除。');
    await load();
  };

  const periods = archive?.periods || [];
  const latest = periods[periods.length - 1];
  const maxRecords = Math.max(1, ...periods.map((item) => item.records || 0));
  return (
    <div aria-busy={loading}>
      <Toolbar>
        {PERIOD_OPTIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={granularity === value ? 'active' : ''}
            onClick={() => setGranularity(value)}
          >
            {label}
          </button>
        ))}
        <button type="button" onClick={() => setShowForm(true)}>
          <Plus size={11} /> 添加重要事件
        </button>
      </Toolbar>
      <Stats>
        <Stat><span>当前周期</span><strong>{latest?.period || '—'}</strong></Stat>
        <Stat><span>记录数</span><strong>{latest?.records || 0}</strong></Stat>
        <Stat><span>平均强度</span><strong>{latest?.average_intensity || 0}/10</strong></Stat>
        <Stat><span>状态</span><strong>{latest?.trend || 'baseline'}</strong></Stat>
      </Stats>
      {showForm && (
        <EventForm as="form" onSubmit={submit}>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="重要事件标题"
            required
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="发生了什么？它对你的情绪或成长有什么影响？"
            rows={3}
          />
          <div className="grid">
            <SelectMenu
              compact
              value={eventType}
              onChange={setEventType}
              options={EVENT_TYPES}
            />
            <DateField value={eventDate} onChange={setEventDate} />
          </div>
          <input
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="标签，用逗号分隔"
          />
          <div style={{ display: 'flex', gap: 7 }}>
            <SmallButton type="submit"><Check size={11} /> 保存</SmallButton>
            <SmallButton type="button" onClick={resetForm}><X size={11} /> 取消</SmallButton>
          </div>
        </EventForm>
      )}
      <Card>
        <h3>周期变化</h3>
        {periods.map((period) => (
          <Period key={period.period}>
            <span>{period.period}</span>
            <Track $value={(period.records / maxRecords) * 100}><div /></Track>
            <span>{period.records} 条 · {period.trend}</span>
          </Period>
        ))}
        <p>{archive?.summary || '继续记录后生成长期成长档案。'}</p>
      </Card>
      <Card>
        <h3>主题变化</h3>
        <p>
          {Object.keys(archive?.aggregated_themes || {}).length
            ? Object.entries(archive.aggregated_themes)
                .map(([theme, count]) => `${theme} ${count}`)
                .join(' · ')
            : '暂无足够的睡眠、运动、社交或工作主题记录。'}
        </p>
      </Card>
      <Card>
        <h3>重要事件时间线</h3>
        {(archive?.timeline_events || []).length === 0 && (
          <p>还没有手动补充的重要事件。</p>
        )}
        {(archive?.timeline_events || []).map((item) => (
          <Event key={item.event_id}>
            <span className="date">
              {item.event_date
                ? new Date(item.event_date).toLocaleDateString()
                : '未设置'}
            </span>
            <div>
              <strong>{item.title}</strong>
              {item.description && <p>{item.description}</p>}
              {item.tags?.length > 0 && (
                <p>{item.tags.map((tag) => `#${tag}`).join(' ')}</p>
              )}
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <SmallButton type="button" onClick={() => edit(item)}><Edit3 size={10} /></SmallButton>
              <SmallButton type="button" onClick={() => remove(item.event_id)}><Trash2 size={10} /></SmallButton>
            </div>
          </Event>
        ))}
      </Card>
      <Card>
        <h3>阶段回顾</h3>
        {(archive?.reviews || []).length === 0 ? (
          <p>当前周期还没有阶段回顾。</p>
        ) : (
          archive.reviews.map((review) => (
            <div key={review.review_id} style={{ marginTop: 10 }}>
              <strong>{review.summary || '阶段回顾'}</strong>
              <p>{review.highlights}</p>
              <p>下一步：{review.next_focus || '—'}</p>
            </div>
          ))
        )}
      </Card>
    </div>
  );
};

export default GrowthArchivePanel;
