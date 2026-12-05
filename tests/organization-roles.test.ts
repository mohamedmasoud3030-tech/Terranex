import { describe, expect, it } from 'vitest';
import {
  INVITABLE_ROLES,
  ORG_ROLES,
  canOperateLivestock,
  canRecordHealth,
  canViewMoney,
  isFieldRole,
  isOrgRole,
  roleDescription,
  roleLabel,
} from '@/features/roles';
import {
  sectionGroupsForRole,
  sectionsFor,
  sectionsForRole,
} from '@/features/workspace/nav';
import { visibleAppLinks } from '@/shared/ui/nav-config';
import { isMoneyPath, projectShellId } from '@/features/workspace/money-routes';

/**
 * The role boundary the database enforces
 * (supabase/migrations/20261208150000_organization_roles_and_permissions.sql)
 * must look the same in the interface: a farm worker or a vet never gets a
 * money screen or a money link, and never loses the farm ones.
 */

describe('organization roles', () => {
  it('knows exactly the four roles and which one an owner may hand out', () => {
    expect([...ORG_ROLES]).toEqual(['OWNER', 'MEMBER', 'FARM_WORKER', 'VET']);
    expect([...INVITABLE_ROLES]).toEqual(['MEMBER', 'FARM_WORKER', 'VET']);
    expect(isOrgRole('OWNER')).toBe(true);
    expect(isOrgRole('ADMIN')).toBe(false);
    expect(isOrgRole(null)).toBe(false);
  });

  it('labels every role in Arabic and never leaks the raw code', () => {
    for (const role of ORG_ROLES) {
      expect(roleLabel(role)).not.toBe(role);
      expect(roleDescription(role).length).toBeGreaterThan(0);
    }
    expect(roleLabel('OWNER')).toBe('مالك');
    expect(roleLabel('FARM_WORKER')).toBe('عامل مزرعة');
    expect(roleLabel('VET')).toBe('طبيب بيطري');
  });

  it('gives money to the office only', () => {
    expect(canViewMoney('OWNER')).toBe(true);
    expect(canViewMoney('MEMBER')).toBe(true);
    expect(canViewMoney('FARM_WORKER')).toBe(false);
    expect(canViewMoney('VET')).toBe(false);
    expect(canViewMoney(null)).toBe(false);
  });

  it('gives farm operations to the worker, not the vet', () => {
    expect(canOperateLivestock('FARM_WORKER')).toBe(true);
    expect(canOperateLivestock('OWNER')).toBe(true);
    expect(canOperateLivestock('VET')).toBe(false);
  });

  it('gives health records to the vet as well', () => {
    expect(canRecordHealth('VET')).toBe(true);
    expect(canRecordHealth('FARM_WORKER')).toBe(true);
    expect(canRecordHealth('MEMBER')).toBe(true);
    expect(canRecordHealth(null)).toBe(false);
  });

  it('treats farm worker and vet as field roles', () => {
    expect(isFieldRole('FARM_WORKER')).toBe(true);
    expect(isFieldRole('VET')).toBe(true);
    expect(isFieldRole('MEMBER')).toBe(false);
    expect(isFieldRole('OWNER')).toBe(false);
  });
});

describe('project workspace sections by role', () => {
  it('leaves an office role exactly the sections it had', () => {
    for (const role of ['OWNER', 'MEMBER', null]) {
      expect(sectionsForRole('LIVESTOCK', role)).toEqual(sectionsFor('LIVESTOCK'));
    }
  });

  it('gives a farm role the herd, and none of the money sections', () => {
    const worker = sectionsForRole('LIVESTOCK', 'FARM_WORKER').map((section) => section.id);
    expect(worker).toEqual(['livestock', 'livestock-operations']);
    expect(worker).not.toContain('livestock-report');
    expect(worker).not.toContain('costs-cash');
    expect(worker).not.toContain('revenue');
    expect(worker).not.toContain('budget');
    expect(worker).not.toContain('statements');
  });

  it('keeps the same sections for a vet', () => {
    expect(sectionsForRole('LIVESTOCK', 'VET').map((section) => section.id)).toEqual([
      'livestock',
      'livestock-operations',
    ]);
  });

  it('renders one group for a farm role and never widens it', () => {
    const groups = sectionGroupsForRole('LIVESTOCK', 'FARM_WORKER');
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe('sector');
    expect(groups[0].sections.map((section) => section.id)).toEqual([
      'livestock',
      'livestock-operations',
    ]);
  });
});

describe('money routes a farm role may not open', () => {
  it('recognises every money surface', () => {
    for (const path of [
      '/owner',
      '/invoices',
      '/journal',
      '/transactions',
      '/reports',
      '/portfolios/p1',
      '/projects/abc/costs',
      '/projects/abc/revenue',
      '/projects/abc/funding',
      '/projects/abc/close',
      '/projects/abc/investors',
      '/projects/abc/budget',
      '/projects/abc/overview',
      '/projects/abc/livestock/report',
      '/projects/abc/livestock/money',
      '/projects/abc/livestock/batch-money',
      '/projects/abc/livestock/tables',
    ]) {
      expect(isMoneyPath(path)).toBe(true);
    }
  });

  it('leaves the farm surfaces open', () => {
    for (const path of [
      '/',
      '/livestock',
      '/projects',
      '/settings',
      '/parties',
      '/projects/abc/livestock',
      '/projects/abc/livestock/operations',
      '/projects/abc/livestock/animals',
      '/projects/abc/livestock/cycle',
      '/projects/abc/livestock/inventory',
    ]) {
      expect(isMoneyPath(path)).toBe(false);
    }
  });


  it('sends a farm role entering a project to the farm, not the money summary', () => {
    expect(projectShellId('/projects/abc')).toBe('abc');
    expect(projectShellId('/projects/abc/livestock')).toBeNull();
    expect(projectShellId('/projects/new')).toBeNull();
  });
});

describe('app navigation by role', () => {
  const sectors = { agriculture: true, livestock: true };

  it('keeps every link for an owner', () => {
    const { main, more } = visibleAppLinks(sectors, true, 'OWNER');
    const hrefs = [...main, ...more].map((link) => link.href);
    expect(hrefs).toContain('/owner');
    expect(hrefs).toContain('/invoices');
    expect(hrefs).toContain('/reports');
  });

  it('removes money destinations from a farm worker and a vet', () => {
    for (const role of ['FARM_WORKER', 'VET']) {
      const { main, more } = visibleAppLinks(sectors, true, role);
      const hrefs = [...main, ...more].map((link) => link.href);
      for (const money of ['/owner', '/invoices', '/journal', '/transactions', '/vat', '/reports', '/portfolios', '/assets', '/intake', '/documents']) {
        expect(hrefs).not.toContain(money);
      }
      expect(hrefs).toContain('/livestock');
      expect(hrefs).toContain('/projects');
      expect(hrefs).toContain('/settings');
    }
  });

  it('keeps money destinations for an office member', () => {
    const { main, more } = visibleAppLinks(sectors, true, 'MEMBER');
    const hrefs = [...main, ...more].map((link) => link.href);
    expect(hrefs).toContain('/invoices');
    expect(hrefs).toContain('/reports');
  });
});
