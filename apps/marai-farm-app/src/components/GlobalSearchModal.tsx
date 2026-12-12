import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { farmRepo } from '../data/repository';
import type { Animal, Barn } from '../domain/types';
import { speciesSingleLabel, statusLabel } from '../utils/formatters';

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

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.all([farmRepo.searchAnimalsByEarTag(query), farmRepo.getBarns()]).then(
      ([animalsList, barnsList]) => {
        if (!active) return;
        setResults(animalsList);
        setBarns(new Map(barnsList.map((b) => [b.id, b])));
      },
    );
    return () => {
      active = false;
    };
  }, [isOpen, query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-3 sm:p-6 pt-12 sm:pt-20">
      <div className="w-full max-w-xl rounded-2xl bg-white border border-[#E2E6DF] shadow-xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#E2E6DF]">
          <Search className="w-5 h-5 text-[#526056] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث برقم الأذن (مثال: B-101 أو 301)..."
            className="w-full min-h-[44px] bg-transparent text-base text-[#141C16] placeholder:text-[#526056]/70 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056] hover:bg-[#F7F8F6]"
            aria-label="إغلاق البحث"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[#E2E6DF]">
          {results.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#526056]">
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
                    onSelectAnimal(animal.id);
                    onClose();
                  }}
                  className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-4 text-right hover:bg-[#F7F8F6] transition-colors"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-base text-[#141C16] tabular-nums">
                        {animal.ear_tag}
                      </span>
                      <span className="text-[#526056]">·</span>
                      <span className="text-sm font-medium text-[#141C16]">
                        {speciesSingleLabel(animal.species)}
                      </span>
                    </div>
                    <div className="text-xs text-[#526056] mt-0.5">{barnName}</div>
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
                              : 'bg-[#526056]'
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
    </div>
  );
};
