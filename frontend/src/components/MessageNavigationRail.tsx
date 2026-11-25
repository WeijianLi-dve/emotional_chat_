import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import styled from 'styled-components';
import { MessageCircle } from 'lucide-react';

const Navigation = styled.nav`
  position: absolute;
  top: 50%;
  left: 10px;
  z-index: 18;
  width: 48px;
  height: 460px;
  max-height: calc(100% - 48px);
  padding: 7px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: visible;
  pointer-events: none;
  transform: translateY(-50%);

  @media (max-width: 1000px) {
    display: none;
  }
`;

const NavigationScroll = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -ms-overflow-style: none;
  scrollbar-width: none;
  pointer-events: auto;

  &::-webkit-scrollbar {
    width: 0;
    height: 0;
    display: none;
  }
`;

const AnchorButton = styled.button`
  width: 42px;
  height: 22px;
  flex: 0 0 22px;
  display: grid;
  place-items: center;
  padding: 0;
  color: var(--text-tertiary);
  background: transparent;
  border: 0;
  border-radius: 8px;
  cursor: pointer;

  span {
    width: 18px;
    height: 2px;
    background: currentColor;
    border-radius: 999px;
    opacity: 0.58;
    transition:
      width 0.16s ease,
      height 0.16s ease,
      color 0.16s ease,
      opacity 0.16s ease;
  }

  &:hover {
    color: var(--text-primary);

    span {
      width: 24px;
      opacity: 0.9;
    }
  }

  &:focus-visible {
    outline: 2px solid var(--accent-primary);
    outline-offset: -4px;
  }

  &[aria-current='location'] {
    color: var(--accent-primary);
  }

  &[aria-current='location'] span {
    width: 26px;
    height: 3px;
    opacity: 1;
  }
`;

const Preview = styled.div`
  position: absolute;
  top: ${({ $top }) => `${$top}px`};
  left: calc(100% + 10px);
  z-index: 2;
  width: min(270px, calc(100vw - 120px));
  padding: 11px 12px;
  color: var(--text-secondary);
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 11px;
  box-shadow: var(--shadow-float);
  pointer-events: none;
`;

const PreviewLabel = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 5px;
  color: var(--text-tertiary);
  font-size: 10px;
  font-weight: 700;
`;

const PreviewText = styled.div`
  display: -webkit-box;
  overflow: hidden;
  color: var(--text-primary);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
`;

const messagePreviewText = (message) => {
  const content = String(message.content || '').replace(/\s+/g, ' ').trim();
  if (content) return content;
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  if (attachments.length) {
    return `附件：${attachments
      .map((item) => item.name || item.filename || '未命名附件')
      .join('、')}`;
  }
  return '（无文字内容）';
};

