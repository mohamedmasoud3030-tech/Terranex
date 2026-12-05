'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

export type ProjectNavGroup = {
  id: string;
  label: string;
  items: ReadonlyArray<{ id: string; label: string; href: string }>;
};

const noop = () => () => {};

/**
 * Project sections inside the app sidebar. Rendered by the project layout (which
 * knows the project and its sector) and portalled into the sidebar slot, so the
 * list is exactly `sectionGroupsFor(sector)`: never a hand-copied second list.
 */
export function ProjectSideNav({
  title,
  groups,
  moreGroups = [],
}: {
  title: string;
  groups: ReadonlyArray<ProjectNavGroup>;
  /** Groups folded under one "المزيد" entry (open when one of them is the current page). */
  moreGroups?: ReadonlyArray<ProjectNavGroup>;
}) {
  const pathname = usePathname() ?? '';
  const slot = useSyncExternalStore(
    noop,
    () => document.getElementById('sidebar-project-slot'),
    () => null,
  );
  if (!slot) return null;
  const isCurrent = (item: { href: string }) => pathname === item.href.split('#')[0] && !item.href.includes('#');
  const renderGroup = (group: ProjectNavGroup) => (
    <div className="side-group" key={group.id}>
      <span className="side-group-label">{group.label}</span>
      {group.items.map((item) => (
        <Link key={item.id} href={item.href} aria-current={isCurrent(item) ? 'page' : undefined}>
          {item.label}
        </Link>
      ))}
    </div>
  );
  return createPortal(
    <nav className="side-project" aria-label={`أقسام المشروع: ${title}`}>
      <p className="side-project-title" title={title}>{title}</p>
      {groups.map(renderGroup)}
      {moreGroups.length ? (
        <details className="side-more" open={moreGroups.some((group) => group.items.some(isCurrent)) || undefined}>
          <summary>المزيد</summary>
          {moreGroups.map(renderGroup)}
        </details>
      ) : null}
    </nav>,
    slot,
  );
}
