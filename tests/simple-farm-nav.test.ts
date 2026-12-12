import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_LINKS, FULL_DASHBOARD_LINK, visibleAppLinks } from '@/shared/ui/nav-config';
import { sectionGroupsFor, sidebarGroupsFor } from '@/features/workspace/nav';
import { FARM_ACTIONS, farmActionHref, farmToday } from '@/features/livestock/farm-today';

const ALL = { agriculture: true, livestock: true };

const HIDDEN_FROM_FARM_MENU = ['/portfolios', '/assets', '/journal', '/transactions', '/documents', '/vat'];

describe('livestock edition: app navigation', () => {
  it('shows three links in the open and folds the rest under المزيد', () => {
    const { main, more } = visibleAppLinks({ agriculture: false, livestock: true }, true);
    expect(main.map((l) => l.href)).toEqual(['/', '/livestock', '/projects']);
    expect(main[0].label).toBe('الرئيسية');
    expect(more.map((l) => l.href)).toContain('/invoices');
    expect(more.map((l) => l.href)).toContain('/reports');
    expect(more.map((l) => l.href)).toContain('/settings');
    expect(more[0]).toBe(FULL_DASHBOARD_LINK);
  });

  it('removes the six accounting pages from the menu and keeps the pages', () => {
    const { main, more } = visibleAppLinks({ agriculture: false, livestock: true }, true);
    const shown = [...main, ...more].map((l) => l.href);
    for (const hidden of HIDDEN_FROM_FARM_MENU) {
      expect(shown, hidden).not.toContain(hidden);
      expect(APP_LINKS.find((l) => l.href === hidden)?.livestockHidden, hidden).toBe(true);
      // The route and its page stay exactly where they were.
      expect(existsSync(`src/app/(app)${hidden}/page.tsx`), hidden).toBe(true);
    }
  });

  it('keeps الأطراف in the farm menu on every width', () => {
    const { more } = visibleAppLinks({ agriculture: false, livestock: true }, true);
    expect(more.map((l) => l.href)).toContain('/parties');
    // The phone menu renders exactly this list; only the full-product strip
    // declares the link itself, so it cannot appear twice in the fold.
    const nav = readFileSync('src/shared/ui/app-nav.tsx', 'utf8');
    expect(nav.match(/label: 'الأطراف'/g) ?? []).toHaveLength(1);
  });

  it('never drops a destination it means to show', () => {
    const { main, more } = visibleAppLinks({ agriculture: false, livestock: true }, true);
    const reached = new Set([...main, ...more].map((l) => l.href));
    for (const link of APP_LINKS) {
      if (link.href === '/inventory') continue; // agriculture-only, hidden by the edition as before
      if (link.livestockHidden) continue; // hidden by decision; the page and route stay
      expect(reached.has(link.href)).toBe(true);
    }
  });

  it('keeps the full product flat and unchanged', () => {
    const { main, more } = visibleAppLinks(ALL, false);
    expect(more).toEqual([]);
    expect(main).toHaveLength(APP_LINKS.length);
    expect(main[0].label).toBe('لوحة الإدارة');
    // The full product still lists every page, hidden ones included.
    expect(main.map((l) => l.href)).toEqual(expect.arrayContaining(HIDDEN_FROM_FARM_MENU));
  });
});

describe('livestock edition: home and the farm dashboard are one screen', () => {
  const farm = readFileSync('src/app/(app)/livestock/page.tsx', 'utf8');
  const home = readFileSync('src/app/(app)/page.tsx', 'utf8');

  it('renders the farm home above the farm summary', () => {
    // The farm screen passes the already-loaded dashboard input into FarmHome,
    // so the assertion matches the element whatever props it carries.
    expect(farm).toMatch(/<FarmHome\b/);
    expect(farm.search(/<FarmHome\b/)).toBeLessThan(farm.indexOf('farm-summary-title'));
  });

  it('sends «الرئيسية» to the farm app in the livestock edition', () => {
    // The home link now opens the new farm app itself (/farm), which owns the
    // barns, the herd and the four tabs; the old dashboard is archived.
    expect(home).toMatch(/isLivestockEdition\(\)[\s\S]*redirect\('\/farm'\)/);
  });

  it('keeps print and the CSV export on the merged screen', () => {
    expect(farm).toContain('<PrintButton />');
    expect(farm).toContain('exportHref(dashboard)');
    expect(farm).toContain('تصدير CSV');
  });
});

describe('livestock project sidebar', () => {
  it('shows the phase-one farm tabs and folds nothing', () => {
    const { primary, more } = sidebarGroupsFor('LIVESTOCK');
    expect(primary.map((g) => g.label)).toEqual(['الرئيسية', 'الحيوانات', 'الفلوس']);
    expect(primary.map((g) => g.sections[0].href('p1'))).toEqual([
      '/projects/p1/livestock',
      '/projects/p1/livestock/animals',
      '/projects/p1/livestock/money',
    ]);
    expect(more).toEqual([]);
  });

  it('is a presentation of sectionGroupsFor: nothing added, nothing lost', () => {
    for (const sector of ['REAL_ESTATE', 'AGRICULTURE', 'LIVESTOCK'] as const) {
      const { primary, more } = sidebarGroupsFor(sector);
      const shown = [...primary, ...more].flatMap((g) => g.sections.map((s) => s.id)).sort();
      const all = sectionGroupsFor(sector).flatMap((g) => g.sections.map((s) => s.id)).sort();
      expect(shown).toEqual(all);
    }
    expect(sidebarGroupsFor('REAL_ESTATE').more).toEqual([]);
  });
});

describe('farm home', () => {
  const page = readFileSync('src/app/(app)/projects/[projectId]/livestock/page.tsx', 'utf8');

  it('has exactly the four daily buttons: sale, birth, death, slaughter', () => {
    expect(FARM_ACTIONS.map((a) => a.label)).toEqual(['بيع', 'ولادة', 'نفوق', 'ذبح']);
  });

  it('points every button at a real section: the farm page, or the animals page for slaughter', () => {
    const animals = readFileSync('src/app/(app)/projects/[projectId]/livestock/animals/page.tsx', 'utf8');
    for (const action of FARM_ACTIONS) {
      const id = action.anchor.slice(1);
      const host = action.path ? animals : page;
      expect(host).toContain(`id="${id}"`);
      expect(farmActionHref('p1', action)).toBe(`/projects/p1${action.path ?? '/livestock'}${action.anchor}`);
    }
  });

  it('opens the panel that holds each section', () => {
    expect(page).toContain("'#births': '#headcount'");
    expect(page).toContain("'#deaths': '#headcount'");
    expect(page).toContain("'#sales': '#trade'");
  });

  it('counts only today: heads now, births, deaths and sales of the day', () => {
    const today = '2026-12-05';
    const n = farmToday(
      {
        headsNow: 120,
        periodBirthsHeads: 3,
        periodMortalityHeads: 1,
        periodSlaughterHeads: 2,
        activity: [
          { kind: 'SALE', at: '2026-12-05', projectName: '', cohortReference: '', label: '', detail: '' },
          { kind: 'SALE', at: '2026-12-04', projectName: '', cohortReference: '', label: '', detail: '' },
          { kind: 'FEED', at: '2026-12-05', projectName: '', cohortReference: '', label: '', detail: '' },
        ],
      },
      today,
    );
    expect(n).toEqual({ headsNow: 120, birthsToday: 3, deathsToday: 1, slaughterToday: 2, salesToday: 1 });
  });
});
