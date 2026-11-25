import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  User, 
  Zap, 
  MessageCircle, 
  Settings, 
  Sparkles,
  Check,
  Bot
} from 'lucide-react';
import ChatAPI from '../services/ChatAPI';

// 样式组件
const Overlay = styled(motion.div)`
  position: fixed;
  inset: 0;
  background: rgba(12, 18, 28, 0.48);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 24px;
  backdrop-filter: blur(10px);
`;

const Panel = styled(motion.div)`
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 20px;
  width: min(960px, calc(100vw - 48px));
  height: min(820px, calc(100vh - 64px));
  overflow: hidden;
  box-shadow: 0 28px 80px rgba(15, 23, 42, 0.24);
  display: flex;
  flex-direction: column;

  body[data-theme='dark'] & {
    box-shadow: 0 28px 90px rgba(0, 0, 0, 0.55);
  }

  @media (max-width: 640px) {
    width: calc(100vw - 24px);
    height: calc(100vh - 24px);
    border-radius: 16px;
  }
`;

const Header = styled.div`
  padding: 20px 24px;
  background: var(--bg-panel);
  color: var(--text-primary);
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--border-default);
  flex-shrink: 0;
`;

const HeaderIdentity = styled.div`
  display: flex;
  align-items: center;
  gap: 13px;
`;

const BrandMark = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: #202327;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  body[data-theme='dark'] & {
    background: #f2f3f5;
    color: #181b20;
  }
`;

const HeaderCopy = styled.div`
  min-width: 0;
`;

const Title = styled.h2`
  margin: 0;
  color: var(--text-primary);
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.2px;
`;

const HeaderSubtitle = styled.div`
  margin-top: 3px;
  color: var(--text-secondary);
  font-size: 12px;
`;

const CloseButton = styled.button`
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--text-secondary);
  transition: all 0.2s;
  
  &:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
`;

const TabBar = styled.div`
  display: flex;
  gap: 4px;
  padding: 9px 18px;
  border-bottom: 1px solid var(--border-default);
  background: var(--bg-subtle);
  flex-shrink: 0;
`;

const Tab = styled.button`
  flex: 1;
  height: 38px;
  padding: 0 14px;
  border: 1px solid ${props => props.active ? 'var(--border-default)' : 'transparent'};
  border-radius: 9px;
  background: ${props => props.active ? 'var(--bg-panel)' : 'transparent'};
  color: ${props => props.active ? 'var(--text-primary)' : 'var(--text-secondary)'};
  font-weight: ${props => props.active ? '600' : '500'};
  cursor: pointer;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-shadow: ${props => props.active ? '0 1px 3px rgba(15, 23, 42, 0.08)' : 'none'};
  
  &:hover {
    background: var(--bg-panel);
    color: var(--text-primary);
  }
`;

const Content = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: 26px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.18), transparent 120px),
    var(--bg-panel);
`;

const Section = styled.div`
  margin-bottom: 24px;
`;

const SectionTitle = styled.h3`
  font-size: 15px;
  color: var(--text-primary);
  margin-bottom: 14px;
  display: flex;
  align-items: center;
  gap: 8px;
`;

const RoleGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;

  @media (max-width: 760px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (max-width: 520px) {
    grid-template-columns: 1fr;
  }
`;

const RoleCard = styled(motion.div)`
  position: relative;
  min-height: 148px;
  padding: 16px;
  border-radius: 14px;
  border: 1px solid ${props => props.selected ? 'var(--accent-primary)' : 'var(--border-default)'};
  background: ${props => props.selected ? 'var(--accent-soft)' : 'var(--bg-panel)'};
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: ${props => props.selected ? '0 0 0 3px var(--accent-soft)' : 'none'};
  
  &:hover {
    border-color: var(--accent-primary);
    transform: translateY(-1px);
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.08);
  }
`;

const RoleIcon = styled.div`
  width: 40px;
  height: 40px;
  border: 1px solid var(--border-default);
  border-radius: 11px;
  background: var(--bg-subtle);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.35rem;
  margin-bottom: 12px;
`;

const RoleName = styled.div`
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 5px;
  font-size: 14px;
