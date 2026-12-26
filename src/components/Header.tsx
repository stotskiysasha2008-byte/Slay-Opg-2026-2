import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { TelegramAuthButton } from './TelegramAuthButton';

interface HeaderProps {
  isAdminAuthed: boolean;
  onOpenAdmin: () => void;
  botUsername: string;
}

export function Header({ isAdminAuthed, onOpenAdmin, botUsername }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: '#nominations', label: 'Номинации' },
    { href: '#results', label: 'Итоги' },
    { href: '#participants', label: 'Участники' },
    { href: '#telegram', label: 'Telegram-бот' },
    { href: '#faq', label: 'FAQ' },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <a
          href="#top"
          className="font-display text-2xl font-semibold tracking-tight text-[#F4F2EC] whitespace-nowrap shrink-0 hover:text-[#D4AF37] transition-colors"
        >
          Slay OPG
        </a>

        <nav
          aria-label="Основная навигация"
          className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#A1A1AA]"
        >
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="whitespace-nowrap shrink-0 hover:text-[#F4F2EC] hover:underline underline-offset-4 decoration-[#D4AF37]/70 transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:flex">
            <TelegramAuthButton botUsername={botUsername} />
          </div>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="hidden sm:inline-flex items-center justify-center rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#E7C86E] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
          >
            {isAdminAuthed ? 'Управление премией' : 'Админ-панель'}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex lg:hidden items-center justify-center rounded-lg border border-white/10 p-2 text-[#F4F2EC] hover:bg-white/5"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0D0D10] px-4 py-4 space-y-3">
          <nav aria-label="Мобильная навигация" className="flex flex-col gap-2">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#E4E2DC] hover:bg-white/5"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex flex-col gap-2 pt-1">
            <TelegramAuthButton botUsername={botUsername} />

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onOpenAdmin();
              }}
              className="w-full rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2.5 text-sm font-semibold text-[#E7C86E] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors"
            >
              {isAdminAuthed ? 'Управление премией' : 'Админ-панель'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}