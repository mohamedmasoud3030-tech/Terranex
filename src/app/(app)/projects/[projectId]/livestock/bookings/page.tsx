import { LivestockAnimalsScreen } from '../animals/page';

/**
 * الحجوزات tab: the same screen as الحيوانات, opened on its bookings section.
 * One screen, one set of numbers: this tab is a door into it, not a copy of it.
 */
export default function LivestockBookingsPage(props: Readonly<{
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>) {
  return <LivestockAnimalsScreen {...props} active="livestock-bookings" />;
}
