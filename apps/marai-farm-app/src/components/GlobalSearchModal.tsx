import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { farmRepo } from '../data/repository';
import type { Animal, Barn } from '../domain/types';
import { speciesSingleLabel, statusLabel } from '../utils/formatters';
import { BottomSheetModal } from './BottomSheetModal';
import { NumericKeypad, type NumericKeypadKey } from './NumericKeypad';

const RECENT_TAGS_KEY = 'terranex_recent_tags';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAnimal: (animalId: string) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
  onSelectAnimal,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Animal[]>([]);
  const [barns, setBarns] = useState<Map<string, Barn>>(new Map());
  const [recentTags, setRecentTags] = useState<string[]>([]);

  // أرقام الأذن أرقام بس، فالبحث بيتكتب على كيبورد التطبيق نفسه (مفيش كيبورد آيفون).
  const rememberTag = (tag: string) => {
    const next = [tag, ...recentTags.filter((t) => t !== tag)].slice(0, 3);
    setRecentTags(next);
    window.localStorage.setItem(RECENT_TAGS_KEY, JSON.stringify(next));
  };

  // الكتابة من كيبورد الجهاز: أرقام بس، بنفس قواعد كيبورد التطبيق.
  const handleTypedTag = (raw: string) => {
    setQuery(raw.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '').slice(0, 12));
  };

  const handleKey = (key: NumericKeypadKey) => {
    if (key === 'مسح') setQuery('');
    else if (key === 'حذف') setQuery((prev) => prev.slice(0, -1));
    else setQuery((prev) => (prev + key).replace(/^0+(?=\d)/, '').slice(0, 12));
  };

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    try {
      const stored = JSON.parse(window.localStorage.getItem(RECENT_TAGS_KEY) ?? '[]');
      setRecentTags(Array.isArray(stored) ? stored.filter((t) => typeof t === 'string').slice(0, 3) : []);
    } catch {
      setRecentTags([]);
    }
    let active = true;
    farmRepo.getBarns().then((barnsList) => {
      if (!active) return;
      setBarns(new Map(barnsList.map((b) => [b.id, b])));
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  // البحث بيتنفّذ مع كل تغيير في الرقم، من غير ما يمسح اللي المستخدم كتبه.
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    farmRepo.searchAnimalsByEarTag(query).then((animalsList) => {
      if (!active) return;
      setResults(animalsList);
    });
    return () => {
      active = false;
    };
  }, [isOpen, query]);

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={onClose}
      title="بحث برقم الأذن"
      maxWidthClass="sm:max-w-xl"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[40px] rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base font-bold text-[#141C16]"
        >
          إغلاق
        </button>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2.5 px-3.5 min-h-[56px] rounded-2xl border-2 border-[#15693E] bg-[#F0F7F3]">
          <Search className="w-5 h-5 text-[#15693E] shrink-0" />
          <input
            value={query}
            onChange={(event) => handleTypedTag(event.target.value)}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            enterKeyHint="search"
            aria-label="رقم الأذن"
            placeholder="رقم الأذن"
            dir="ltr"
            autoFocus
            className="flex-1 min-w-0 bg-transparent font-mono text-2xl font-extrabold tracking-wider tabular-nums text-[#141C16] placeholder:text-[#8A938C] outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="min-h-[40px] px-2 text-sm font-bold text-[#15693E]"
            >
              مسح
            </button>
          ) : null}
        </div>
        {recentTags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#526056]">آخر أرقام:</span>
            {recentTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setQuery(tag)}
                className="min-h-[36px] px-3 rounded-xl border-2 border-[#CBE4D4] bg-white text-sm font-bold text-[#15693E] tabular-nums"
              >
                {tag}
              </button>
            ))}
          </div>
        ) : null}
        <NumericKeypad onKey={handleKey} />

        <div className="divide-y divide-[#E2E6DF] rounded-2xl border border-[#E2E6DF] bg-white">
          {results.length === 0 ? (
            <div className="p-6 text-center text-sm font-medium text-[#2F3A32]">
              لا توجد رأس مطابقة لرقم الأذن "{query}"
            </div>
          ) : (
            results.map((animal) => {
              const barnName = barns.get(animal.barn_id)?.name ?? 'عنبر غير محدد';
              return (
                <button
                  key={animal.id}
                  type="button"
                  onClick={() => {
                    rememberTag(animal.ear_tag);
                    onSelectAnimal(animal.id);
                    onClose();
                  }}
                  className="w-full min-h-[58px] px-4 py-3 flex items-center justify-between gap-4 text-right hover:bg-[#F7F8F6] transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-base text-[#141C16] tabular-nums">
                        {animal.ear_tag}
                      </span>
                      <span className="text-[#2F3A32]">·</span>
                      <span className="text-sm font-medium text-[#141C16]">
                        {speciesSingleLabel(animal.species)}
                      </span>
                      {animal.tag_color ? (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-[#C2410C]">
                          تاج {animal.tag_color}
                        </span>
                      ) : null}
                      {animal.color ? (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-lg bg-[#F7F8F6] border border-[#E2E6DF] text-[#2F3A32]">
                          {animal.color}
                        </span>
                      ) : null}
                    </div>
                    <div className="text-sm text-[#2F3A32] mt-0.5">{barnName}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-bold ${
                        animal.status === 'present'
                          ? 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]'
                          : animal.status === 'dead'
                            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                            : 'bg-[#F7F8F6] border-[#E2E6DF] text-[#141C16]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          animal.status === 'present'
                            ? 'bg-[#15693E]'
                            : animal.status === 'dead'
                              ? 'bg-[#C81E1E]'
                              : 'bg-[#2F3A32]'
                        }`}
                      />
                      <span>{statusLabel(animal.status)}</span>
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </BottomSheetModal>
  );
};
