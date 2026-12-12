import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { farmRepo } from '../data/repository';
import type { Animal, Barn } from '../domain/types';
import { speciesSingleLabel, statusLabel } from '../utils/formatters';
import { BottomSheetModal } from './BottomSheetModal';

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
          className="w-full min-h-[46px] rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base font-bold text-[#141C16]"
        >
          إغلاق
        </button>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2.5 px-3.5 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6]">
          <Search className="w-5 h-5 text-[#2F3A32] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث برقم الأذن (مثال: B-101 أو 301)..."
            className="w-full min-h-[48px] bg-transparent text-base text-[#141C16] placeholder:text-[#2F3A32]/70 focus:outline-none"
          />
        </div>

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
