import { barPercent, linePoints, widest } from './chart-geometry';

export type BarSeries = { name: string; value: string; display?: string };
export type BarGroup = { label: string; series: readonly BarSeries[] };

/**
 * Horizontal bars, one group per row. A bar's length is layout only; the number
 * printed on it is the string the database returned (already formatted by the caller).
 * With `display` left out the bar prints no number, for charts whose figures sit in the table below.
 */
export function BarChart({ title, groups, seriesNames, empty }: Readonly<{
  title: string;
  groups: readonly BarGroup[];
  seriesNames: readonly string[];
  empty: string;
}>) {
  if (groups.length === 0) return <p className="muted">{empty}</p>;
  const max = widest(groups.flatMap((group) => group.series.map((s) => s.value)));
  return (
    <figure className="farm-chart" aria-label={title}>
      <figcaption>{title}</figcaption>
      {seriesNames.length > 1 ? (
        <p className="farm-chart-legend">
          {seriesNames.map((name, index) => (
            <span key={name}><i className={`farm-dot farm-dot-${index}`} aria-hidden="true" />{name}</span>
          ))}
        </p>
      ) : null}
      <ul className="farm-bars">
        {groups.map((group) => (
          <li key={group.label}>
            <b>{group.label}</b>
            {group.series.map((s, index) => (
              <div className="farm-bar-row" key={s.name}>
                <span className={`farm-bar farm-bar-${index}`} style={{ width: `${barPercent(s.value, max)}%` }} role="img"
                  aria-label={`${s.name}: ${s.display ?? s.value}`} />
                {s.display ? <strong className="farm-bar-num">{s.display}</strong> : null}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </figure>
  );
}

export type WeightPoint = { label: string; value: string };

/** One line, at most six points, the number printed above each point. */
export function LineChart({ title, points, unit, empty }: Readonly<{
  title: string;
  points: readonly WeightPoint[];
  unit: string;
  empty: string;
}>) {
  if (points.length === 0) return <p className="muted">{empty}</p>;
  const width = 340;
  const height = 190;
  const coords = linePoints(points.map((p) => p.value), width, height, 34);
  const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  return (
    <figure className="farm-chart" aria-label={title}>
      <figcaption>{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="farm-line" role="img" aria-label={title}>
        {points.length > 1 ? <path d={path} className="farm-line-path" fill="none" /> : null}
        {coords.map((c, i) => (
          <g key={`${points[i].label}-${i}`}>
            <circle cx={c.x} cy={c.y} r="5" className="farm-line-dot" />
            <text x={c.x} y={c.y - 11} textAnchor="middle" className="farm-line-value">{points[i].value}</text>
            <text x={c.x} y={height - 8} textAnchor="middle" className="farm-line-label">{points[i].label}</text>
          </g>
        ))}
      </svg>
      <p className="muted farm-chart-unit">{unit}</p>
    </figure>
  );
}
