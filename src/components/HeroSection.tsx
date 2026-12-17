import { ArrowDownRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  HERO_STAGE_IMAGE,
  VotingStatus,
  computeCountdown,
  formatVotingStartLabel,
} from '../lib/awardsLogic';
import { NominationImage } from './NominationImage';

interface HeroSectionProps {
  seasonTitle: string;
  effectivePhase: VotingStatus;
  votingStartsAt: string;
  nominationsCount: number;
  participantsCount: number;
  totalVotes: number;
  telegramRunning: boolean;
}

export function HeroSection({
  seasonTitle,
  effectivePhase,
  votingStartsAt,
  nominationsCount,
  participantsCount,
  totalVotes,
  telegramRunning,
}: HeroSectionProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const countdown = computeCountdown(votingStartsAt, nowMs);
  const startFormatted = formatVotingStartLabel(votingStartsAt);

  const phaseHeadline =
    effectivePhase === 'scheduled'
      ? `Старт голосования — ${startFormatted}`
      : effectivePhase === 'active'
        ? 'Голосование открыто прямо сейчас'
        : 'Голосование завершено — итоги подведены';

  const primaryCtaHref = effectivePhase === 'finished' ? '#winners' : '#nominations';
  const primaryCtaLabel =
    effectivePhase === 'finished'
      ? 'Смотреть победителей'
      : effectivePhase === 'active'
        ? 'Перейти к голосованию'
        : 'Смотреть номинации и состав';

  return (
    <section id="top" className="relative overflow-hidden border-b border-white/10">
      <div className="mx-auto max-w-[1200px] px-4 pt-10 pb-12 sm:px-6 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                <span>Ежегодная премия компании друзей</span>
                <span aria-hidden="true">·</span>
                <span>{phaseHeadline}</span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-[#F4F2EC] leading-[1.05] text-balance">
                {seasonTitle}
              </h1>

              <p className="max-w-xl text-base text-[#B5B3AC] leading-relaxed">
                Главная ночь итогов года для своего круга: от Slay King и Queen до лучших
                хайлайтов в Dota и CS, локальных мемов и громких побед. Голосуйте на сайте
                или через Telegram-бота с подсчетом результатов в реальном времени.
              </p>
            </div>

            {effectivePhase === 'scheduled' && !countdown.expired && (
              <div className="rounded-xl border border-white/10 bg-[#111115] p-5">
                <div className="text-xs text-[#A1A1AA] mb-3">
                  До открытия голосования ({startFormatted})
                </div>
                <div className="grid grid-cols-4 gap-3">
                  {[
                    { value: countdown.days, label: 'Дней' },
                    { value: countdown.hours, label: 'Часов' },
                    { value: countdown.minutes, label: 'Минут' },
                    { value: countdown.seconds, label: 'Секунд' },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-lg bg-[#09090B] border border-white/10 px-3 py-2.5 text-center"
                    >
                      <div className="font-mono-num text-2xl sm:text-3xl font-semibold text-[#E7C86E]">
                        {String(unit.value).padStart(2, '0')}
                      </div>
                      <div className="text-xs text-[#8E8E98] mt-0.5">{unit.label}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {effectivePhase === 'active' && (
              <div className="rounded-xl border border-[#D4AF37]/30 bg-[#14120D] p-5">
                <div className="text-sm font-medium text-[#E7C86E]">
                  Прием голосов идет
                </div>
                <p className="mt-1 text-sm text-[#C7C4BC]">
                  Выберите претендента в каждой номинации ниже. Итоги фиксируются до кнопки
                  завершения администратора.
                </p>
              </div>
            )}

            {effectivePhase === 'finished' && (
              <div className="rounded-xl border border-[#D4AF37]/40 bg-[#15130E] p-5">
                <div className="text-sm font-medium text-[#E7C86E]">
                  Церемония закрыта
                </div>
                <p className="mt-1 text-sm text-[#C7C4BC]">
                  Администратор завершил голосование. Победители во всех номинациях
                  зафиксированы и опубликованы ниже.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4">
              <a
                href={primaryCtaHref}
                className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] hover:bg-[#E7C86E] transition-colors whitespace-nowrap shrink-0"
              >
                <span>{primaryCtaLabel}</span>
                <ArrowDownRight className="w-4 h-4" />
              </a>
              <a
                href="#telegram"
                className="inline-flex items-center rounded-lg border border-white/15 px-5 py-3 text-sm font-medium text-[#E4E2DC] hover:border-[#D4AF37]/50 hover:text-[#E7C86E] transition-colors whitespace-nowrap shrink-0"
              >
                Голосовать в Telegram
              </a>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-white/10 bg-[#111115]">
            <NominationImage
              src={HERO_STAGE_IMAGE}
              alt="Сцена премии Slay OPG с золотой статуэткой"
              className="w-full h-full lg:h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09090B]/90 via-[#09090B]/20 to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
              <div>
                <div className="text-xs text-[#D4AF37]">Главная сцена</div>
                <div className="font-display text-2xl font-semibold text-[#F4F2EC]">
                  Зал славы компании OPG
                </div>
              </div>
              <div className="text-right font-mono-num text-xs text-[#C7C4BC]">
                <div>Старт: {startFormatted}</div>
                <div>Финал: по решению админа</div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-white/10 pt-8">
          <div className="rounded-xl border border-white/10 bg-[#111115] px-5 py-4">
            <div className="text-xs text-[#8E8E98]">Номинаций в сезоне</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[#F4F2EC]">
              {nominationsCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#111115] px-5 py-4">
            <div className="text-xs text-[#8E8E98]">Участников OPG</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[#F4F2EC]">
              {participantsCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#111115] px-5 py-4">
            <div className="text-xs text-[#8E8E98]">Голосов в базе</div>
            <div className="mt-1 font-mono-num text-2xl font-semibold text-[#E7C86E]">
              {totalVotes}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#111115] px-5 py-4">
            <div className="text-xs text-[#8E8E98]">Telegram-бот</div>
            <div className="mt-1 text-base font-semibold text-[#F4F2EC]">
              {telegramRunning ? 'Подключен и онлайн' : 'Синхронизация готова'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
