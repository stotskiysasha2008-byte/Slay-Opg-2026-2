import { Check, X } from 'lucide-react';
import {
  Nomination,
  VotingStatus,
  computeNominationResults,
} from '../lib/awardsLogic';
import { NominationImage } from './NominationImage';

interface NominationDetailModalProps {
  nomination: Nomination | null;
  effectivePhase: VotingStatus;
  myPickId?: number;
  onClose: () => void;
  onVote: (nominationId: number, nomineeId: number) => Promise<void>;
}

export function NominationDetailModal({
  nomination,
  effectivePhase,
  myPickId,
  onClose,
  onVote,
}: NominationDetailModalProps) {
  if (!nomination) return null;
  const summary = computeNominationResults(nomination);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nom-detail-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#111115] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть карточку номинации"
          className="absolute right-4 top-4 z-20 inline-flex items-center justify-center rounded-lg border border-white/15 bg-[#09090B]/85 p-2 text-[#F4F2EC] hover:border-[#D4AF37]/60"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative aspect-[16/9] w-full bg-[#09090B]">
          <NominationImage
            src={nomination.imageUrl}
            alt={nomination.title}
            className="h-full w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111115] via-transparent to-transparent" />
        </div>

        <div className="p-6 space-y-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <span>{nomination.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{summary.totalVotes} голосов</span>
            </div>
            <h3
              id="nom-detail-title"
              className="mt-1 font-display text-3xl font-semibold text-[#F4F2EC]"
            >
              {nomination.title}
            </h3>
            <p className="mt-2 text-sm text-[#B5B3AC] leading-relaxed">
              {nomination.description}
            </p>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-medium text-[#8E8E98]">
              Претенденты и статистика (Сайт + Telegram)
            </div>

            {summary.rankedNominees.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-sm text-[#8E8E98]">
                Претенденты пока не добавлены.
              </div>
            ) : (
              summary.rankedNominees.map((item) => {
                const isPicked = myPickId === item.id;
                const canVote = effectivePhase === 'active';

                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border p-4 ${
                      isPicked
                        ? 'border-[#D4AF37]/70 bg-[#1B170F]'
                        : 'border-white/10 bg-[#09090B]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-xs text-[#D4AF37]">
                            #{item.rank}
                          </span>
                          <span className="text-base font-semibold text-[#F4F2EC]">
                            {item.label}
                          </span>
                        </div>
                        {item.pitch && (
                          <p className="text-xs text-[#A1A1AA]">{item.pitch}</p>
                        )}
                        <div className="flex items-center gap-2 text-xs text-[#71717A] font-mono-num pt-1">
                          <span>Сайт: {item.webVotes}</span>
                          <span aria-hidden="true">·</span>
                          <span>Telegram: {item.telegramVotes}</span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="font-mono-num text-right">
                          <span className="text-lg font-semibold text-[#E7C86E]">
                            {item.votes}
                          </span>
                          <span className="ml-1.5 text-xs text-[#8E8E98]">
                            ({item.percentage}%)
                          </span>
                        </div>
                        {canVote && (
                          <button
                            type="button"
                            onClick={() => void onVote(nomination.id, item.id)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                              isPicked
                                ? 'bg-[#D4AF37] text-[#09090B]'
                                : 'border border-[#D4AF37]/50 text-[#E7C86E] hover:bg-[#D4AF37] hover:text-[#09090B]'
                            }`}
                          >
                            {isPicked && <Check className="w-3.5 h-3.5" />}
                            <span>{isPicked ? 'Ваш выбор' : 'Голосовать'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
