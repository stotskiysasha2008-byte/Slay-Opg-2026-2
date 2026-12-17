import { Check, Eye, Lock, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  NOMINATION_CATEGORIES,
  Nomination,
  NominationCategory,
  VotingStatus,
  computeNominationResults,
  formatVotingStartLabel,
} from '../lib/awardsLogic';
import { NominationImage } from './NominationImage';

interface NominationsSectionProps {
  nominations: Nomination[];
  effectivePhase: VotingStatus;
  votingStartsAt: string;
  myVotes: Record<number, number>;
  voterName: string;
  onVoterNameChange: (name: string) => void;
  onVote: (nominationId: number, nomineeId: number) => Promise<void>;
  onSelectNomination: (nomination: Nomination) => void;
  votingBusyKey: string | null;
  voteError: string | null;
}

export function NominationsSection({
  nominations,
  effectivePhase,
  votingStartsAt,
  myVotes,
  voterName,
  onVoterNameChange,
  onVote,
  onSelectNomination,
  votingBusyKey,
  voteError,
}: NominationsSectionProps) {
  const [selectedCategory, setSelectedCategory] = useState<'Все' | NominationCategory>('Все');
  const [searchQuery, setSearchQuery] = useState('');
  const [nameDraft, setNameDraft] = useState(voterName);
  const [nameSavedNotice, setNameSavedNotice] = useState(false);

  const filteredNominations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return nominations.filter((nom) => {
      if (selectedCategory !== 'Все' && nom.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      if (nom.title.toLowerCase().includes(q)) return true;
      if (nom.description.toLowerCase().includes(q)) return true;
      return nom.nominees.some((item) => item.label.toLowerCase().includes(q));
    });
  }, [nominations, selectedCategory, searchQuery]);

  const startLabel = formatVotingStartLabel(votingStartsAt);

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim() || 'Участник OPG';
    onVoterNameChange(cleaned);
    setNameSavedNotice(true);
    window.setTimeout(() => setNameSavedNotice(false), 2000);
  };

  return (
    <section id="nominations" className="border-b border-white/10 py-14 sm:py-16">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="text-xs text-[#D4AF37]">
              Каталог сезона · {nominations.length} номинаций
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F2EC]">
              Номинации и голосование
            </h2>
            <p className="max-w-2xl text-sm text-[#A1A1AA]">
              {effectivePhase === 'scheduled'
                ? `Просмотр состава и претендентов открыт. Прием голосов на сайте и в Telegram-боте автоматически начнется ${startLabel}.`
                : effectivePhase === 'active'
                  ? 'Выберите одного фаворита в каждой номинации. Голос можно изменить в любой момент до завершения премии.'
                  : 'Голосование завершено администратором. Все результаты зафиксированы.'}
            </p>
          </div>

          <form
            onSubmit={handleSaveName}
            className="flex flex-wrap items-end gap-2 rounded-xl border border-white/10 bg-[#111115] p-3"
          >
            <div>
              <label
                htmlFor="voter-name-input"
                className="block text-xs text-[#8E8E98] mb-1"
              >
                Ваше имя для голосования
              </label>
              <input
                id="voter-name-input"
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                maxLength={40}
                placeholder="Например, Никита"
                className="w-44 rounded-lg border border-white/15 bg-[#09090B] px-3 py-1.5 text-sm text-[#F4F2EC] placeholder:text-[#63636E] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg border border-white/15 bg-[#18181D] px-3.5 py-1.5 text-xs font-medium text-[#E4E2DC] hover:border-[#D4AF37]/60 hover:text-[#E7C86E] transition-colors whitespace-nowrap shrink-0"
            >
              {nameSavedNotice ? 'Сохранено' : 'Применить'}
            </button>
          </form>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Фильтр по категориям номинаций"
            className="flex flex-wrap items-center gap-1 rounded-lg bg-[#111115] border border-white/10 p-1"
          >
            {(['Все', ...NOMINATION_CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#D4AF37] text-[#09090B]'
                      : 'text-[#A1A1AA] hover:text-[#F4F2EC]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#71717A]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Поиск по номинациям и претендентам"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Найти номинацию или друга..."
              className="w-full rounded-lg border border-white/15 bg-[#111115] py-2 pl-9 pr-3 text-sm text-[#F4F2EC] placeholder:text-[#63636E] focus:border-[#D4AF37] focus:outline-none"
            />
          </div>
        </div>

        {voteError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-sm text-amber-200"
          >
            {voteError}
          </div>
        )}

        {filteredNominations.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#111115] p-10 text-center space-y-2">
            <div className="text-base font-medium text-[#F4F2EC]">
              По этому запросу номинации не найдены
            </div>
            <p className="text-sm text-[#8E8E98]">
              Сбросьте фильтр или добавьте новую номинацию в админ-панели.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredNominations.map((nom, idx) => {
              const summary = computeNominationResults(nom);
              const myPickId = myVotes[nom.id];

              return (
                <article
                  key={nom.id}
                  data-testid={`nomination-card-${nom.id}`}
                  className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#111115] transition-colors hover:border-white/20"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#09090B]">
                    <NominationImage
                      src={nom.imageUrl}
                      alt={nom.title}
                      className="h-full w-full transition-transform duration-300 hover:scale-[1.02]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#111115] via-[#111115]/20 to-transparent" />
                    <button
                      type="button"
                      onClick={() => onSelectNomination(nom)}
                      aria-label={`Открыть подробнее: ${nom.title}`}
                      className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#09090B]/80 px-2.5 py-1.5 text-xs font-medium text-[#F4F2EC] backdrop-blur-sm hover:border-[#D4AF37]/60 hover:text-[#E7C86E] transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Детали</span>
                    </button>
                  </div>

                  <div className="flex flex-1 flex-col p-5 space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-xs text-[#8E8E98]">
                        <span className="font-mono-num">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{nom.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{nom.totalVotes} гол.</span>
                      </div>

                      <h3 className="font-display text-2xl font-semibold text-[#F4F2EC] leading-snug">
                        {nom.title}
                      </h3>

                      <p className="text-xs text-[#A1A1AA] line-clamp-2 leading-relaxed">
                        {nom.description}
                      </p>
                    </div>

                    <div className="flex-1 space-y-2 pt-1">
                      {summary.rankedNominees.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-xs text-[#8E8E98]">
                          Претенденты пока не добавлены администратором
                        </div>
                      ) : (
                        summary.rankedNominees.map((nominee) => {
                          const isPicked = myPickId === nominee.id;
                          const isBusy = votingBusyKey === `${nom.id}:${nominee.id}`;
                          const canVote = effectivePhase === 'active';

                          return (
                            <button
                              key={nominee.id}
                              type="button"
                              disabled={!canVote || isBusy}
                              onClick={() => void onVote(nom.id, nominee.id)}
                              aria-label={
                                canVote
                                  ? `Голосовать за ${nominee.label} в номинации ${nom.title}`
                                  : `${nominee.label} — ${nominee.votes} голосов`
                              }
                              className={`group relative w-full overflow-hidden rounded-lg border px-3 py-2.5 text-left transition-colors ${
                                isPicked
                                  ? 'border-[#D4AF37]/70 bg-[#1B170F]'
                                  : canVote
                                    ? 'border-white/10 bg-[#0B0B0E] hover:border-[#D4AF37]/40'
                                    : 'border-white/10 bg-[#0B0B0E] opacity-90 cursor-default'
                              }`}
                            >
                              <div
                                className="pointer-events-none absolute inset-y-0 left-0 bg-[#D4AF37]/10 transition-transform duration-300 origin-left"
                                style={{
                                  width: '100%',
                                  transform: `scaleX(${nominee.percentage / 100})`,
                                }}
                              />
                              <div className="relative z-10 flex items-center justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    {isPicked && (
                                      <Check
                                        className="w-3.5 h-3.5 text-[#E7C86E] shrink-0"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span className="text-sm font-medium text-[#F4F2EC] truncate">
                                      {nominee.label}
                                    </span>
                                  </div>
                                  {nominee.pitch && (
                                    <div className="text-xs text-[#8E8E98] truncate mt-0.5">
                                      {nominee.pitch}
                                    </div>
                                  )}
                                </div>

                                <div className="shrink-0 text-right font-mono-num">
                                  <div className="text-xs font-semibold text-[#E7C86E]">
                                    {nominee.votes}
                                  </div>
                                  <div className="text-[11px] text-[#8E8E98]">
                                    {nominee.percentage}%
                                  </div>
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {effectivePhase !== 'active' && (
                      <div className="flex items-center gap-1.5 pt-1 text-xs text-[#8E8E98]">
                        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {effectivePhase === 'scheduled'
                            ? `Откроется ${startLabel}`
                            : 'Прием голосов завершен'}
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
