import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import styled from 'styled-components';
import { FlaskConical, Loader2, Trash2, X } from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  z-index: 1600;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.5);
  backdrop-filter: blur(5px);
`;

const Panel = styled(motion.div)`
  width: min(860px, 100%);
  max-height: calc(100vh - 40px);
  overflow-y: auto;
  border: 1px solid var(--border-default);
  border-radius: 18px;
  background: var(--bg-panel);
  color: var(--text-primary);
  box-shadow: var(--shadow-float);
`;

const Header = styled.div`
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 24px;
  border-bottom: 1px solid var(--border-default);
  background: var(--bg-panel);
`;

const Title = styled.h2`
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 17px;
`;

const Body = styled.div`
  padding: 20px 24px 28px;
`;

const FormGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  padding: 15px;
  margin-bottom: 20px;
  border: 1px solid var(--border-default);
  border-radius: 12px;
  background: var(--bg-subtle);
`;

const Input = styled.input`
  width: 100%;
  height: 38px;
  padding: 0 11px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--bg-panel);
  color: var(--text-primary);
  font: inherit;
  font-size: 13px;
`;

const TextArea = styled.textarea`
  min-height: 74px;
  padding: 10px 11px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--bg-panel);
  color: var(--text-primary);
  font: inherit;
  font-size: 13px;
  resize: vertical;
`;

const Button = styled.button`
  height: 38px;
  padding: 0 14px;
  border: 0;
  border-radius: 8px;
  background: var(--accent-primary);
  color: white;
  font: inherit;
  font-weight: 650;
  cursor: pointer;

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
`;

const ExperimentList = styled.div`
  display: grid;
  gap: 9px;
`;

const ExperimentCard = styled.div`
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--border-default);
  border-radius: 11px;
`;

const ExperimentName = styled.div`
  font-size: 13px;
  font-weight: 700;
`;

const ExperimentMeta = styled.div`
  margin-top: 5px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
`;

const SmallButton = styled.button`
  width: 32px;
  height: 32px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: transparent;
  color: var(--text-tertiary);
  cursor: pointer;

  &:hover {
    color: var(--danger);
    border-color: var(--danger);
  }
`;

const Empty = styled.div`
  padding: 32px;
  text-align: center;
  color: var(--text-tertiary);
`;

const ABTestingPanel = ({ isOpen, onClose }) => {
  const { message } = useAppFeedback();
  const [experiments, setExperiments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    experiment_id: '',
    name: '',
    promptA: '回答保持简洁。',
    promptB: '先表达共情，再给一个具体步骤。',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setExperiments(await ChatAPI.getABExperiments());
    } catch (error) {
      message.error(error.response?.data?.detail || '加载 A/B 实验失败。');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  const create = async () => {
    if (!form.experiment_id.trim() || !form.name.trim()) return;
    setCreating(true);
    try {
      await ChatAPI.createABExperiment({
        experiment_id: form.experiment_id.trim(),
        name: form.name.trim(),
        description: '由管理端创建的 Prompt A/B 实验',
        groups: ['A', 'B'],
        weights: [0.5, 0.5],
        start_date: new Date().toISOString(),
        enabled: true,
        metadata: {
          prompt_variants: {
            A: form.promptA,
            B: form.promptB,
          },
        },
      });
      setForm({
        experiment_id: '',
        name: '',
        promptA: '回答保持简洁。',
        promptB: '先表达共情，再给一个具体步骤。',
      });
      await load();
      message.success('A/B 实验已创建。');
    } catch (error) {
      message.error(error.response?.data?.detail || '创建实验失败。');
    } finally {
      setCreating(false);
    }
  };

  const disable = async (experimentId) => {
    try {
      await ChatAPI.disableABExperiment(experimentId);
      await load();
      message.success('实验已停用。');
    } catch (error) {
      message.error(error.response?.data?.detail || '停用实验失败。');
    }
  };

  if (!isOpen) return null;

  return (
    <Overlay initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
      <Panel onMouseDown={(event) => event.stopPropagation()}>
        <Header>
          <Title><FlaskConical size={18} /> A/B 实验管理</Title>
          <SmallButton type="button" onClick={onClose}><X size={16} /></SmallButton>
        </Header>
        <Body>
          <FormGrid>
            <Input placeholder="experiment_id" value={form.experiment_id} onChange={(e) => setForm({ ...form, experiment_id: e.target.value })} />
            <Input placeholder="实验名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TextArea placeholder="A 组 Prompt" value={form.promptA} onChange={(e) => setForm({ ...form, promptA: e.target.value })} />
            <TextArea placeholder="B 组 Prompt" value={form.promptB} onChange={(e) => setForm({ ...form, promptB: e.target.value })} />
            <Button type="button" disabled={creating} onClick={create}>
              {creating ? '创建中…' : '创建实验'}
            </Button>
          </FormGrid>
          {loading ? (
            <Empty><Loader2 className="spinner" size={18} /> 加载中…</Empty>
          ) : experiments.length === 0 ? (
            <Empty>暂无实验</Empty>
          ) : (
            <ExperimentList>
              {experiments.map((experiment) => (
                <ExperimentCard key={experiment.experiment_id}>
                  <div>
                    <ExperimentName>{experiment.name}</ExperimentName>
                    <ExperimentMeta>
                      {experiment.experiment_id} · {experiment.groups?.join(' / ')} ·{' '}
                      {experiment.enabled ? '运行中' : '已停用'}
                    </ExperimentMeta>
                    <ExperimentMeta>
                      Prompt: {Object.values(experiment.metadata?.prompt_variants || {}).join(' | ')}
                    </ExperimentMeta>
                  </div>
                  {experiment.enabled && (
                    <SmallButton type="button" title="停用实验" onClick={() => disable(experiment.experiment_id)}>
                      <Trash2 size={15} />
                    </SmallButton>
                  )}
                </ExperimentCard>
              ))}
            </ExperimentList>
          )}
        </Body>
      </Panel>
    </Overlay>
  );
};

export default ABTestingPanel;
