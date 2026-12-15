import { useCallback, useEffect, useState } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

export type BookingStatus = 'pending' | 'confirmed' | 'delivered';

export interface LandingBooking {
  id: string;
  name: string;
  phone: string;
  order_type: string | null;
  cut_type: string | null;
  cutting_style: string | null;
  quantity_kg: number | null;
  portion: string | null;
  delivery_date: string | null;
  preferred_time: string | null;
  fulfillment: string | null;
  note: string | null;
  status: string;
  created_at: string;
}

/**
 * حجوزات اللاندينج: بتتقرأ من قاعدة البيانات عن طريق دالة marai_farm.list_landing_bookings،
 * والحالة بتتغير عن طريق marai_farm.set_landing_booking_status.
 */
export function useLandingBookings(refreshTick: number) {
  const [bookings, setBookings] = useState<LandingBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !isSupabaseConfigured) {
      setLoading(false);
      setError('محتاج تكون متصل بالسيرفر عشان تشوف الحجوزات.');
      return;
    }
    const { data, error: rpcError } = await client.rpc('list_landing_bookings');
    if (rpcError) {
      setError('مش قادر أجيب الحجوزات دلوقتي. جرّب تاني بعد شوية.');
      setLoading(false);
      return;
    }
    setBookings((data ?? []) as LandingBooking[]);
    setError(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const setStatus = useCallback(
    async (id: string, status: BookingStatus) => {
      const client = getSupabaseClient();
      if (!client) return;
      setBusyId(id);
      const previous = bookings;
      setBookings((rows) => rows.map((row) => (row.id === id ? { ...row, status } : row)));
      const { error: rpcError } = await client.rpc('set_landing_booking_status', {
        p_id: id,
        p_status: status,
      });
      setBusyId(null);
      if (rpcError) {
        setBookings(previous);
        setError('الحالة ما اتغيرتش. جرّب تاني.');
        return;
      }
      setError(null);
    },
    [bookings],
  );

  const newCount = bookings.filter((row) => row.status === 'pending').length;

  return { bookings, newCount, loading, error, busyId, reload: load, setStatus };
}
