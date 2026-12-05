/**
 * Money routes: the surfaces that carry amounts, costs, capital or profit.
 *
 * A farm worker or a vet who opens one of these by URL must not see an empty
 * screen full of zeros — that reads as "the money is zero", which is a lie.
 * The app shell answers with one clear message instead, and the database
 * refuses the rows behind it anyway.
 */
const MONEY_ROUTE_PATTERNS: ReadonlyArray<RegExp> = [
  /^\/owner(\/|$)/,
  /^\/portfolios(\/|$)/,
  /^\/assets(\/|$)/,
  /^\/invoices(\/|$)/,
  /^\/journal(\/|$)/,
  /^\/transactions(\/|$)/,
  /^\/documents(\/|$)/,
  /^\/vat(\/|$)/,
  /^\/reports(\/|$)/,
  /^\/intake(\/|$)/,
  /^\/projects\/[^/]+\/(overview|costs|cash|adjustments|revenue|close|funding|terms|investors|budget|integrity|procurement|pilot|controls|governance)(\/|$)/,
  /^\/projects\/[^/]+\/livestock\/(money|batch-money|report|tables)(\/|$)/,
];

/** The project shell summarises capital, cash and result; it is money too. */
const PROJECT_SHELL = /^\/projects\/([^/]+)$/;

export function isMoneyPath(pathname: string): boolean {
  return MONEY_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
}

/**
 * A farm role entering a project lands on the farm, not on the project's
 * money summary: the project shell redirects to its livestock section.
 */
export function projectShellId(pathname: string): string | null {
  const match = PROJECT_SHELL.exec(pathname);
  if (!match) return null;
  const id = match[1];
  if (id === 'new') return null;
  return id;
}
