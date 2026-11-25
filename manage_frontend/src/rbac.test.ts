import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS } from './rbac';

describe('admin role permissions', () => {
  it('keeps destructive system controls restricted to super admin', () => {
    expect(ROLE_PERMISSIONS.admin).not.toContain('system:configure');
    expect(ROLE_PERMISSIONS.admin).not.toContain('audit:view');
    expect(ROLE_PERMISSIONS.super_admin).toContain('system:configure');
    expect(ROLE_PERMISSIONS.super_admin).toContain('audit:view');
  });

  it('allows admins to handle daily quality and experiment operations', () => {
    expect(ROLE_PERMISSIONS.admin).toEqual(
      expect.arrayContaining([
        'experiments:manage',
        'crisis:resolve',
        'feedback:resolve',
        'system:view',
      ])
    );
  });
});
