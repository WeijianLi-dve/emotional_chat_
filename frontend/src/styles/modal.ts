import styled from 'styled-components';
import { motion } from 'framer-motion';

export const ModalOverlay = styled(motion.div)`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 20px;
  background: rgba(15, 23, 42, 0.46);
  backdrop-filter: blur(7px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
`;

export const ModalContent = styled(motion.div)`
  background: var(--bg-panel);
  border-radius: 20px;
  padding: 24px;
  max-width: 500px;
  width: 90%;
  max-height: 80vh;
  overflow-y: auto;
  box-shadow: var(--shadow-float);
  border: 1px solid var(--border-default);

  @media (max-width: 560px) {
    padding: 20px 16px;
    border-radius: 16px;
  }
`;

export const ModalHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  
  h3 {
    margin: 0;
    color: var(--text-primary);
    font-size: 1.2rem;
    font-weight: 700;
    letter-spacing: -0.3px;
  }

`;

export const CloseButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-tertiary);
  padding: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  transition: all 0.2s;
  
  &:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
`;

export const FeedbackTypeButtons = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 20px;
`;

export const TypeButton = styled(motion.button)`
  padding: 10px 16px;
  border-radius: 12px;
  border: 1.5px solid ${props => props.$active ? 'var(--accent-primary)' : 'var(--border-default)'};
  background: ${props => props.$active ? 'var(--accent-soft)' : 'var(--bg-panel)'};
  color: ${props => props.$active ? 'var(--accent-primary)' : 'var(--text-secondary)'};
  cursor: pointer;
  font-size: 0.9rem;
  font-weight: 500;
  transition: all 0.2s;
  
  &:hover {
    border-color: color-mix(in srgb, var(--accent-primary) 35%, var(--border-default));
    background: var(--accent-soft);
  }
`;

export const RatingContainer = styled.div`
  margin-bottom: 20px;
  
  label {
    display: block;
    margin-bottom: 10px;
    color: var(--text-primary);
    font-weight: 600;
  }

`;

export const RatingStars = styled.div`
  display: flex;
  gap: 8px;
`;

export const StarButton = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  font-size: 2rem;
  color: ${props => props.$active ? 'var(--warning)' : 'var(--border-strong)'};
  transition: all 0.2s;
  padding: 0;
  
  &:hover {
    transform: scale(1.1);
  }
  
`;

export const TextArea = styled.textarea`
  width: 100%;
  min-height: 100px;
  padding: 14px;
  border: 1px solid var(--border-default);
  border-radius: 14px;
  font-size: 0.95rem;
  font-family: inherit;
  resize: vertical;
  transition: all 0.2s;
  color: var(--text-primary);
  background: var(--bg-panel);
  
  &:focus {
    outline: none;
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }
`;

export const SubmitButton = styled(motion.button)`
  width: 100%;
  background: var(--accent-primary);
  color: white;
  border: none;
  padding: 13px;
  border-radius: 14px;
  font-weight: 600;
  font-size: 0.95rem;
  cursor: pointer;
  margin-top: 20px;
  box-shadow: 0 6px 16px color-mix(in srgb, var(--accent-primary) 24%, transparent);
  transition: all 0.2s ease;
  
  &:hover:not(:disabled) {
    background: var(--accent-hover);
    box-shadow: 0 8px 20px color-mix(in srgb, var(--accent-primary) 32%, transparent);
    transform: translateY(-1px);
  }
  
  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
`;

