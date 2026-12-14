import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, StickyNote, UserRound } from 'lucide-react';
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

/** أسماء اللي بيكتبوا الملاحظات — اختيار مش كتابة حرة. */
export const NOTE_AUTHORS = ['محمد', 'عبدالله', 'الحاج بدر'] as const;
export type NoteAuthor = (typeof NOTE_AUTHORS)[number];
const DEFAULT_AUTHOR: NoteAuthor = 'محمد';

/**
 * تسجيل ملاحظة على المزرعة: النص + اسم اللي كتبها، والاسم بيفضل محفوظ
 * عشان المرة الجاية. الملاحظات بتظهر تحتها باسم كاتبها ووقتها.
 */
export const NoteSheet: React.FC<NoteSheetProps> = ({ isOpen, onClose, onSaved }) => {
  const [author, setAuthor] = useState<NoteAuthor>(DEFAULT_AUTHOR);
  const [body, setBody] = useState('');
  const [notes, setNotes] = useState<FarmNote[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setBody('');
    setAudioUrl(null);
    setRecordSeconds(0);
    const savedAuthor = window.localStorage.getItem(AUTHOR_KEY);
    if (savedAuthor && (NOTE_AUTHORS as readonly string[]).includes(savedAuthor)) {
      setAuthor(savedAuthor as NoteAuthor);
    } else {
      setAuthor(DEFAULT_AUTHOR);
    }
    farmRepo.getFarmNotes().then(setNotes).catch(() => setNotes([]));
  }, [isOpen]);

  const stopRecording = () => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecording(false);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('المتصفح ده مش بيدعم التسجيل');
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => setAudioUrl(typeof reader.result === 'string' ? reader.result : null);
        reader.readAsDataURL(blob);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((prev) => prev + 1), 1000);
    } catch (err) {
      setRecording(false);
      setErrorMsg(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'لازم تسمح للتطبيق باستخدام الميكروفون عشان تسجل ملاحظة صوتية'
          : err instanceof Error
            ? err.message
            : 'تعذر بدء التسجيل',
      );
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      await farmRepo.addFarmNote({ body, author, audioDataUrl: audioUrl });
      window.localStorage.setItem(AUTHOR_KEY, author);
      setBody('');
      setAudioUrl(null);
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
          <label className="flex items-center gap-1.5 text-xs font-semibold text-[#526056] mb-1">
            <UserRound className="w-3.5 h-3.5 text-[#15693E]" />
            <span>الملاحظة باسم مين؟</span>
          </label>
          <div className="seg">
            {NOTE_AUTHORS.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => setAuthor(name)}
                aria-pressed={author === name}
                className={`seg-item ${author === name ? 'seg-item-active' : ''}`}
              >
                {name}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#526056] mb-1">الملاحظة</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder="اكتب الملاحظة..."
            className="w-full px-3 py-2.5 rounded-xl border-2 border-[#CBE4D4] bg-white text-base text-[#141C16] focus:outline-none focus:border-[#15693E]"
          />
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold text-[#526056]">ملاحظة صوتية (اختياري)</div>
          <div className="btn-row">
            {!recording ? (
              <button type="button" onClick={startRecording} className="btn btn-secondary">
                <Mic className="w-4 h-4 text-[#C81E1E]" />
                <span>تسجيل صوت</span>
              </button>
            ) : (
              <button type="button" onClick={stopRecording} className="btn btn-danger">
                <Square className="w-4 h-4" />
                <span>إيقاف ({recordSeconds} ث)</span>
              </button>
            )}
            {audioUrl ? (
              <button
                type="button"
                onClick={() => setAudioUrl(null)}
                className="btn btn-secondary"
              >
                <Trash2 className="w-4 h-4 text-[#C81E1E]" />
                <span>مسح الصوت</span>
              </button>
            ) : null}
          </div>
          {audioUrl ? (
            <audio controls src={audioUrl} className="w-full" />
          ) : null}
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
                  {note.body ? (
                    <div className="text-sm text-[#141C16] leading-relaxed whitespace-pre-wrap">
                      {note.body}
                    </div>
                  ) : null}
                  {note.audio_data_url ? (
                    <audio controls src={note.audio_data_url} className="w-full mt-1" />
                  ) : null}
                  <button
                    type="button"
                    onClick={async () => {
                      await farmRepo.deleteFarmNote(note.id);
                      setNotes(await farmRepo.getFarmNotes());
                      onSaved?.();
                    }}
                    className="text-xs font-bold text-[#C81E1E] inline-flex items-center gap-1 mt-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف الملاحظة وصوتها</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </BottomSheetModal>
  );
};