const MessageNavigationRail = ({ messages, scrollContainerRef }) => {
  const navigationRef = useRef(null);
  const navigationScrollRef = useRef(null);
  const anchorRefs = useRef(new Map());
  const [activeAnchorId, setActiveAnchorId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [containerWidth, setContainerWidth] = useState(null);

  const anchors = useMemo(
    () =>
      messages
        .filter((message) => message.role === 'user')
        .map((message) => ({
          id: message.id,
          text: messagePreviewText(message),
        })),
    [messages]
  );

  useLayoutEffect(() => {
    const container = scrollContainerRef?.current;
    if (!container) return undefined;
    const updateWidth = () => setContainerWidth(container.clientWidth);
    updateWidth();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateWidth);
      return () => window.removeEventListener('resize', updateWidth);
    }
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, [anchors.length, scrollContainerRef]);

  useEffect(() => {
    const container = scrollContainerRef?.current;
    if (!container || !anchors.length) {
      setActiveAnchorId(null);
      return undefined;
    }

    let frameId = null;
    const updateActiveAnchor = () => {
      frameId = null;
      const containerRect = container.getBoundingClientRect();
      const readingLine = containerRect.top + Math.min(150, containerRect.height * 0.32);
      let nextId = anchors[0].id;

      anchors.forEach((anchor) => {
        const element = document.getElementById(`message-${anchor.id}`);
        if (element && element.getBoundingClientRect().top <= readingLine) {
          nextId = anchor.id;
        }
      });
      setActiveAnchorId((current) => (current === nextId ? current : nextId));
    };
    const scheduleUpdate = () => {
      if (frameId == null) frameId = window.requestAnimationFrame(updateActiveAnchor);
    };

    container.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    scheduleUpdate();

    return () => {
      container.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      if (frameId != null) window.cancelAnimationFrame(frameId);
    };
  }, [anchors, scrollContainerRef]);

  useEffect(() => {
    const scrollArea = navigationScrollRef.current;
    const marker = anchorRefs.current.get(activeAnchorId);
    if (!scrollArea || !marker) return;

    const markerTop = marker.offsetTop;
    const markerBottom = markerTop + marker.offsetHeight;
    if (markerTop < scrollArea.scrollTop) {
      scrollArea.scrollTop = Math.max(0, markerTop - 4);
    } else if (markerBottom > scrollArea.scrollTop + scrollArea.clientHeight) {
      scrollArea.scrollTop = markerBottom - scrollArea.clientHeight + 4;
    }
  }, [activeAnchorId]);

  useEffect(() => {
    const scrollArea = navigationScrollRef.current;
    if (!scrollArea) return undefined;

    const handleWheel = (event) => {
      if (scrollArea.scrollHeight <= scrollArea.clientHeight) return;
      event.preventDefault();
      const nextTop = Math.max(
        0,
        Math.min(
          scrollArea.scrollTop + event.deltaY,
          scrollArea.scrollHeight - scrollArea.clientHeight
        )
      );
      scrollArea.scrollTop = nextTop;
      setPreview(null);
    };

    scrollArea.addEventListener('wheel', handleWheel, { passive: false });
    return () => scrollArea.removeEventListener('wheel', handleWheel);
  }, [anchors.length]);

  if (!anchors.length || (containerWidth !== null && containerWidth < 900)) {
    return null;
  }

  const showPreview = (event, anchor, index) => {
    const navigation = navigationRef.current;
    if (!navigation) return;
    const navigationRect = navigation.getBoundingClientRect();
    const buttonRect = event.currentTarget.getBoundingClientRect();
    const top = Math.max(
      6,
      Math.min(buttonRect.top - navigationRect.top - 8, navigationRect.height - 112)
    );
    setPreview({ id: anchor.id, index, text: anchor.text, top });
  };

  const jumpToMessage = (anchor) => {
    const container = scrollContainerRef?.current;
    const element = document.getElementById(`message-${anchor.id}`);
    if (!container || !element || !container.contains(element)) return;

    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      elementRect.top -
      containerRect.top -
      Math.max(18, (container.clientHeight - elementRect.height) / 2);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
    setActiveAnchorId(anchor.id);
    setPreview(null);
  };

  return (
    <Navigation ref={navigationRef} aria-label="用户消息导航">
      <NavigationScroll
        ref={navigationScrollRef}
        data-message-navigation-scroll
        tabIndex={0}
        onScroll={() => setPreview(null)}
      >
        {anchors.map((anchor, index) => {
          const current = anchor.id === activeAnchorId;
          return (
            <AnchorButton
              key={anchor.id}
              ref={(node) => {
                if (node) anchorRefs.current.set(anchor.id, node);
                else anchorRefs.current.delete(anchor.id);
              }}
              type="button"
              aria-label={`跳转到第 ${index + 1} 条用户消息：${anchor.text}`}
              aria-current={current ? 'location' : undefined}
              onPointerEnter={(event) => showPreview(event, anchor, index)}
              onPointerLeave={() => setPreview(null)}
              onFocus={(event) => showPreview(event, anchor, index)}
              onBlur={() => setPreview(null)}
              onClick={() => jumpToMessage(anchor)}
            >
              <span aria-hidden="true" />
            </AnchorButton>
          );
        })}
      </NavigationScroll>

      {preview && (
        <Preview $top={preview.top} role="status">
          <PreviewLabel>
            <MessageCircle size={12} />
            第 {preview.index + 1} 条用户消息
          </PreviewLabel>
          <PreviewText>{preview.text}</PreviewText>
        </Preview>
      )}
    </Navigation>
  );
};

export default MessageNavigationRail;
