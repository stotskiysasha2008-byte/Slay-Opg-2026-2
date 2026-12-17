import {
  Nomination,
  Participant,
  VotingStatus,
  computeNominationResults,
} from '../lib/awardsLogic';

interface LiveResultsSectionProps {
  nominations: Nomination[];
  participants: Participant[];
  effectivePhase: VotingStatus;
  totalVotes: number;
}

export function LiveResultsSection({
  nominations,
  participants,
  effectivePhase,
  totalVotes,
}: LiveResultsSectionProps) {
  return (
    <>
      <section id="results" className="border-b border-white/10 py-14 sm:py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-xs text-[#D4AF37]">
                {effectivePhase === 'finished'
                  ? 'Финальная таблица'
                  : 'Автоматический подсчет в реальном времени'}
              </div>
              <h2 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#F4F2EC]">
                Таблица результатов
              </h2>
            </div>
            <div className="font-mono-num text-sm text-[#A1A1AA]">
              Всего учтено голосов: <span className="text-[#E7C86E]">{totalVotes}</span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#111115]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-xs text-[#8E8E98]">
                  <th className="py-3.5 px-4 font-medium">Номинация</th>
                  <th className="py-3.5 px-4 font-medium">Лидер / Победитель</th>
                  <th className="py-3.5 px-4 font-medium text-right">Голоса лидера</th>
                  <th className="py-3.5 px-4 font-medium text-right">Доля</th>
                  <th className="py-3.5 px-4 font-medium text-right">Всего</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 text-sm">
                {nominations.map((nom) => {
                  const summary = computeNominationResults(nom);
                  const hasVotes = summary.totalVotes > 0;
                  const leaderText = hasVotes
                    ? summary.winners.map((w) => w.label).join(' / ')
                    : 'Ожидает голосов';
                  const topVotes = summary.winners[0]?.votes ?? 0;
                  const topPct = summary.winners[0]?.percentage ?? 0;

                  return (
                    <tr key={nom.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3.5 px-4 font-medium text-[#F4F2EC]">
                        <div>{nom.title}</div>
                        <div className="text-xs text-[#71717A]">{nom.category}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[#E7C86E] font-medium">
                        {leaderText}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#F4F2EC]">
                        {hasVotes ? topVotes : '0'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#A1A1AA]">
                        {hasVotes ? `${topPct}%` : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#A1A1AA]">
                        {summary.totalVotes}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="participants" className="border-b border-white/10 py-14 sm:py-16">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="text-xs text-[#D4AF37]">Реестр компании</div>
              <h2 className="mt-1 font-display text-3xl sm:text-4xl font-semibold text-[#F4F2EC]">
                Участники премии OPG
              </h2>
            </div>
            <p className="max-w-md text-sm text-[#A1A1AA]">
              Список друзей формируется администратором на сайте или через команду /admin
              в Telegram-боте.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {participants.map((person) => (
              <div
                key={person.id}
                className="min-w-0 rounded-xl border border-white/10 bg-[#111115] p-5 space-y-1.5"
              >
                <div className="text-base font-semibold text-[#F4F2EC] leading-snug">
                  {person.name}
                </div>
                {person.handle && (
                  <div className="font-mono-num text-xs text-[#D4AF37] break-all">
                    {person.handle}
                  </div>
                )}
                {person.tagline && (
                  <p className="pt-0.5 text-xs text-[#9E9CA5] leading-relaxed">
                    {person.tagline}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
