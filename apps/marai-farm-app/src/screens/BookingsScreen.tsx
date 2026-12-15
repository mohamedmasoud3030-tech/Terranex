import React from 'react';
import { CalendarDays, Clock, Phone, RefreshCw, Scissors, Scale, Truck } from 'lucide-react';
import type { BookingStatus, LandingBooking } from '../hooks/useLandingBookings';

interface BookingsScreenProps {
  bookings: LandingBooking[];
  newCount: number;
  loading: boolean;
  error: string | null;
  busyId: string | null;
  onSetStatus: (id: string, status: BookingStatus) => void;
  onReload: () => void;
}

const STATUS_ORDER: BookingStatus[] = ['pending', 'confirmed', 'delivered'];

const STATUS_LABEL: Record<BookingStatus, string> = {
  pending: 'جديد',
  confirmed: 'اتأكد',
  delivered: 'اتسلّم',
};

const STATUS_CHIP: Record<BookingStatus, string> = {
  pending: 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]',
  confirmed: 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]',
  delivered: 'bg-[#EEF3F6] border-[#CBD9E2] text-[#3F5A6B]',
};

const FULFILLMENT_LABEL: Record<string, string> = {
  pickup: 'استلام من الفرع',
  delivery: 'توصيل',
};

function normalizeStatus(status: string): BookingStatus {
  if (status === 'confirmed' || status === 'delivered') return status;
  return 'pending';
}

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
}

const Detail: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2F3A32]">
    <span className="text-[#526056]">{icon}</span>
    {children}
  </span>
);

export const BookingsScreen: React.FC<BookingsScreenProps> = ({
  bookings,
  newCount,
  loading,
  error,
  busyId,
  onSetStatus,
  onReload,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#141C16]">الحجوزات</h1>
          <p className="text-xs font-bold text-[#526056] mt-1">
            حجوزات جاية من صفحة الحجز على الموقع
          </p>
        </div>
        <div className="flex items-center gap-2">
          {newCount > 0 && (
            <span className="min-w-[28px] h-7 px-2 rounded-full bg-[#C2410C] text-white text-sm font-extrabold flex items-center justify-center">
              {newCount}
            </span>
          )}
          <button
            type="button"
            onClick={onReload}
            aria-label="تحديث الحجوزات"
            className="min-h-[40px] min-w-[44px] rounded-2xl border border-[#E2E6DF] bg-white text-[#15693E] flex items-center justify-center"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-bold text-[#C81E1E]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-28 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
          <div className="h-28 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-[#E2E6DF] bg-white px-4 py-8 text-center">
          <p className="text-sm font-bold text-[#2F3A32]">مفيش حجوزات لسه</p>
          <p className="text-xs text-[#526056] mt-1">أول ما حد يحجز من الموقع هيظهر هنا.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((booking) => {
            const status = normalizeStatus(booking.status);
            const busy = busyId === booking.id;
            return (
              <div key={booking.id} className="rounded-2xl border border-[#E2E6DF] bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-[#141C16] truncate">{booking.name}</p>
                    <p className="text-xs font-bold text-[#526056] mt-0.5" dir="ltr">
                      {booking.phone}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full border text-xs font-extrabold ${STATUS_CHIP[status]}`}
                  >
                    {STATUS_LABEL[status]}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {booking.order_type && <Detail icon={<Scissors className="w-3.5 h-3.5" />}>{booking.order_type}</Detail>}
                  {booking.cut_type && <Detail icon={<Scissors className="w-3.5 h-3.5" />}>{booking.cut_type}</Detail>}
                  {booking.cutting_style && <Detail icon={<Scissors className="w-3.5 h-3.5" />}>{booking.cutting_style}</Detail>}
                  {booking.quantity_kg ? (
                    <Detail icon={<Scale className="w-3.5 h-3.5" />}>{`${booking.quantity_kg} كجم`}</Detail>
                  ) : null}
                  {booking.portion && <Detail icon={<Scale className="w-3.5 h-3.5" />}>{booking.portion}</Detail>}
                  {booking.delivery_date && (
                    <Detail icon={<CalendarDays className="w-3.5 h-3.5" />}>{formatDate(booking.delivery_date)}</Detail>
                  )}
                  {booking.preferred_time && <Detail icon={<Clock className="w-3.5 h-3.5" />}>{booking.preferred_time}</Detail>}
                  {booking.fulfillment && (
                    <Detail icon={<Truck className="w-3.5 h-3.5" />}>
                      {FULFILLMENT_LABEL[booking.fulfillment] ?? booking.fulfillment}
                    </Detail>
                  )}
                </div>

                {booking.note && (
                  <p className="rounded-xl bg-[#F7F8F6] px-3 py-2 text-xs font-bold text-[#2F3A32] leading-relaxed">
                    {booking.note}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <a
                    href={`tel:${booking.phone.replace(/[^+0-9]/g, '')}`}
                    className="min-h-[40px] px-4 rounded-2xl bg-[#15693E] text-white text-sm font-extrabold flex items-center gap-2"
                  >
                    <Phone className="w-4 h-4" />
                    اتصل
                  </a>
                  {STATUS_ORDER.map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={busy || option === status}
                      onClick={() => onSetStatus(booking.id, option)}
                      className={`min-h-[40px] px-3 rounded-2xl border text-sm font-bold disabled:opacity-60 ${
                        option === status
                          ? STATUS_CHIP[option]
                          : 'bg-white border-[#E2E6DF] text-[#2F3A32]'
                      }`}
                    >
                      {STATUS_LABEL[option]}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
