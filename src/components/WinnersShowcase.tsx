import { Crown } from 'lucide-react';
import { Nomination, computeNominationResults } from '../lib/awardsLogic';
import { NominationImage } from './NominationImage';

interface WinnersShowcaseProps {
  nominations: Nomination[];
}

export function WinnersShowcase({ nominations }: WinnersShowcaseProps) {
  return (
    <section
      id="winners"
      className="border-b border-white/10 bg-[#0D0C0A] py-14 sm:py-16"
    >
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div>
            <div className="text-xs text-[#D4AF37]">Официальные итоги</div>
            <h2 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#F4F2EC]">
              Победители премии Slay OPG
            </h2>
          </div>
          <p className="max-w-md text-sm text-[#A1A1AA]">
            Голосование остановлено администратором. Ниже зафиксированы обладатели титулов
            по сумме голосов сайта и Telegram-бота.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {nominations.map((nom) => {
            const summary = computeNominationResults(nom);
            const hasVotes = summary.totalVotes > 0;
            const winnerNames = hasVotes
              ? summary.winners.map((w) => w.label).join(' / ')
              : 'Голосов не поступало';
            const topVotes = summary.winners[0]?.votes ?? 0;
            const topShare = summary.winners[0]?.percentage ?? 0;

            return (
              <article
                key={nom.id}
                className="overflow-hidden rounded-xl border border-[#D4AF37]/30 bg-[#121216]"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#09090B]">
                  <NominationImage
                    src={nom.imageUrl}
                    alt={nom.title}
                    className="h-full w-full"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121216] via-[#121216]/30 to-transparent" />
                </div>

                <div className="p-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                    <span>{nom.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{summary.totalVotes} голосов</span>
                  </div>

                  <h3 className="font-display text-2xl font-semibold text-[#F4F2EC]">
                    {nom.title}
                  </h3>

                  <div className="flex items-start gap-3 rounded-lg border border-[#D4AF37]/25 bg-[#191610] p-3.5">
                    <Crown className="w-5 h-5 text-[#E7C86E] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs text-[#D4AF37]">
                        {summary.winners.length > 1 ? 'Ничья на 1 месте' : 'Победитель'}
                      </div>
                      <div className="text-base font-semibold text-[#F4F2EC] break-words">
                        {winnerNames}
                      </div>
                      {hasVotes && (
                        <div className="mt-1 font-mono-num text-xs text-[#B5B3AC]">
                          {topVotes} гол. ({topShare}%)
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
