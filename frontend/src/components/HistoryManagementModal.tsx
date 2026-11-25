import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Search, Trash2 } from 'lucide-react';
import ChatAPI from '../services/ChatAPI';
import { formatHistorySessionTime } from '../utils/formatters';
import {
  ModalOverlay,
  ModalContent,
  ModalHeader,
  CloseButton
} from '../styles/modal';
import styled from 'styled-components';
import { useAppFeedback } from '../contexts/AppFeedbackContext';

// 历史管理模态专用样式
const HistoryModalContent = styled(ModalContent)`
  width: min(920px, calc(100vw - 32px));
  max-width: 920px;
  max-height: min(88vh, 860px);
  padding: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
`;

const HistoryModalHeader = styled(ModalHeader)`
  flex: 0 0 auto;
  padding: 22px 26px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 0;
  
  h3 {
    font-size: 20px;
    font-weight: 700;
  }
`;

const SearchContainer = styled.div`
  flex: 0 0 auto;
  padding: 16px 26px;
  border-bottom: 1px solid var(--border);
`;

const SearchInput = styled.input`
  width: 100%;
  padding: 12px 16px 12px 44px;
  border: 1px solid var(--border-strong);
  border-radius: 10px;
  font-size: 0.95rem;
  transition: all 0.2s;
  background: var(--surface-elevated);
  color: var(--ink);
  
  &:focus {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

const SearchIcon = styled(Search)`
  position: absolute;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  color: #999;
  pointer-events: none;
`;

const SearchWrapper = styled.div`
  position: relative;
  display: flex;
  align-items: center;
`;

const ClearSearchButton = styled.button`
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  color: #999;
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: all 0.2s;
  
  &:hover {
    background: rgba(0, 0, 0, 0.05);
    color: #333;
  }
`;

const SessionsList = styled.div`
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  padding: 0;
`;

const SessionTable = styled.table`
  width: 100%;
  min-width: 640px;
  border-collapse: separate;
  border-spacing: 0;
  table-layout: fixed;
`;

const TableHeader = styled.thead`
  background: var(--bg-panel);
`;

const TableHeaderRow = styled.tr`
  border-bottom: 2px solid var(--border);
`;

const TableHeaderCell = styled.th`
  position: sticky;
  top: 0;
  z-index: 3;
  padding: 12px 18px;
  text-align: left;
  white-space: nowrap;
  font-weight: 700;
  color: var(--text-secondary);
  background: var(--bg-panel);
  box-shadow: inset 0 -1px 0 var(--border-default);
  font-size: 11px;
  
  &:first-child {
    width: 50px;
    text-align: center;
  }
  
  &:last-child {
    width: 100px;
    text-align: center;
  }
`;

const TableBody = styled.tbody``;

const TableRow = styled(motion.tr)`
  border-bottom: 1px solid var(--border);
  cursor: pointer;
  transition: background 0.2s;
  
  &:hover {
    background: var(--teal-soft);
  }
  
  ${props => props.selected && `
    background: var(--accent-soft);
  `}
`;

const TableCell = styled.td`
  padding: 14px 18px;
  vertical-align: top;
  color: var(--ink);
  font-size: 14px;
  
  &:first-child {
    text-align: center;
  }
  
  &:last-child {
    text-align: center;
  }
`;

const Checkbox = styled.input`
  width: 18px;
  height: 18px;
  cursor: pointer;
  accent-color: var(--accent);
`;

const SessionTitle = styled.div`
  font-weight: 500;
  color: var(--ink);
  margin-bottom: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const SessionPreview = styled.div`
  display: -webkit-box;
  margin-top: 4px;
  overflow: hidden;
  color: var(--text-tertiary);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
`;

const SessionTime = styled.div`
  color: var(--text-tertiary);
  font-size: 12px;
  white-space: nowrap;
`;

const ActionButton = styled(motion.button)`
  background: none;
  border: none;
  cursor: pointer;
  color: #999;
  padding: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  transition: all 0.2s;
  
  &:hover {
    background: rgba(0, 0, 0, 0.05);
    color: #ff4757;
  }
`;

const Footer = styled.div`
  flex: 0 0 auto;
  padding: 16px 26px;
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--teal-soft);
`;

const SelectAllContainer = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
  
  label {
    font-size: 0.95rem;
    color: var(--ink);
    cursor: pointer;
    user-select: none;
  }
`;

const ActionButtons = styled.div`
  display: flex;
  gap: 12px;
