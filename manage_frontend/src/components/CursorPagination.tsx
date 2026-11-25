import { Button, Space, Typography } from 'antd';
import { LeftOutlined, RightOutlined } from '@ant-design/icons';

type CursorPaginationProps = {
  pageIndex: number;
  pageSize: number;
  total: number;
  canPrevious: boolean;
  canNext: boolean;
  loading?: boolean;
  onPrevious: () => void;
  onNext: () => void;
};

export const CursorPagination = ({
  pageIndex,
  pageSize,
  total,
  canPrevious,
  canNext,
  loading,
  onPrevious,
  onNext,
}: CursorPaginationProps) => {
  const start = total === 0 ? 0 : pageIndex * pageSize + 1;
  const end = Math.min(total, (pageIndex + 1) * pageSize);

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingTop: 14,
      }}
    >
      <Typography.Text type="secondary">
        显示 {start}–{end}，共 {total} 条
      </Typography.Text>
      <Space>
        <Button
          size="small"
          icon={<LeftOutlined />}
          disabled={!canPrevious || loading}
          onClick={onPrevious}
        >
          上一页
        </Button>
        <span style={{ color: 'var(--console-muted)', fontSize: 12 }}>
          第 {pageIndex + 1} 页
        </span>
        <Button
          size="small"
          disabled={!canNext || loading}
          onClick={onNext}
        >
          下一页 <RightOutlined />
        </Button>
      </Space>
    </div>
  );
};
