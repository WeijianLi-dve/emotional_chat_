export type AdminRole = 'admin' | 'super_admin';

export type Permission =
  | 'dashboard:view'
  | 'insights:view'
  | 'users:view'
  | 'users:disable'
  | 'users:change_role'
  | 'users:delete'
  | 'crisis:view'
  | 'crisis:resolve'
  | 'feedback:view'
  | 'feedback:resolve'
  | 'evaluations:view'
  | 'evaluations:verify'
  | 'experiments:view'
  | 'experiments:manage'
  | 'rag:view'
  | 'rag:write'
  | 'rag:reset'
  | 'content:review'
  | 'governance:view'
  | 'security:view'
  | 'audit:view'
  | 'system:view'
  | 'system:configure'
  | 'cache:manage';

const ADMIN_PERMISSIONS: Permission[] = [
  'dashboard:view',
  'insights:view',
  'users:view',
  'users:disable',
  'crisis:view',
  'crisis:resolve',
  'feedback:view',
  'feedback:resolve',
  'evaluations:view',
  'evaluations:verify',
  'experiments:view',
  'experiments:manage',
  'rag:view',
  'rag:write',
  'governance:view',
  'security:view',
  'system:view',
  'cache:manage',
];

const SUPER_ADMIN_PERMISSIONS: Permission[] = [
  ...ADMIN_PERMISSIONS,
  'users:change_role',
  'users:delete',
  'rag:reset',
  'content:review',
  'audit:view',
  'system:configure',
];

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  admin: ADMIN_PERMISSIONS,
  super_admin: SUPER_ADMIN_PERMISSIONS,
};

export const roleLabel: Record<AdminRole, string> = {
  admin: '管理员',
  super_admin: '超级管理员',
};

export const permissionMatrix: Array<{
  group: string;
  permissions: Array<{ permission: Permission; label: string }>;
}> = [
  {
    group: '工作台',
    permissions: [
      { permission: 'dashboard:view', label: '查看运营总览' },
      { permission: 'insights:view', label: '查看数据洞察' },
    ],
  },
  {
    group: '用户管理',
    permissions: [
      { permission: 'users:view', label: '查看用户信息' },
      { permission: 'users:disable', label: '启用/停用普通用户' },
      { permission: 'users:change_role', label: '修改用户角色' },
      { permission: 'users:delete', label: '停用高风险账号' },
    ],
  },
  {
    group: '安全与质量',
    permissions: [
      { permission: 'crisis:view', label: '查看危机队列' },
      { permission: 'crisis:resolve', label: '处理危机事件' },
      { permission: 'feedback:view', label: '查看反馈' },
      { permission: 'feedback:resolve', label: '处理反馈' },
      { permission: 'evaluations:view', label: '查看评估' },
      { permission: 'evaluations:verify', label: '人工复核评估' },
    ],
  },
  {
    group: '实验与知识',
    permissions: [
      { permission: 'experiments:manage', label: '创建/停用 A/B 实验' },
      { permission: 'rag:write', label: '上传和初始化知识库' },
      { permission: 'rag:reset', label: '重置知识库' },
      { permission: 'content:review', label: '审核知识内容来源' },
    ],
  },
  {
    group: '系统治理',
    permissions: [
      { permission: 'governance:view', label: '查看工具与技能' },
      { permission: 'security:view', label: '管理个人账户安全' },
      { permission: 'audit:view', label: '查看全量审计' },
      { permission: 'system:configure', label: '修改系统配置' },
      { permission: 'cache:manage', label: '管理缓存' },
    ],
  },
];
