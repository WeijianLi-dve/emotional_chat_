import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import {
  BatteryLow,
  Brain,
  Check,
  Pause,
  Play,
  RefreshCcw,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

const Grid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;

  @media (max-width: 720px) {
    grid-template-columns: 1fr;
  }
`;

const Card = styled.article`
  padding: 14px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 11px;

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

const Modes = styled.div`
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;

  button {
    min-height: 54px;
    padding: 9px 10px;
    display: flex;
    align-items: center;
    gap: 7px;
    color: var(--text-secondary);
    background: var(--bg-panel);
    border: 1px solid var(--border-default);
    border-radius: 8px;
    cursor: pointer;
    text-align: left;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
    transition:
      color 0.16s ease,
      background 0.16s ease,
      border-color 0.16s ease;
  }

  button svg {
    flex: 0 0 auto;
    color: var(--text-tertiary);
  }

  button.active {
    color: var(--accent-primary);
    background: var(--accent-soft);
    border-color: color-mix(
      in srgb,
      var(--accent-primary) 30%,
      var(--border-default)
    );
  }

  button.active svg {
    color: var(--accent-primary);
  }

  @media (max-width: 900px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`;

const Action = styled.button`
  min-height: 31px;
  padding: 0 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  font-weight: 650;
`;

const Recommendation = styled.div`
  padding: 12px;
  margin-top: 9px;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;

  strong {
    font-size: 12px;
  }

  p {
    margin: 5px 0 0;
    color: var(--text-secondary);
    font-size: 10px;
    line-height: 1.55;
  }
`;

const MODES = [
  { id: 'normal', label: '常规模式', icon: <Check size={14} /> },
  { id: 'tired', label: '今天有点累', icon: <BatteryLow size={14} /> },
  { id: 'low_energy', label: '今天状态不好', icon: <TrendingDown size={14} /> },
  { id: 'recovery', label: '恢复模式', icon: <RefreshCcw size={14} /> },
];

const AdaptiveCoachPanel = ({ userId }) => {
  const { message } = useAppFeedback();
  const [state, setState] = useState(null);
  const [recommendations, setRecommendations] = useState(null);
  const [plans, setPlans] = useState([]);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const [stateResult, recommendationResult, planResult] = await Promise.all([
        ChatAPI.getGrowthCoachState(),
        ChatAPI.getGrowthRecommendations(30),
        ChatAPI.getGrowthPlans(),
      ]);
      setState(stateResult);
      setRecommendations(recommendationResult);
      setPlans(planResult.plans || []);
    } catch (error) {
      message.error(error.response?.data?.detail || '加载成长教练失败。');
    }
  }, [message]);

  useEffect(() => {
    load();
  }, [load]);

  const setMode = async (mode) => {
    setBusy(mode);
    try {
      const next = await ChatAPI.updateGrowthCoachState({
        mode,
        note: '',
        resume_hours: mode === 'normal' ? 1 : 24,
      });
      setState(next);
      message.success(`已切换到${next.mode_label}。`);
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '切换教练模式失败。');
    } finally {
      setBusy('');
    }
  };

  const updatePlan = async (plan, updates, label) => {
    setBusy(plan.plan_id);
    try {
      await ChatAPI.updateGrowthPlan(plan.plan_id, updates);
      message.success(label);
      await load();
    } catch (error) {
      message.error(error.response?.data?.detail || '更新成长计划失败。');
    } finally {
      setBusy('');
    }
  };

  return (
    <div>
      <Card>
        <h3>今天适合什么强度？</h3>
        <p>
          当前模式：{state?.mode_label || '常规'}。目标倍率{' '}
          {Math.round((state?.difficulty_factor || 1) * 100)}%。
          模式到期后会自动恢复常规设置。
        </p>
        <Modes>
          {MODES.map((mode) => (
            <button
              key={mode.id}
              type="button"
              className={state?.mode === mode.id ? 'active' : ''}
              disabled={Boolean(busy)}
              onClick={() => setMode(mode.id)}
            >
              {mode.icon}
              {mode.label}
            </button>
          ))}
        </Modes>
      </Card>
      <Grid style={{ marginTop: 12 }}>
        <Card>
          <h3>自适应建议</h3>
          {(recommendations?.recommendations || []).map((item) => (
            <Recommendation key={item.category}>
              <strong>{item.title}</strong>
              <p>{item.goal}</p>
              <p>
                每周 {item.weekly_target} 次 · {item.difficulty} ·{' '}
                {item.adaptive_reason}
              </p>
            </Recommendation>
          ))}
          {recommendations?.recurrence_prevention?.length > 0 && (
            <Recommendation>
              <strong>复发预防</strong>
              {recommendations.recurrence_prevention.map((item) => (
                <p key={item}>{item}</p>
              ))}
            </Recommendation>
          )}
        </Card>
        <Card>
          <h3>计划调整</h3>
          {plans.length === 0 && <p>还没有可调整的成长计划。</p>}
          {plans.slice(0, 8).map((plan) => (
            <Recommendation key={plan.plan_id}>
              <strong>{plan.title}</strong>
              <p>
                当前每周 {plan.weekly_target} 次 · {plan.status}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                <Action
                  type="button"
                  disabled={busy === plan.plan_id}
                  onClick={() =>
                    updatePlan(
                      plan,
                      {
                        status: plan.status === 'paused' ? 'active' : 'paused',
                      },
                      plan.status === 'paused' ? '计划已恢复。' : '计划已暂停。'
                    )
                  }
                >
                  {plan.status === 'paused' ? <Play size={11} /> : <Pause size={11} />}
                  {plan.status === 'paused' ? '恢复' : '暂停'}
                </Action>
                <Action
                  type="button"
                  disabled={
                    busy === plan.plan_id || Number(plan.weekly_target) <= 1
                  }
                  onClick={() =>
                    updatePlan(
                      plan,
                      { weekly_target: Math.max(1, Number(plan.weekly_target) - 1) },
                      '计划难度已降低。'
                    )
                  }
                >
                  <TrendingDown size={11} /> 降低难度
                </Action>
              </div>
            </Recommendation>
          ))}
        </Card>
      </Grid>
      <Card style={{ marginTop: 12 }}>
        <h3>教练原则</h3>
        <p>
          <Brain size={12} /> 建议由情绪趋势、计划完成率、历史反馈和当前恢复模式共同调整。
          当状态持续下降时，优先降低目标并联系可信任的人或专业支持。
        </p>
        <p>
          <ShieldCheck size={12} /> 成长建议用于自助陪伴，不构成诊断或治疗建议。
        </p>
      </Card>
    </div>
  );
};

export default AdaptiveCoachPanel;
