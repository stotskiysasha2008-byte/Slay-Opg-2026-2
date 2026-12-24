import { useEffect, useRef, useState } from 'react';
import { LogOut, Send, ShieldCheck } from 'lucide-react';
import { TelegramBotStatus } from '../lib/awardsLogic';

interface TelegramSectionProps {
  telegram: TelegramBotStatus;
  onOpenAdmin: () => void;
}

interface TelegramAuthUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  auth_date: number;
  hash: string;
}

const TG_STORAGE_KEY = 'tg_user';

function readStoredTelegramUser(): TelegramAuthUser | null {
  try {
    const raw = window.localStorage.getItem(TG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TelegramAuthUser;
    if (!parsed || !parsed.id || !parsed.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function TelegramSection({ telegram, onOpenAdmin }: TelegramSectionProps) {
  const widgetRef = useRef<HTMLDivElement>(null);
  const [tgUser, setTgUser] = useState<TelegramAuthUser | null>(() =>
    readStoredTelegramUser(),
  );

  const botUsername = telegram.username?.trim().replace(/^@+/, '') || '';

  useEffect(() => {
    if (!botUsername || !widgetRef.current) return;

    const callbackName = '__slayOpgTelegramAuth';
    (window as unknown as Record<string, unknown>)[callbackName] = (
      user: TelegramAuthUser,
    ) => {
      try {
        window.localStorage.setItem(TG_STORAGE_KEY, JSON.stringify(user));
      } catch {
        // игнорируем ошибки хранилища
      }
      setTgUser(user);
      window.dispatchEvent(new Event('tg-auth-changed'));
    };

    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.setAttribute('data-telegram-login', botUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-onauth', `${callbackName}(user)`);
    script.setAttribute('data-request-access', 'write');
    script.async = true;

    widgetRef.current.innerHTML = '';
    widgetRef.current.appendChild(script);

    return () => {
      if (widgetRef.current) {
        widgetRef.current.innerHTML = '';
      }
      delete (window as unknown as Record<string, unknown>)[callbackName];
    };
  }, [botUsername]);

  const handleLogout = () => {
    try {
      window.localStorage.removeItem(TG_STORAGE_KEY);
    } catch {
      // игнорируем ошибки хранилища
    }
    setTgUser(null);
    window.dispatchEvent(new Event('tg-auth-changed'));
  };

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

            <div className="rounded-xl border border-white/10 bg-[#111115] p-5 space-y-4">
              <div className="text-xs text-[#8E8E98]">Состояние подключения бота</div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-base font-semibold text-[#F4F2EC]">
                    {botUsername
                      ? `@${botUsername}`
                      : 'Укажите username бота в админ-панели'}
                  </div>
                  <div className="mt-0.5 text-xs text-[#8E8E98]">
                    Привязанных Telegram-админов: {telegram.adminCount}
                  </div>
                </div>
                {telegram.running && botUsername ? (
                  <a
                    href={`https://t.me/${botUsername}`}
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

              <div className="border-t border-white/10 pt-4 space-y-2">
                <div className="text-xs text-[#8E8E98]">
                  Вход для голосования на сайте
                </div>
                {tgUser ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs text-emerald-200">
                      <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
                      <span>
                        Вы вошли как{' '}
                        <strong className="text-white">
                          {tgUser.username ? `@${tgUser.username}` : tgUser.first_name}
                        </strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1 text-xs text-[#E4E2DC] hover:border-white/30 transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Выйти</span>
                    </button>
                  </div>
                ) : botUsername ? (
                  <div ref={widgetRef} className="min-h-[40px]" />
                ) : (
                  <div className="text-xs text-[#A1A1AA]">
                    Чтобы появилась кнопка входа через Telegram, укажите username бота в
                    админ-панели.
                  </div>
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