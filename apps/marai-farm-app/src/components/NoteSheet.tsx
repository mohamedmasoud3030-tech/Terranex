import React, { useEffect, useState } from 'react';
import { StickyNote, UserRound } from 'lucide-react';
import { farmRepo } from '../data/repository';
import type { FarmNote } from '../domain/types';
import { getCurrentSession } from '../lib/supabase';
import { formatArabicDate } from '../utils/formatters';
import { BottomSheetModal } from './BottomSheetModal';

interface NoteSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

const AUTHOR_KEY = 'terranex_note_author';

/**
 * تسجيل ملاحظة على المزرعة: النص + اسم اللي كتبها، والاسم بيفضل محفوظ
 * عشان المرة الجاية. الملاحظات بتظهر تحتها باسم كاتبها ووقتها.
 */
export const NoteSheet: React.FC<NoteSheetProps> = ({ isOpen, onClose, onSaved }) => {
  const [author, setAuthor] = useState('');
  const [body, setBody] = useState('');
  const [notes, setNotes] = useState<FarmNote[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setBody('');
    const savedAuthor = window.localStorage.getItem(AUTHOR_KEY);
    if (savedAuthor) setAuthor(savedAuthor);
    else {
      getCurrentSession()
        .then((session) => {
          const email = session?.user?.email ?? '';
          const guessed = (session?.user?.user_metadata?.full_name as string | undefined) || email.split('@')[0] || '';
          setAuthor((prev) => prev || guessed);
        })
        .catch(() => undefined);
    }
    farmRepo.getFarmNotes().then(setNotes).catch(() => setNotes([]));
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      await farmRepo.addFarmNote({ body, author });
      window.localStorage.setItem(AUTHOR_KEY, author.trim());
      setBody('');
      setNotes(await farmRepo.getFarmNotes());
      onSaved?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ الملاحظة');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={onClose}
      title="تسجيل ملاحظة"
      maxWidthClass="sm:max-w-md"
      footer={
        <button
          type="submit"
          form="farm-note-form"
          disabled={saving}
          className="btn btn-primary w-full disabled:opacity-60"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ الملاحظة'}
        </button>
      }
    >
      <form id="farm-note-form" onSubmit={handleSave} className="space-y-3">
        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-sm font-bold text-[#C81E1E]">
            {errorMsg}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#526056] mb-1">اسم الكاتب</label>
          <div className="flex items-center gap-2 px-3 rounded-xl border-2 border-[#CBE4D4] bg-white">
            <UserRound className="w-4 h-4 text-[#15693E] shrink-0" />
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="اكتب اسمك"
              className="w-full min-h-[46px] bg-transparent text-base text-[#141C16] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#526056] mb-1">الملاحظة</label>
          <textarea
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder="اكتب الملاحظة..."
            className="w-full px-3 py-2.5 rounded-xl border-2 border-[#CBE4D4] bg-white text-base text-[#141C16] focus:outline-none focus:border-[#15693E]"
          />
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-[#526056]">آخر الملاحظات</div>
          {notes.length === 0 ? (
            <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3 text-sm text-[#526056]">
              لسه مفيش ملاحظات مسجلة.
            </div>
          ) : (
            <div className="rounded-xl border border-[#E2E6DF] divide-y divide-[#E2E6DF] overflow-hidden">
              {notes.slice(0, 8).map((note) => (
                <div key={note.id} className="p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[#15693E] bg-[#F0F7F3] border border-[#CBE4D4] px-2 py-0.5 rounded-lg">
                      <StickyNote className="w-3.5 h-3.5" />
                      <span>{note.author}</span>
                    </span>
                    <span className="text-xs text-[#526056]">
                      {formatArabicDate(note.created_at.slice(0, 10))}
                    </span>
                  </div>
                  <div className="text-sm text-[#141C16] leading-relaxed whitespace-pre-wrap">
                    {note.body}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </BottomSheetModal>
  );
};