`;

const RoleDescription = styled.div`
  font-size: 12px;
  color: var(--text-secondary);
  line-height: 1.55;
`;

const SelectedBadge = styled.div`
  position: absolute;
  top: 12px;
  right: 12px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: var(--accent-primary);
`;

const InputGroup = styled.div`
  margin-bottom: 24px;
`;

const Label = styled.label`
  display: block;
  font-weight: 500;
  color: var(--text-primary);
  margin-bottom: 8px;
  font-size: 13px;
`;

const Input = styled.input`
  width: 100%;
  height: 42px;
  padding: 0 13px;
  border: 1px solid var(--border-default);
  border-radius: 10px;
  font-size: 14px;
  transition: all 0.2s;
  background: var(--bg-panel);
  color: var(--text-primary);
  
  &:focus {
    outline: none;
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

// TextArea removed - not used

const SliderGroup = styled.div`
  margin-bottom: 24px;
`;

const SliderLabel = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
`;

const SliderValue = styled.span`
  color: var(--accent-primary);
  font-weight: 600;
  font-size: 12px;
`;

const Slider = styled.input`
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: var(--border-default);
  outline: none;
  -webkit-appearance: none;
  
  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--accent-primary);
    cursor: pointer;
    transition: all 0.2s;
    
    &:hover {
      transform: scale(1.2);
    }
  }
  
  &::-moz-range-thumb {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--accent-primary);
    cursor: pointer;
    border: none;
  }
`;

const ToggleGroup = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: 12px;
  margin-bottom: 16px;
`;

const ToggleLabel = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const ToggleName = styled.div`
  font-weight: 500;
  color: var(--text-primary);
`;

const ToggleDescription = styled.div`
  font-size: 0.85rem;
  color: var(--text-secondary);
`;

const Toggle = styled.button`
  width: 60px;
  height: 32px;
  border-radius: 16px;
  border: none;
  background: ${props => props.active ? 'var(--accent-primary)' : 'var(--border-default)'};
  cursor: pointer;
  position: relative;
  transition: all 0.3s;
  
  &::after {
    content: '';
    position: absolute;
    top: 4px;
    left: ${props => props.active ? '32px' : '4px'};
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: white;
    transition: all 0.3s;
  }
`;

const Footer = styled.div`
  padding: 16px 24px;
  border-top: 1px solid var(--border-default);
  background: var(--bg-panel);
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
`;

const FooterHint = styled.div`
  flex: 1;
  color: var(--text-tertiary);
  font-size: 12px;
`;

const Button = styled(motion.button)`
  padding: 12px 24px;
  border-radius: 10px;
  border: none;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.2s;
`;

const PrimaryButton = styled(Button)`
  background: var(--text-primary);
  color: var(--bg-panel);
  
  &:hover {
    transform: translateY(-1px);
    box-shadow: var(--shadow-float);
  }
  
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    transform: none;
  }
`;

const SecondaryButton = styled(Button)`
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  
  &:hover {
    background: var(--bg-subtle);
    color: var(--text-primary);
  }
`;

const SafetyOptions = styled.div`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
`;

const SafetyOption = styled.button`
  height: 40px;
  border-radius: 10px;
  border: 1px solid ${props => props.selected ? 'var(--accent-primary)' : 'var(--border-default)'};
  background: ${props => props.selected ? 'var(--accent-soft)' : 'var(--bg-panel)'};
  color: ${props => props.selected ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
`;

const StatusMessage = styled.span`
  margin-right: 8px;
  color: ${props => props.$error ? 'var(--danger)' : 'var(--text-secondary)'};
  font-size: 12px;
`;