`;

const FooterButton = styled(motion.button)`
  padding: 10px 24px;
  border-radius: 8px;
  font-weight: 500;
  font-size: 0.95rem;
  cursor: pointer;
  transition: all 0.2s;
  border: none;
  
  ${props => props.primary ? `
    background: linear-gradient(135deg, var(--accent), #5a3630);
    color: white;
    
    &:hover:not(:disabled) {
      box-shadow: 0 8px 24px var(--accent-glow);
    }
    
    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  ` : `
    background: var(--surface-elevated);
    color: var(--ink-muted);
    border: 1px solid var(--border-strong);
    
    &:hover {
      background: var(--accent-soft);
      border-color: var(--border);
    }
  `}
`;

const EmptyState = styled.div`
  padding: 60px 30px;
  text-align: center;
  color: #999;
  
  div {
    font-size: 1.1rem;
    margin-bottom: 8px;
  }
`;

const LoadingState = styled.div`
  padding: 60px 30px;
  text-align: center;
  color: #999;
`;

const HistoryManagementModal = ({
  show,
  onClose,
  userId,
  onSessionSelect,
  onSessionsDeleted
}) => {
  const { message, confirm } = useAppFeedback();
  const [sessions, setSessions] = useState([]);
  const [filteredSessions, setFilteredSessions] = useState([]);
  const [selectedSessions, setSelectedSessions] = useState(new Set());
  const [searchKeyword, setSearchKeyword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const allVisibleSelected =
    filteredSessions.length > 0 &&
    filteredSessions.every((session) =>
      selectedSessions.has(session.session_id)
    );

  // 加载会话列表
  const loadSessions = useCallback(async (keyword = '') => {
    setIsLoading(true);
    try {
      let response;
      if (keyword.trim()) {
        response = await ChatAPI.searchUserSessions(userId, keyword);
      } else {
        response = await ChatAPI.getUserSessions(userId, 100);
      }
      const sessionsList = response.sessions || [];
      setSessions(sessionsList);
      setFilteredSessions(sessionsList);
    } catch (error) {
      console.error('加载会话列表失败:', error);
      setSessions([]);
      setFilteredSessions([]);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  // 初始加载
  useEffect(() => {
    if (show) {
      loadSessions();
      setSearchKeyword('');
      setSelectedSessions(new Set());
    }
  }, [show, loadSessions]);

  // 搜索处理
  const handleSearch = useCallback(async (keyword) => {
    setSearchKeyword(keyword);
    if (keyword.trim()) {
      setIsLoading(true);
      try {
        const response = await ChatAPI.searchUserSessions(userId, keyword);
        const sessionsList = response.sessions || [];
        setFilteredSessions(sessionsList);
      } catch (error) {
        console.error('搜索会话失败:', error);
        setFilteredSessions([]);
      } finally {
        setIsLoading(false);
      }
    } else {
      setFilteredSessions(sessions);
    }
  }, [userId, sessions]);

  // 选择/取消选择会话
  const toggleSession = (sessionId) => {
    const newSelected = new Set(selectedSessions);
    if (newSelected.has(sessionId)) {
      newSelected.delete(sessionId);
    } else {
      newSelected.add(sessionId);
    }
    setSelectedSessions(newSelected);
  };

  // 全选/取消全选
  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const next = new Set(selectedSessions);
      filteredSessions.forEach((session) =>
        next.delete(session.session_id)
      );
      setSelectedSessions(next);
    } else {
      setSelectedSessions(
        new Set([
          ...selectedSessions,
          ...filteredSessions.map((session) => session.session_id),
        ])
      );
    }
  };

  // 批量删除
  const handleBatchDelete = async () => {
    if (selectedSessions.size === 0) return;
    
    const confirmed = await confirm({
      title: `删除选中的 ${selectedSessions.size} 个对话？`,
      content: '删除后将无法恢复，这些对话中的全部消息也会一并移除。',
      okText: '全部删除',
      cancelText: '取消',
      danger: true,
    });
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const sessionIds = Array.from(selectedSessions);
      await ChatAPI.deleteSessionsBatch(sessionIds);
      
      // 重新加载列表
      await loadSessions(searchKeyword);
      setSelectedSessions(new Set());
      
      // 通知父组件
      if (onSessionsDeleted) {
        onSessionsDeleted(sessionIds);
      }
      message.success(`已删除 ${sessionIds.length} 个对话。`);
    } catch (error) {
      console.error('批量删除失败:', error);
      message.error(error.response?.data?.detail || '删除失败，请稍后重试。');
    } finally {
      setIsDeleting(false);
    }
  };

  // 单个删除
  const handleSingleDelete = async (sessionId, e) => {
    e.stopPropagation();
    
    const confirmed = await confirm({
      title: '删除这个对话？',
      content: '删除后将无法恢复，对话中的全部消息也会一并移除。',
      okText: '删除对话',
      cancelText: '保留对话',
      danger: true,
    });
    if (!confirmed) return;

    try {
      await ChatAPI.deleteSession(sessionId);
      
      // 重新加载列表
      await loadSessions(searchKeyword);
      
      // 从选中列表中移除
      const newSelected = new Set(selectedSessions);
      newSelected.delete(sessionId);
      setSelectedSessions(newSelected);
      
      // 通知父组件
      if (onSessionsDeleted) {
        onSessionsDeleted([sessionId]);
      }
      message.success('对话已删除。');
    } catch (error) {
      console.error('删除会话失败:', error);
      message.error(error.response?.data?.detail || '删除失败，请稍后重试。');
    }
  };

  // 点击会话行
  const handleSessionClick = (sessionId) => {
    if (onSessionSelect) {
      onSessionSelect(sessionId);
      onClose();
    }
  };

  if (!show) return null;

  return (
    <AnimatePresence>
      <ModalOverlay
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      >
        <HistoryModalContent
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
        >
          <HistoryModalHeader>
            <h3>管理对话记录 · 共{filteredSessions.length}条</h3>
            <CloseButton onClick={onClose}>
              <X size={20} />
            </CloseButton>
          </HistoryModalHeader>

          <SearchContainer>
            <SearchWrapper>
              <SearchIcon size={18} />
              <SearchInput
                type="text"
                placeholder="搜索历史记录"
                value={searchKeyword}
                onChange={(e) => handleSearch(e.target.value)}
              />
              {searchKeyword && (
                <ClearSearchButton
                  onClick={() => handleSearch('')}
                  title="清除搜索"
                >
                  <X size={16} />
                </ClearSearchButton>
              )}
            </SearchWrapper>
          </SearchContainer>

          <SessionsList>
            {isLoading ? (
              <LoadingState>
                <div>加载中...</div>
              </LoadingState>
            ) : filteredSessions.length === 0 ? (
              <EmptyState>
                <div>{searchKeyword ? '没有找到匹配的对话' : '还没有历史对话'}</div>
                <div style={{ fontSize: '0.9rem', marginTop: '8px' }}>
                  {searchKeyword ? '尝试使用其他关键词搜索' : '开始一段新的对话吧！'}
                </div>
              </EmptyState>
            ) : (
              <SessionTable>
                <colgroup>
                  <col style={{ width: '56px' }} />
                  <col />
                  <col style={{ width: '152px' }} />
                  <col style={{ width: '82px' }} />
                </colgroup>
                <TableHeader>
                  <TableHeaderRow>
                    <TableHeaderCell aria-label="选择" />
                    <TableHeaderCell>对话名称</TableHeaderCell>
                    <TableHeaderCell>最近一次对话时间</TableHeaderCell>
                    <TableHeaderCell>操作</TableHeaderCell>
                  </TableHeaderRow>
                </TableHeader>
                <TableBody>
                  <AnimatePresence>
                    {filteredSessions.map((session) => (
                      <TableRow
                        key={session.session_id}
                        selected={selectedSessions.has(session.session_id)}
                        onClick={() => handleSessionClick(session.session_id)}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.2 }}
                      >
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            type="checkbox"
                            checked={selectedSessions.has(session.session_id)}
                            onChange={() => toggleSession(session.session_id)}
                          />
                        </TableCell>
                        <TableCell>
                          <SessionTitle>{session.title || '新对话'}</SessionTitle>
                          {session.preview && (
                            <SessionPreview>{session.preview}</SessionPreview>
                          )}
                        </TableCell>
                        <TableCell>
                          <SessionTime>
                            {session.updated_at
                              ? formatHistorySessionTime(session.updated_at)
                              : '未知'}
                          </SessionTime>
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <ActionButton
                            onClick={(e) => handleSingleDelete(session.session_id, e)}
                            whileHover={{ scale: 1.1 }}
                            whileTap={{ scale: 0.9 }}
                            title="删除对话"
                          >
                            <Trash2 size={16} />
                          </ActionButton>
                        </TableCell>
                      </TableRow>
                    ))}
                  </AnimatePresence>
                </TableBody>
              </SessionTable>
            )}
          </SessionsList>

          <Footer>
            <SelectAllContainer>
              <Checkbox
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAll}
                id="select-all"
              />
              <label htmlFor="select-all">全选</label>
            </SelectAllContainer>
            <ActionButtons>
              <FooterButton
                onClick={onClose}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                取消
              </FooterButton>
              <FooterButton
                primary
                onClick={handleBatchDelete}
                disabled={selectedSessions.size === 0 || isDeleting}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
              >
                {isDeleting ? '删除中...' : `删除所选 (${selectedSessions.size})`}
              </FooterButton>
            </ActionButtons>
          </Footer>
        </HistoryModalContent>
      </ModalOverlay>
    </AnimatePresence>
  );
};

export default HistoryManagementModal;

