// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { QuickEntryFab } from '@/app/(app)/projects/[projectId]/livestock/quick-entry-fab';

/**
 * Quick entry on the farm screens.
 *
 * The button lives on every farm page, so the things that matter are the ones a
 * regression would break everywhere at once: it stays out of the way while
 * reading, it opens and closes with the expected keys, and the sheet offers the
 * forms the screens already own instead of a second way to record a fact.
 */

const fab = (heads: { id: string; number: string; weightKg: string | null; readiness: string }[] = []) => (
  <QuickEntryFab
    organizationId="org-1"
    projectId="prj-1"
    today="2026-12-08"
    commandNonce="nonce-1"
    heads={heads}
    links={[{ href: '/projects/prj-1/livestock/operations#health', label: 'واقعة صحية' }]}
  />
);

describe('QuickEntryFab', () => {
  afterEach(() => cleanup());

  it('shows one button while reading and opens the sheet on a tap', () => {
    render(fab());
    const button = screen.getByRole('button', { name: 'تسجيل سريع' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(button);

    expect(screen.getByRole('dialog', { name: 'تسجيل سريع' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'تسجيل سريع' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('closes on Escape and on the backdrop', () => {
    render(fab());
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل سريع' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'تسجيل سريع' }));
    fireEvent.click(screen.getByRole('presentation'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers weight and cost from the sheet and links the rest to their screens', () => {
    render(fab());
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل سريع' }));
    expect(screen.getByRole('button', { name: 'وزن' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'علف أو علاج أو نقل' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'واقعة صحية' }).getAttribute('href'))
      .toBe('/projects/prj-1/livestock/operations#health');

    fireEvent.click(screen.getByRole('button', { name: 'وزن' }));
    expect(screen.getByRole('button', { name: 'وزن' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('mounts only inside a livestock project', () => {
    const layout = readFileSync('src/app/(app)/projects/[projectId]/layout.tsx', 'utf8');
    expect(layout).toContain("from './livestock/quick-entry'");
    expect(layout).toContain("project?.sector === 'LIVESTOCK'");
    expect(layout).toContain('<QuickEntry organizationId={project.organization_id} projectId={projectId} />');
  });
});
