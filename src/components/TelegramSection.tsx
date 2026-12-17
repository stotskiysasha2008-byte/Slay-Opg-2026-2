import { Send } from 'lucide-react';
import { TelegramBotStatus } from '../lib/awardsLogic';

interface TelegramSectionProps {
  telegram: TelegramBotStatus;
  onOpenAdmin: () => void;
}

export function TelegramSection({ telegram, onOpenAdmin }: TelegramSectionProps) {
  return (
    <section id="telegram" className="py-14 sm:py-16">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 space-y-5">
            <div className="text-xs text-[#D4AF37]">Единая база с сайтом</div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F2EC]">
              Голосование и управление через Telegram-бота
            </h2>
            <p className="text-sm text-[#B5B3AC] leading-relaxed">
              Каждый участник компании может голосовать прямо в Telegram с карточками и
              фотографиями номинаций. Все голоса мгновенно синхронизируются с сайтом, а
              администратор получает полноценное управление премией внутри бота.
            </p>

            <div className="rounded-xl border border-white/10 bg-[#111115] p-5 space-y-3">
              <div className="text-xs text-[#8E8E98]">Состояние подключения бота</div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-base font-semibold text-[#F4F2EC]">
                    {telegram.running && telegram.username
                      ? `@${telegram.username}`
                      : telegram.configured
                        ? 'Токен задан — ожидание ответа Telegram'
                        : 'Требуется TELEGRAM_BOT_TOKEN в Secrets'}
                  </div>
                  <div className="mt-0.5 text-xs text-[#8E8E98]">
                    Привязанных Telegram-админов: {telegram.adminCount}
                  </div>
                </div>
                {telegram.running && telegram.username ? (
                  <a
                    href={`https://t.me/${telegram.username}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E7C86E] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Открыть бота</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenAdmin}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#E4E2DC] hover:border-[#D4AF37]/50 hover:text-[#E7C86E] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>Получить код привязки</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-[#111115] p-5 space-y-3">
              <div className="text-xs text-[#D4AF37]">Для всех участников</div>
              <h3 className="text-base font-semibold text-[#F4F2EC]">
                Удобное голосование
              </h3>
              <ul className="space-y-2 text-xs text-[#A1A1AA] leading-relaxed">
                <li>
                  <span className="font-mono-num text-[#F4F2EC]">/start</span> — статус
                  премии и главное меню
                </li>
                <li>
                  <span className="font-mono-num text-[#F4F2EC]">/vote</span> — список
                  номинаций с фото и кнопками выбора
                </li>
                <li>
                  <span className="font-mono-num text-[#F4F2EC]">/results</span> — текущие
                  лидеры и итоговый зачет
                </li>
              </ul>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111115] p-5 space-y-3">
              <div className="text-xs text-[#D4AF37]">Для администратора</div>
              <h3 className="text-base font-semibold text-[#F4F2EC]">
                Админ-панель в чате
              </h3>
              <ul className="space-y-2 text-xs text-[#A1A1AA] leading-relaxed">
                <li>
                  <span className="font-mono-num text-[#F4F2EC]">/admin</span> — добавление
                  и удаление номинаций, участников и претендентов
                </li>
                <li>
                  Отправка фото в чат для прикрепления обложки к любой номинации
                </li>
                <li>
                  Кнопки «Открыть сейчас», «Старт 25 декабря» и «Завершить премию»
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
