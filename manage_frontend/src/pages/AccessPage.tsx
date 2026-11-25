import { Alert, Card, Table, Tag, Typography } from 'antd';
import { CheckCircleFilled, MinusCircleOutlined } from '@ant-design/icons';
import { permissionMatrix, ROLE_PERMISSIONS } from '../rbac';

export const AccessPage = () => (
  <div className="space-y-5">
    <div>
      <Typography.Title level={2} className="!mb-1 !text-2xl">权限矩阵</Typography.Title>
      <Typography.Text type="secondary">前后端共同执行的 RBAC 角色边界</Typography.Text>
    </div>
    <Alert
      type="warning"
      showIcon
      message="最小权限原则"
      description="普通 admin 不能修改角色、管理其他管理员、查看全量审计或重置知识库；superAdmin 拥有全部管理权限。"
    />
    <Card>
      <Table
        rowKey="permission"
        pagination={false}
        dataSource={permissionMatrix.flatMap((group) =>
          group.permissions.map((item) => ({ ...item, group: group.group }))
        )}
        columns={[
          { title: '模块', dataIndex: 'group', width: 150 },
          { title: '能力', dataIndex: 'label' },
          { title: '权限标识', dataIndex: 'permission', render: (value) => <code>{value}</code> },
          {
            title: 'admin',
            width: 100,
            align: 'center',
            render: (_: unknown, row: any) =>
              ROLE_PERMISSIONS.admin.includes(row.permission)
                ? <CheckCircleFilled className="text-green-500" />
                : <MinusCircleOutlined className="text-slate-300" />,
          },
          {
            title: 'superAdmin',
            width: 120,
            align: 'center',
            render: (_: unknown, row: any) =>
              ROLE_PERMISSIONS.super_admin.includes(row.permission)
                ? <CheckCircleFilled className="text-green-500" />
                : <MinusCircleOutlined className="text-slate-300" />,
          },
        ]}
      />
    </Card>
  </div>
);
