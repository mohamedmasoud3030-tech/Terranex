/**
 * The synthetic preview fixtures, shared with the offline UI harness so the
 * hosted demo and the local screenshots tell the same story.
 *
 * Imported lazily, only when demo mode is on, so a normal build never carries
 * this data into the application.
 */
// @ts-expect-error - plain ESM fixture module shared with scripts/ui-preview
import { fixtures, DEMO_USER } from '../../scripts/ui-preview/fixtures.mjs';

import type { DemoTable } from './postgrest';

export const demoUser = DEMO_USER as { id: string; email: string };

const demo = fixtures as { populated: DemoTable; empty: DemoTable };

export function demoTables(scenario: 'populated' | 'empty' = 'populated'): DemoTable {
  return scenario === 'empty' ? demo.empty : demo.populated;
}