const PersonalizationPanel = ({ isOpen, onClose, userId }) => {
  const [activeTab, setActiveTab] = useState('role');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusError, setStatusError] = useState(false);
  const [roleTemplates, setRoleTemplates] = useState([]);
  const [config, setConfig] = useState({
    role: '温暖倾听者',
    role_name: '心屿',
    personality: '温暖耐心',
    tone: '温和',
    style: '简洁',
    formality: 0.3,
    enthusiasm: 0.5,
    empathy_level: 0.8,
    humor_level: 0.3,
    response_length: 'medium',
    use_emoji: false,
    learning_mode: true,
    safety_level: 'standard'
  });

  useEffect(() => {
    if (isOpen && userId) {
      loadConfig();
      loadRoleTemplates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, userId]);

  const loadRoleTemplates = async () => {
    try {
      setRoleTemplates(await ChatAPI.getPersonalizationTemplates());
    } catch (error) {
      console.error('加载角色模板失败:', error);
      setStatusMessage('角色模板加载失败');
      setStatusError(true);
    }
  };

  const loadConfig = async () => {
    try {
      setLoading(true);
      const result = await ChatAPI.getPersonalizationConfig(userId);
      if (result.config) {
        setConfig(result.config);
      }
    } catch (error) {
      console.error('加载配置失败:', error);
      setStatusMessage('个性化配置加载失败');
      setStatusError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      setLoading(true);
      await ChatAPI.updatePersonalizationConfig(userId, config);
      setStatusMessage('配置已保存');
      setStatusError(false);
      window.setTimeout(onClose, 400);
    } catch (error) {
      console.error('保存配置失败:', error);
      setStatusMessage('保存失败，请稍后重试');
      setStatusError(true);
    } finally {
      setLoading(false);
    }
  };

  const applyTemplate = async (templateId) => {
    try {
      setLoading(true);
      const result = await ChatAPI.applyPersonalizationTemplate(
        userId,
        templateId
      );
      if (result.config) {
        setConfig(result.config);
      }
      setStatusMessage('模板已应用，保存后生效');
      setStatusError(false);
    } catch (error) {
      console.error('应用模板失败:', error);
      setStatusMessage('应用模板失败，请稍后重试');
      setStatusError(true);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <Overlay
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <Panel
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          <Header>
            <HeaderIdentity>
              <BrandMark><Sparkles size={19} /></BrandMark>
              <HeaderCopy>
                <Title>个性化陪伴</Title>
                <HeaderSubtitle>调整心屿的角色、表达方式与互动偏好</HeaderSubtitle>
              </HeaderCopy>
            </HeaderIdentity>
            <CloseButton onClick={onClose} aria-label="关闭个性化配置">
              <X size={20} />
            </CloseButton>
          </Header>

          <TabBar role="tablist" aria-label="个性化配置分类">
            <Tab role="tab" aria-selected={activeTab === 'role'} active={activeTab === 'role'} onClick={() => setActiveTab('role')}>
              <User size={18} />
              角色选择
            </Tab>
            <Tab role="tab" aria-selected={activeTab === 'style'} active={activeTab === 'style'} onClick={() => setActiveTab('style')}>
              <MessageCircle size={18} />
              风格调节
            </Tab>
            <Tab role="tab" aria-selected={activeTab === 'advanced'} active={activeTab === 'advanced'} onClick={() => setActiveTab('advanced')}>
              <Settings size={18} />
              高级设置
            </Tab>
          </TabBar>

          <Content>
            {activeTab === 'role' && (
              <Section>
                <SectionTitle>
                  <Bot size={20} />
                  选择AI角色
                </SectionTitle>
                <RoleGrid>
                  {roleTemplates.map((template) => (
                    <RoleCard
                      key={template.id}
                      selected={config.role === template.role}
                      onClick={() => applyTemplate(template.id)}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                    >
                      {config.role === template.role && (
                        <SelectedBadge><Check size={13} /></SelectedBadge>
                      )}
                      <RoleIcon>{template.icon}</RoleIcon>
                      <RoleName>{template.name}</RoleName>
                      <RoleDescription>{template.description}</RoleDescription>
                    </RoleCard>
                  ))}
                </RoleGrid>

                <Section style={{ marginTop: '32px' }}>
                  <SectionTitle>自定义称呼</SectionTitle>
                  <InputGroup>
                    <Label>你希望如何称呼心屿</Label>
                    <Input
                      value={config.role_name}
                      onChange={(e) => setConfig({ ...config, role_name: e.target.value })}
                      placeholder="给AI起个名字..."
                    />
                  </InputGroup>
                </Section>
              </Section>
            )}

            {activeTab === 'style' && (
              <Section>
                <SectionTitle>
                  <Zap size={20} />
                  表达风格
                </SectionTitle>

                <SliderGroup>
                  <SliderLabel>
                    <Label>正式程度</Label>
                    <SliderValue>{(config.formality * 100).toFixed(0)}%</SliderValue>
                  </SliderLabel>
                  <Slider
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={config.formality}
                    onChange={(e) => setConfig({ ...config, formality: parseFloat(e.target.value) })}
                  />
                </SliderGroup>

                <SliderGroup>
                  <SliderLabel>
                    <Label>活泼度</Label>
                    <SliderValue>{(config.enthusiasm * 100).toFixed(0)}%</SliderValue>
                  </SliderLabel>
                  <Slider
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={config.enthusiasm}
                    onChange={(e) => setConfig({ ...config, enthusiasm: parseFloat(e.target.value) })}
                  />
                </SliderGroup>

                <SliderGroup>
                  <SliderLabel>
                    <Label>共情程度</Label>
                    <SliderValue>{(config.empathy_level * 100).toFixed(0)}%</SliderValue>
                  </SliderLabel>
                  <Slider
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={config.empathy_level}
                    onChange={(e) => setConfig({ ...config, empathy_level: parseFloat(e.target.value) })}
                  />
                </SliderGroup>

                <SliderGroup>
                  <SliderLabel>
                    <Label>幽默程度</Label>
                    <SliderValue>{(config.humor_level * 100).toFixed(0)}%</SliderValue>
                  </SliderLabel>
                  <Slider
                    type="range"
                    min="0"
                    max="1"
                    step="0.1"
                    value={config.humor_level}
                    onChange={(e) => setConfig({ ...config, humor_level: parseFloat(e.target.value) })}
                  />
                </SliderGroup>

                <ToggleGroup>
                  <ToggleLabel>
                    <ToggleName>使用Emoji表情</ToggleName>
                    <ToggleDescription>让回复更加生动活泼</ToggleDescription>
                  </ToggleLabel>
                  <Toggle
                    active={config.use_emoji}
                    onClick={() => setConfig({ ...config, use_emoji: !config.use_emoji })}
                  />
                </ToggleGroup>
              </Section>
            )}

            {activeTab === 'advanced' && (
              <Section>
                <SectionTitle>
                  <Settings size={20} />
                  高级设置
                </SectionTitle>

                <ToggleGroup>
                  <ToggleLabel>
                    <ToggleName>学习模式</ToggleName>
                    <ToggleDescription>AI会根据你的反馈自动优化</ToggleDescription>
                  </ToggleLabel>
                  <Toggle
                    active={config.learning_mode}
                    onClick={() => setConfig({ ...config, learning_mode: !config.learning_mode })}
                  />
                </ToggleGroup>

                <InputGroup>
                  <Label>安全级别</Label>
                  <SafetyOptions>
                    {['strict', 'standard', 'relaxed'].map((level) => (
                      <SafetyOption
                        key={level}
                        type="button"
                        selected={config.safety_level === level}
                        onClick={() => setConfig({ ...config, safety_level: level })}
                      >
                        {level === 'strict' ? '严格' : level === 'standard' ? '标准' : '宽松'}
                      </SafetyOption>
                    ))}
                  </SafetyOptions>
                </InputGroup>
              </Section>
            )}
          </Content>

          <Footer>
            <FooterHint>双击左侧历史对话标题，也可以直接修改会话名称</FooterHint>
            {statusMessage && (
              <StatusMessage $error={statusError}>{statusMessage}</StatusMessage>
            )}
            <SecondaryButton onClick={onClose}>
              取消
            </SecondaryButton>
            <PrimaryButton onClick={handleSave} disabled={loading}>
              <Check size={18} />
              {loading ? '保存中...' : '保存配置'}
            </PrimaryButton>
          </Footer>
        </Panel>
      </Overlay>
    </AnimatePresence>
  );
};

export default PersonalizationPanel;












