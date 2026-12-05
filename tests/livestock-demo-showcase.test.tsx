// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { JARGON_BLOCKLIST } from '@/features/plain-language/copy';
import {
  DEMO_ANIMAL_NUMBERS,
  DEMO_BOOKINGS,
  DEMO_COPY,
  DEMO_HEADCOUNT,
  DEMO_HIDDEN_COOKIE,
  DEMO_PROJECT_REFERENCE,
  demoClearSchema,
  demoFillSchema,
  isDemoProjectReference,
  withoutHiddenDemo,
} from '@/features/livestock/demo-showcase';
import { DemoShowcaseCard } from '@/features/livestock/demo-showcase-card';

/**
 * The demo showcase is the one place the product writes sample rows into a
 * real database, so its boundaries are a safety contract:
 *
 * 1. everything it writes belongs to a `DEMO…` project (the banner keys on it);
 * 2. it writes through the product's own commands — no new write path;
 * 3. it never deletes a row: clearing hides the demo farm instead.
 */

const actions = readFileSync('src/features/livestock/demo-actions.ts', 'utf8');
const code = actions
  .split('\n')
  .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*'))
  .join('\n');

const PROJECT = '00000000-0000-4000-8000-000000000001';
const ORG = '00000000-0000-4000-8000-000000000002';

describe('demo showcase content', () => {
  it('lives in a project the demo banner can recognise', () => {
    expect(DEMO_PROJECT_REFERENCE.startsWith('DEMO')).toBe(true);
    expect(isDemoProjectReference(DEMO_PROJECT_REFERENCE)).toBe(true);
    expect(isDemoProjectReference('LS-2026-01')).toBe(false);
    expect(isDemoProjectReference(null)).toBe(false);
  });

  it('shows a batch of three numbered animals and two bookings', () => {
    expect(DEMO_HEADCOUNT).toBe(3);
    expect([...DEMO_ANIMAL_NUMBERS]).toEqual(['101', '102', '103']);
    expect(DEMO_BOOKINGS).toHaveLength(2);
    expect(DEMO_BOOKINGS.map((booking) => booking.portion)).toEqual(['QUARTER', 'HALF']);
    for (const booking of DEMO_BOOKINGS) {
      expect(Number(booking.price)).toBeGreaterThan(0);
      expect(Number(booking.deposit)).toBeGreaterThan(0);
      expect(Number(booking.deposit)).toBeLessThan(Number(booking.price));
    }
  });

  it('says it is a sample on the card, in plain words', () => {
    const sentences = Object.values(DEMO_COPY);
    for (const sentence of sentences) {
      for (const jargon of JARGON_BLOCKLIST) {
        expect(sentence, `«${sentence}» contains jargon «${jargon}»`).not.toContain(jargon);
      }
    }
    expect(DEMO_COPY.clearBody).toContain('مش حسابات حقيقية');
  });
});

describe('demo showcase commands', () => {
  it('uses the product commands only, never a table write of its own', () => {
    expect(code).not.toMatch(/\.from\(\s*'/);
    expect(code).not.toMatch(/(db|client)\.delete\(/);
    expect(code).not.toMatch(/(db|client)\.update\(/);
    expect(code).not.toMatch(/(db|client)\.insert\(/);
  });

  it('calls a known, small set of database commands and nothing else', () => {
    const allowed = new Set([
      'create_investment_project',
      'create_livestock_profile',
      'create_livestock_site',
      'create_project_cash_account',
      'create_livestock_herd',
      'create_livestock_cohort',
      'transition_livestock_cohort',
      'register_livestock_animal',
      'create_livestock_slaughter_booking',
      'cancel_livestock_slaughter_booking',
    ]);
    const calls = [...code.matchAll(/call\(db, '([a-z_]+)'/g)].map((match) => match[1]);
    for (const name of calls) expect(allowed.has(name), `unexpected command ${name}`).toBe(true);
    // The three farm-setup commands run from a small table of steps, not a literal call.
    for (const name of ['create_livestock_profile', 'create_livestock_site', 'create_project_cash_account']) {
      expect(code, `${name} must be part of the setup steps`).toContain(`'${name}'`);
    }
  });

  it('clears by cancelling and hiding, never by deleting', () => {
    expect(code).toContain('cancel_livestock_slaughter_booking');
    expect(code).toContain('DEMO_CLEAR_REASON');
    expect(code).toContain('hideDemoProject');
    expect(code).not.toMatch(/drop |truncate /i);
  });

  it('refuses to clear a project that does not belong to the organization', () => {
    expect(code).toContain('project.organization_id !== organizationId');
  });

  it('validates its input before touching the database', () => {
    expect(demoFillSchema.safeParse({ organizationId: ORG, nonce: 'demo-nonce-0001' }).success).toBe(true);
    expect(demoFillSchema.safeParse({ organizationId: 'not-a-uuid', nonce: 'demo-nonce-0001' }).success).toBe(false);
    expect(demoFillSchema.safeParse({ organizationId: ORG, nonce: 'short' }).success).toBe(false);
    expect(demoClearSchema.safeParse({ organizationId: ORG, projectId: PROJECT }).success).toBe(true);
    expect(demoClearSchema.safeParse({ organizationId: ORG }).success).toBe(false);
  });
});

describe('hiding a cleared demo farm', () => {
  const projects = [{ id: PROJECT }, { id: 'other-project' }];

  it('drops only the hidden demo project from a list', () => {
    expect(withoutHiddenDemo(projects, PROJECT)).toEqual([{ id: 'other-project' }]);
  });

  it('leaves the list untouched when nothing is hidden', () => {
    expect(withoutHiddenDemo(projects, null)).toEqual(projects);
  });

  it('keeps the cookie name stable, because it is the only persisted trace', () => {
    expect(DEMO_HIDDEN_COOKIE).toBe('terranex_demo_hidden');
  });
});

describe('DemoShowcaseCard', () => {
  afterEach(() => cleanup());

  it('offers the fill button on an empty farm', () => {
    render(<DemoShowcaseCard mode="fill" organizationId={ORG} nonce="demo-nonce-0001" />);
    expect(screen.getByRole('button', { name: DEMO_COPY.fillButton })).toBeDefined();
    expect(screen.getByText(DEMO_COPY.fillBody)).toBeDefined();
  });

  it('offers the clear button on the demo farm itself', () => {
    render(<DemoShowcaseCard mode="clear" organizationId={ORG} projectId={PROJECT} nonce="demo-nonce-0001" />);
    expect(screen.getByRole('button', { name: DEMO_COPY.clearButton })).toBeDefined();
    expect(screen.getByText(DEMO_COPY.clearBody)).toBeDefined();
  });
});
