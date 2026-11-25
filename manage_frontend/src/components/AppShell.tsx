import { type ReactNode, useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Button,
  Drawer,
  Dropdown,
  Grid,
  Layout,
  Menu,
  Tooltip,
  type MenuProps,
} from 'antd';
import {
  AppstoreOutlined,
  AuditOutlined,
  BarChartOutlined,
  BookOutlined,
  CheckCircleOutlined,
  ClusterOutlined,
  DashboardOutlined,
  DownOutlined,
  ExperimentOutlined,
  HeartOutlined,
  KeyOutlined,
  LineChartOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  ToolOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { roleLabel, type Permission } from '../rbac';

const { Sider, Header, Content } = Layout;

type NavigationItem = {
  key: string;
  icon: ReactNode;
  label: string;
  permission: Permission;
};

const navigationGroups: Array<{
  key: string;
  label: string;
  icon: ReactNode;
  items: NavigationItem[];
}> = [
  {
    key: 'group:core',
    label: '核心运营',
    icon: <AppstoreOutlined />,
    items: [
      {
        key: '/dashboard',
        icon: <DashboardOutlined />,
        label: '运营总览',
        permission: 'dashboard:view',
      },
      {
        key: '/insights',
        icon: <LineChartOutlined />,
        label: '数据洞察',
        permission: 'insights:view',
      },
      {
        key: '/operations',
        icon: <ThunderboltOutlined />,
        label: '智能运维',
        permission: 'system:view',
      },
      {
        key: '/users',
        icon: <TeamOutlined />,
        label: '用户管理',
        permission: 'users:view',
      },
      {
        key: '/crisis',
        icon: <SafetyCertificateOutlined />,
        label: '危机干预',
        permission: 'crisis:view',
      },
    ],
  },
  {
    key: 'group:quality',
    label: '质量管理',
    icon: <CheckCircleOutlined />,
    items: [
      {
        key: '/quality',
        icon: <HeartOutlined />,
        label: '反馈与评估',
        permission: 'feedback:view',
      },
      {
        key: '/experiments',
        icon: <ExperimentOutlined />,
        label: 'A/B 实验',
        permission: 'experiments:view',
      },
      {
        key: '/rag',
        icon: <BookOutlined />,
        label: '知识库',
        permission: 'rag:view',
      },
    ],
  },
  {
    key: 'group:governance',
    label: '平台治理',
    icon: <ClusterOutlined />,
    items: [
      {
        key: '/governance',
        icon: <ToolOutlined />,
        label: '工具与技能',
        permission: 'governance:view',
      },
      {
        key: '/security',
        icon: <KeyOutlined />,
        label: '账户安全',
        permission: 'security:view',
      },
      {
        key: '/system',
        icon: <BarChartOutlined />,
        label: '系统运行',
        permission: 'system:view',
      },
      {
        key: '/audit',
        icon: <AuditOutlined />,
        label: '安全审计',
        permission: 'audit:view',
      },
      {
        key: '/access',
        icon: <SettingOutlined />,
        label: '权限矩阵',
        permission: 'audit:view',
      },
    ],
  },
];

const allNavigationItems = navigationGroups.flatMap((group) => group.items);

export const AppShell = () => {
  const { user, can, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isDesktop = Boolean(screens.lg);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openKeys, setOpenKeys] = useState<string[]>(
    navigationGroups.map((group) => group.key)
  );

  const menuItems = useMemo<MenuProps['items']>(
    () =>
      navigationGroups.flatMap((group) => {
        const visibleItems = group.items.filter((item) => can(item.permission));
        if (!visibleItems.length) return [];

        return [
          {
            key: group.key,
            label: group.label,
            icon: group.icon,
            popupClassName: 'console-submenu-popup',
            children: visibleItems.map(({ key, icon, label }) => ({
              key,
              icon,
              label,
            })),
          },
        ];
      }),
    [can]
  );

  const currentLabel =
    allNavigationItems.find((item) => item.key === location.pathname)?.label ??
    '管理控制台';
  const displayRole = user
    ? user.role === 'user'
      ? '普通用户'
      : roleLabel[user.role]
    : '';

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const navigation = (isCollapsed: boolean, inDrawer = false) => (
    <div className="flex h-full flex-col">
      <button
        type="button"
        className={`console-brand ${isCollapsed ? 'is-collapsed' : ''}`}
        onClick={() => navigate('/dashboard')}
        aria-label="返回运营总览"
      >
        <span className="console-brand-mark">心</span>
        {(!isCollapsed || inDrawer) && (
          <span className="min-w-0 text-left">
            <span className="block text-[15px] font-semibold tracking-wide text-white">
              心屿管理台
            </span>
            <span className="mt-0.5 block text-[10px] uppercase tracking-[0.18em] text-slate-500">
              Operations Console
            </span>
          </span>
        )}
      </button>

      <div className="console-nav-scroll">
        <Menu
          key={isCollapsed && !inDrawer ? 'collapsed' : 'expanded'}
          theme="dark"
          mode="inline"
          inlineCollapsed={isCollapsed && !inDrawer}
          selectedKeys={[location.pathname]}
          openKeys={isCollapsed && !inDrawer ? undefined : openKeys}
          onOpenChange={(keys) => {
            if (!isCollapsed || inDrawer) setOpenKeys(keys);
          }}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
          className="console-menu"
          motion={{
            motionAppear: false,
            motionEnter: false,
            motionLeave: false,
          }}
        />
      </div>

      <div className={`console-sidebar-footer ${isCollapsed && !inDrawer ? 'is-collapsed' : ''}`}>
        {(!isCollapsed || inDrawer) && (
          <div className="sidebar-session-card">
            <span className="sidebar-status-dot" />
            <span>
              <strong>安全会话</strong>
              <small>角色权限已生效</small>
            </span>
          </div>
        )}
        {!inDrawer && (
          <Tooltip title={isCollapsed ? '展开导航' : '收起导航'} placement="right">
            <Button
              type="text"
              aria-label={isCollapsed ? '展开导航' : '收起导航'}
              icon={isCollapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed((value) => !value)}
              className="sidebar-collapse-button"
            />
          </Tooltip>
        )}
      </div>
    </div>
  );

  return (
    <Layout className="console-shell">
      {isDesktop ? (
        <Sider
          width={252}
          collapsedWidth={88}
          collapsible
          collapsed={collapsed}
          trigger={null}
          className="console-sider"
        >
          {navigation(collapsed)}
        </Sider>
      ) : (
        <Drawer
          placement="left"
          width={282}
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          closable={false}
          rootClassName="console-drawer"
          styles={{
            body: { padding: 0, background: '#102821' },
            header: { display: 'none' },
          }}
        >
          {navigation(false, true)}
        </Drawer>
      )}

      <Layout className="console-main">
        <Header className="console-header">
          <div className="flex min-w-0 items-center gap-3">
            {!isDesktop && (
              <Button
                type="text"
                aria-label="打开导航"
                icon={<MenuUnfoldOutlined />}
                onClick={() => setMobileOpen(true)}
                className="mobile-menu-button"
              />
            )}
            <div className="min-w-0">
              <div className="header-context">
                心屿管理台 <span>/</span> {currentLabel}
              </div>
              <div className="header-title">{currentLabel}</div>
            </div>
          </div>

          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            menu={{
              items: [
                {
                  key: 'account',
                  label: (
                    <div className="account-menu-summary">
                      <strong>{user?.username}</strong>
                      <span>{displayRole}</span>
                    </div>
                  ),
                  disabled: true,
                },
                { type: 'divider' },
                {
                  key: 'logout',
                  icon: <LogoutOutlined />,
                  label: '退出登录',
                  danger: true,
                  onClick: async () => {
                    await logout();
                    navigate('/login', { replace: true });
                  },
                },
              ],
            }}
          >
            <button type="button" className="account-trigger" aria-label="打开账号菜单">
              <Avatar className="account-avatar" size={38}>
                {user?.username?.[0]?.toUpperCase()}
              </Avatar>
              <span className="account-copy">
                <span className="account-name">{user?.username}</span>
                <span
                  className={`account-role ${
                    user?.role === 'super_admin' ? 'is-super' : ''
                  }`}
                >
                  {displayRole}
                </span>
              </span>
              <DownOutlined className="account-chevron" />
            </button>
          </Dropdown>
        </Header>

        <Content className="console-content">
          <div className="page-stage">
            <Outlet />
          </div>
        </Content>
      </Layout>
    </Layout>
  );
};
