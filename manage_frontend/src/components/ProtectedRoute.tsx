import { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Result, Spin } from 'antd';
import { useAuth } from '../auth/AuthContext';
import type { Permission } from '../rbac';

export const ProtectedRoute = ({
  children,
  permission,
}: {
  children: ReactNode;
  permission?: Permission;
}) => {
  const { user, loading, can } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Spin size="large" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (permission && !can(permission)) {
    return (
      <Result
        status="403"
        title="无权访问"
        subTitle="当前管理员角色没有此页面权限"
      />
    );
  }
  return <>{children}</>;
};
