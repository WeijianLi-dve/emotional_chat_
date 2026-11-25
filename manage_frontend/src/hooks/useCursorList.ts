import { useCallback, useEffect, useRef, useState } from 'react';

export type CursorPage<T> = {
  items: T[];
  total: number;
  next_cursor: string | null;
  has_more: boolean;
  page_size: number;
};

export const useCursorList = <T,>(
  fetcher: (cursor?: string) => Promise<CursorPage<T>>,
  resetKey: string,
) => {
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([
    undefined,
  ]);
  const [pageIndex, setPageIndex] = useState(0);
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);
  const currentCursor = cursorStack[pageIndex];

  useEffect(() => {
    setCursorStack([undefined]);
    setPageIndex(0);
  }, [resetKey]);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');
    try {
      const page = await fetcher(currentCursor);
      if (requestId !== requestIdRef.current) return;
      setItems(page.items);
      setTotal(page.total);
      setNextCursor(page.next_cursor);
      setPageSize(page.page_size);
    } catch (requestError) {
      if (requestId !== requestIdRef.current) return;
      const message =
        (requestError as { response?: { data?: { detail?: string } } })
          .response?.data?.detail || '列表加载失败';
      setError(message);
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [currentCursor, fetcher]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const nextPage = () => {
    if (!nextCursor) return;
    setCursorStack((stack) => {
      const next = stack.slice(0, pageIndex + 1);
      next.push(nextCursor);
      return next;
    });
    setPageIndex((index) => index + 1);
  };

  const previousPage = () => {
    setPageIndex((index) => Math.max(0, index - 1));
  };

  return {
    items,
    total,
    pageSize,
    nextCursor,
    loading,
    error,
    pageIndex,
    canPrevious: pageIndex > 0,
    canNext: Boolean(nextCursor),
    refresh,
    nextPage,
    previousPage,
  };
};
