/**
 * The barn ledger, as the screens and the database agree on it.
 *
 * A pen movement always has a direction, and the direction decides which
 * reasons make sense: a head coming into a barn was born, bought, or arrived
 * for some other reason; a head leaving one was sold, slaughtered, died, or left
 * for some other reason; a head going from one barn to another only moved.
 * The database enforces the same table, so these helpers exist to keep the form
 * from offering a reason the write would refuse.
 */

export const PEN_MOVE_REASONS = [
  'BIRTH',
  'PURCHASE',
  'SALE',
  'SLAUGHTER',
  'DEATH',
  'TRANSFER',
  'OTHER',
] as const;

export type PenMoveReason = (typeof PEN_MOVE_REASONS)[number];

export const PEN_REASON_LABEL: Record<PenMoveReason, string> = {
  BIRTH: 'ولادة',
  PURCHASE: 'شراء',
  SALE: 'بيع',
  SLAUGHTER: 'ذبح',
  DEATH: 'نفوق',
  TRANSFER: 'نقل من عنبر لعنبر',
  OTHER: 'سبب آخر',
};

export type PenDirection = 'IN' | 'OUT';

export const PEN_DIRECTION_LABEL: Record<PenDirection, string> = {
  IN: 'دخل',
  OUT: 'خرج',
};

/**
 * The reasons the barn ledger accepts once the target is known: a chosen barn
 * means the head arrives (birth, purchase, a move, or another reason), and no
 * barn means the head leaves the barn it stands in (sale, slaughter, death, or
 * another reason).
 */
export function penReasonsForTarget(hasTarget: boolean): PenMoveReason[] {
  return hasTarget
    ? ['BIRTH', 'PURCHASE', 'TRANSFER', 'OTHER']
    : ['SALE', 'SLAUGHTER', 'DEATH', 'OTHER'];
}

export type PenCapacity = Readonly<{
  heads: number;
  capacity: number | null;
  over: boolean;
  text: string;
}>;

/**
 * How full a barn is, said plainly. A barn with no capacity set is not "full";
 * it just has no number to compare against, and the count still stands.
 */
export function penCapacity(heads: number, capacity: number | null): PenCapacity {
  const counted = Number.isFinite(heads) && heads > 0 ? heads : 0;
  const over = capacity !== null && capacity > 0 && counted > capacity;
  const text = capacity === null || capacity <= 0
    ? `${counted} رأس`
    : `${counted} من ${capacity} رأس`;
  return { heads: counted, capacity, over, text };
}

export type PenFlowRow = Readonly<{
  direction: PenDirection;
  reason: string;
  heads: number;
}>;

export type PenFlow = Readonly<{
  inHeads: number;
  outHeads: number;
  byDirection: Readonly<Record<PenDirection, readonly PenFlowRow[]>>;
}>;

/**
 * The barn's in and out totals, split by reason, in the order the owner reads
 * them: what came in first, then what went out.
 */
export function penFlow(rows: readonly PenFlowRow[]): PenFlow {
  const byDirection: Record<PenDirection, PenFlowRow[]> = { IN: [], OUT: [] };
  let inHeads = 0;
  let outHeads = 0;
  for (const row of rows) {
    const direction: PenDirection = row.direction === 'OUT' ? 'OUT' : 'IN';
    const heads = Number.isFinite(row.heads) ? row.heads : 0;
    byDirection[direction].push({ ...row, heads });
    if (direction === 'IN') inHeads += heads;
    else outHeads += heads;
  }
  return { inHeads, outHeads, byDirection };
}

/** "دخل 12 (شراء 10، ولادة 2) · خرج 3 (نفوق 2، ذبح 1)" */
export function penFlowText(flow: PenFlow): string {
  const part = (direction: PenDirection) => {
    const rows = flow.byDirection[direction];
    if (rows.length === 0) return '';
    const detail = rows
      .map((row) => `${PEN_REASON_LABEL[row.reason as PenMoveReason] ?? row.reason} ${row.heads}`)
      .join('، ');
    return `${PEN_DIRECTION_LABEL[direction]} ${direction === 'IN' ? flow.inHeads : flow.outHeads} (${detail})`;
  };
  return [part('IN'), part('OUT')].filter(Boolean).join(' · ');
}

/**
 * Numbers typed the way the farm types them: one per line or separated by
 * commas and Arabic commas, with any spacing. The database compares numbers
 * after dropping spaces and hyphens and folding case, so "PN-7" and "pn 7" are
 * one head; "7" and "007" stay two, exactly as the farm wrote them.
 */
export function parsePenNumbers(text: string | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of (text ?? '').split(/[\n,،;؛]+/)) {
    const value = raw.trim();
    if (!value) continue;
    const key = value.toUpperCase().replace(/[\s-]+/g, '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export type PenHead = Readonly<{
  animal_id: string;
  owner_number: string;
  sex: string;
  species: string;
}>;

export type PenHeadsSummary = Readonly<{
  total: number;
  females: number;
  males: number;
  unknownSex: number;
  bySpecies: readonly Readonly<{ species: string; heads: number }>[];
}>;

/**
 * What stands in a barn, said in the owner's terms: how many are females
 * (نتاية), how many are males, and how the species split. The barn itself
 * carries no animal type - his labels for a barn stay his name for it, and the
 * sex and species come from the animals actually standing there.
 */
export function penHeadsSummary(heads: readonly PenHead[]): PenHeadsSummary {
  let females = 0;
  let males = 0;
  let unknownSex = 0;
  const species = new Map<string, number>();
  for (const head of heads) {
    if (head.sex === 'FEMALE') females += 1;
    else if (head.sex === 'MALE') males += 1;
    else unknownSex += 1;
    const key = head.species ?? '';
    species.set(key, (species.get(key) ?? 0) + 1);
  }
  const bySpecies = [...species.entries()]
    .map(([key, value]) => ({ species: key, heads: value }))
    .sort((a, b) => b.heads - a.heads || a.species.localeCompare(b.species));
  return { total: heads.length, females, males, unknownSex, bySpecies };
}

export type PenHeadFilter = Readonly<{ sex: string | null; species: string | null }>;

/** The heads inside a barn, narrowed by the sex and species the owner picked. */
export function filterPenHeads(
  heads: readonly PenHead[],
  filter: PenHeadFilter,
): PenHead[] {
  return heads.filter((head) =>
    (filter.sex === null || head.sex === filter.sex) &&
    (filter.species === null || head.species === filter.species));
}
