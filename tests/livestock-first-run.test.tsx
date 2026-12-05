// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { JARGON_BLOCKLIST } from '@/features/plain-language/copy';
import {
  FIRST_RUN_DEFINITIONS,
  FIRST_RUN_SUBTITLE,
  FIRST_RUN_TITLE,
  firstRunHref,
  firstRunProgress,
  firstRunProgressLabel,
  firstRunSteps,
} from '@/features/livestock/first-run';
import { FirstRunCard } from '@/features/livestock/first-run-card';

/**
 * The first-run guide is what a new farm reads before it has any data, so the
 * three steps, their order and their wording are a product contract: the
 * first animal, the first booking, the first slaughter.
 */

const PROJECT = '00000000-0000-4000-8000-000000000001';
const EMPTY = { animals: 0, bookings: 0, slaughter: 0, delivered: 0 };

const source = readFileSync('src/features/livestock/first-run.ts', 'utf8');
const cardSource = readFileSync('src/features/livestock/first-run-card.tsx', 'utf8');

describe('first-run steps', () => {
  it('lists exactly the four steps, in the order a farm does them', () => {
    expect(FIRST_RUN_DEFINITIONS.map((step) => step.id)).toEqual(['animal', 'booking', 'slaughter', 'deliver']);
    expect(FIRST_RUN_DEFINITIONS.map((step) => step.anchor)).toEqual(['register', 'bookings', 'slaughter', 'bookings']);
  });

  it('ends at the money: a slaughter alone does not finish the path', () => {
    const afterSlaughter = firstRunProgress({ animals: 3, bookings: 2, slaughter: 1, delivered: 0 });
    expect(afterSlaughter.complete).toBe(false);
    expect(afterSlaughter.next?.id).toBe('deliver');
    expect(firstRunProgress({ animals: 3, bookings: 2, slaughter: 1, delivered: 1 }).complete).toBe(true);
  });

  it('starts from nothing with every step open and the first one next', () => {
    const progress = firstRunProgress(EMPTY);
    expect(progress.steps.map((step) => step.done)).toEqual([false, false, false, false]);
    expect(progress.done).toBe(0);
    expect(progress.total).toBe(4);
    expect(progress.next?.id).toBe('animal');
    expect(progress.complete).toBe(false);
  });

  it('marks a step done from the farm data alone', () => {
    expect(firstRunSteps({ animals: 3, bookings: 0, slaughter: 0, delivered: 0 }).map((s) => s.done))
      .toEqual([true, false, false, false]);
    expect(firstRunSteps({ animals: 3, bookings: 2, slaughter: 0, delivered: 0 }).map((s) => s.done))
      .toEqual([true, true, false, false]);
    expect(firstRunSteps({ animals: 3, bookings: 2, slaughter: 1, delivered: 1 }).map((s) => s.done))
      .toEqual([true, true, true, true]);
  });

  it('points at the first missing step even when a later one is already done', () => {
    const progress = firstRunProgress({ animals: 0, bookings: 2, slaughter: 1, delivered: 1 });
    expect(progress.next?.id).toBe('animal');
    expect(progress.done).toBe(3);
  });

  it('is complete only when all three exist, and then offers no next step', () => {
    const progress = firstRunProgress({ animals: 3, bookings: 2, slaughter: 1, delivered: 1 });
    expect(progress.complete).toBe(true);
    expect(progress.next).toBeNull();
    expect(firstRunProgressLabel(progress)).toBe('4 من 4');
  });

  it('links each step to the section of the animals screen that owns the form', () => {
    expect(firstRunHref(PROJECT, 'register')).toBe(`/projects/${PROJECT}/livestock/animals#register`);
    expect(firstRunHref(PROJECT, 'bookings')).toBe(`/projects/${PROJECT}/livestock/animals#bookings`);
    expect(firstRunHref(PROJECT, 'slaughter')).toBe(`/projects/${PROJECT}/livestock/animals#slaughter`);
  });

  it('keeps the guide read-only: it never writes and never imports a command', () => {
    for (const forbidden of ['use server', '.rpc(', 'actions', 'fetch(']) {
      expect(source, `first-run.ts must not contain «${forbidden}»`).not.toContain(forbidden);
      expect(cardSource, `first-run-card.tsx must not contain «${forbidden}»`).not.toContain(forbidden);
    }
  });

  it('speaks plainly: no accounting jargon and no internal codes', () => {
    const sentences = [
      FIRST_RUN_TITLE,
      FIRST_RUN_SUBTITLE,
      ...FIRST_RUN_DEFINITIONS.flatMap((step) => [step.title, step.hint]),
    ];
    for (const sentence of sentences) {
      for (const jargon of JARGON_BLOCKLIST) {
        expect(sentence, `«${sentence}» contains jargon «${jargon}»`).not.toContain(jargon);
      }
      expect(sentence, `«${sentence}» carries an internal code`).not.toMatch(/\b(R\d+|BD-|GF-)\w*/);
    }
  });
});

describe('FirstRunCard', () => {
  afterEach(() => cleanup());

  it('renders the three steps with a progress count', () => {
    render(<FirstRunCard projectId={PROJECT} counts={{ animals: 3, bookings: 0, slaughter: 0, delivered: 0 }} hasBatch />);
    expect(screen.getByRole('heading', { name: FIRST_RUN_TITLE })).toBeDefined();
    expect(screen.getByText('1 من 4')).toBeDefined();
    expect(screen.getByText('سجّل أول حيوان')).toBeDefined();
    expect(screen.getByText('سجّل أول حجز')).toBeDefined();
    expect(screen.getByText('سجّل أول ذبح')).toBeDefined();
    expect(screen.getByText('سلّم الحجز')).toBeDefined();
  });

  it('offers one tap per step, and marks the finished one', () => {
    const { container } = render(<FirstRunCard projectId={PROJECT} counts={{ animals: 3, bookings: 0, slaughter: 0, delivered: 0 }} hasBatch />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(4);
    expect(links[0].getAttribute('href')).toBe(`/projects/${PROJECT}/livestock/animals#register`);
    expect(links[1].getAttribute('href')).toBe(`/projects/${PROJECT}/livestock/animals#bookings`);
    expect(container.querySelectorAll('.first-run-step.is-done')).toHaveLength(1);
    expect(container.querySelectorAll('.first-run-step.is-next')).toHaveLength(1);
  });

  it('sends a farm without a batch to the guided start first', () => {
    render(<FirstRunCard projectId={PROJECT} counts={EMPTY} hasBatch={false} />);
    expect(screen.getByRole('link', { name: 'افتح الخطوات الأولى' }).getAttribute('href')).toBe(
      `/setup?project=${PROJECT}`,
    );
  });

  it('disappears once the four steps are done, so a working farm carries no onboarding', () => {
    const { container } = render(
      <FirstRunCard projectId={PROJECT} counts={{ animals: 3, bookings: 2, slaughter: 1, delivered: 1 }} hasBatch />,
    );
    expect(container.innerHTML).toBe('');
  });
});
