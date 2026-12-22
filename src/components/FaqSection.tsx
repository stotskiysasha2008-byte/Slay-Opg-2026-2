import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { formatVotingStartLabel } from '../lib/awardsLogic';

interface FaqSectionProps {
  votingStartsAt: string;
  nominationsCount: number;
  participantsCount: number;
  onOpenAdmin: () => void;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export function FaqSection({
  votingStartsAt,
  nominationsCount,
  participantsCount,
  onOpenAdmin,
}: FaqSectionProps) {
  const startLabel = formatVotingStartLabel(votingStartsAt);
  const [openId, setOpenId] = useState<string | null>('nominations-how');

  const items: FaqItem[] = [
    {
      id: 'nominations-how',
      question: 'Как проходят номинации и кто попадает в претенденты?',
      answer: `В сезоне открыто ${nominationsCount} номинаций — от главных титулов Slay King и Slay Queen OPG до игровых, музыкальных, мемных и специальных категорий вроде «Хрон Года» и «Мероприятие Года». Претендентов среди ${participantsCount} участников компании (а также события, мемы и треки) формирует и редактирует организатор в админ-панели на сайте или прямо в Telegram-боте, прикрепляя обложки к каждой номинации.`,
    },
    {
      id: 'voting-dates',
      question: 'Когда стартует и когда закрывается голосование?',
      answer: `Голосование автоматически открывается ${startLabel} (организатор также может запустить его досрочно). Завершение приема голосов происходит не по таймеру, а вручную по кнопке администратора «Завершить голосование» на сайте или в команде /admin в боте — сразу после этого фиксируются финальные победители и появляется блок с итогами сезона.`,
    },
    {
      id: 'telegram-bot',
      question: 'Как работает Telegram-бот и синхронизация с сайтом?',
      answer:
        'Бот и сайт работают с общей базой Supabase и обновляются в реальном времени через Supabase Realtime. В боте команда /start показывает статус премии, /vote открывает список номинаций с обложками и кнопками для голосования, а /results выводит текущих лидеров. Администраторы, привязанные через одноразовый код /linkadmin, могут через /admin добавлять участников, номинации, претендентов, присылать фото для обложек и завершать премию прямо из чата.',
    },
    {
      id: 'revote-rules',
      question: 'Сколько голосов можно отдать и можно ли поменять выбор?',
      answer:
        'В каждой номинации засчитывается один голос от одного участника на сайте или в Telegram. Пока голосование активно и не закрыто администратором, вы можете в любой момент изменить свое решение в карточке номинации или в боте — предыдущий голос автоматически пересчитается в общей таблице результатов.',
    },
    {
      id: 'ties-and-images',
      question: 'Как считаются итоги при равенстве голосов и как добавить фото?',
      answer:
        'Подсчет суммирует голоса с сайта и из Telegram автоматически после каждого клика. Если несколько претендентов набрали одинаковое максимальное количество голосов, оба признаются лидерами и разделяют первое место. Обложку к любой номинации администратор загружает с устройства в админ-панели сайта или просто отправляет картинкой в чат бота.',
    },
  ];

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section id="faq" className="border-t border-white/10 py-14 sm:py-16">
      <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="text-xs text-[#D4AF37]">Регламент премии</div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#F4F2EC]">
              Частые вопросы
            </h2>
            <p className="text-sm text-[#A1A1AA] leading-relaxed">
              Ключевые правила проведения номинаций Slay OPG, сроки закрытия голосования и
              устройство синхронизации с Telegram-ботом.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#nominations"
                className="inline-flex items-center justify-center rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-[#E4E2DC] hover:border-[#D4AF37]/50 hover:text-[#E7C86E] transition-colors"
              >
                Перейти к номинациям
              </a>
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#E7C86E] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors"
              >
                Админ-панель
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {items.map((item) => {
              const isOpen = openId === item.id;
              const panelId = `faq-panel-${item.id}`;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border transition-colors ${
                    isOpen
                      ? 'border-[#D4AF37]/45 bg-[#151412]'
                      : 'border-white/10 bg-[#111115] hover:border-white/20'
                  }`}
                >
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(item.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] rounded-xl"
                    >
                      <span className="text-sm sm:text-base font-semibold text-[#F4F2EC] leading-snug">
                        {item.question}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#D4AF37] transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </h3>
                  {isOpen && (
                    <div
                      id={panelId}
                      className="border-t border-white/10 px-5 py-4 text-sm text-[#B5B3AC] leading-relaxed"
                    >
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
