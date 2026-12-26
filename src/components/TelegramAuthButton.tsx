import { useEffect, useState } from 'react';
import { Loader2, LogOut, Send, ShieldCheck } from 'lucide-react';

interface TelegramAuthUser {
  id: number;
  first_name: string;
  username?: string | null;
}

const TG_STORAGE_KEY = 'tg_user';
const TG_TOKEN_KEY = 'tg_session_token';

function readStoredTelegramUser(): TelegramAuthUser | null {
  try {
    const raw = window.localStorage.getItem(TG_STORAGE_KEY);
    const token = window.localStorage.getItem(TG_TOKEN_KEY);
    if (!raw || !token) return null;
    const parsed = JSON.parse(raw) as TelegramAuthUser;
    if (!parsed || !parsed.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function TelegramAuthButton({ botUsername }: { botUsername: string }) {
  const [tgUser, setTgUser] = useState<TelegramAuthUser | null>(() =>
    readStoredTelegramUser(),
  );
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [loadingStart, setLoadingStart] = useState(false);

  const cleanBot = botUsername?.trim().replace(/^@+/, '') || '';

  useEffect(() => {
    const syncAuth = () => setTgUser(readStoredTelegramUser());
    window.addEventListener('tg-auth-changed', syncAuth);
    return () => window.removeEventListener('tg-auth-changed', syncAuth);
  }, []);

  useEffect(() => {
    if (!pendingCode) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/telegram-auth-status?code=${encodeURIComponent(pendingCode)}`,
        );
        const data = await res.json().catch(() => ({}));

        if (data?.status === 'verified' && data?.user && data?.sessionToken) {
          try {
            window.localStorage.setItem(TG_STORAGE_KEY, JSON.stringify(data.user));
            window.localStorage.setItem(TG_TOKEN_KEY, String(data.sessionToken));
          } catch {
            // ignore storage errors
          }
          setTgUser(data.user);
          setPendingCode(null);
          window.dispatchEvent(new Event('tg-auth-changed'));
        } else if (data?.status === 'expired' || data?.status === 'consumed') {
          setPendingCode(null);
        }
      } catch {
        // retry on next tick
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [pendingCode]);

  const handleBotLogin = async () => {
    if (!cleanBot) return;
    setLoadingStart(true);
    try {
      const res = await fetch('/api/telegram-auth-start', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.code) return;

      const code = String(data.code);
      setPendingCode(code);
      window.open(
        `https://t.me/${cleanBot}?start=auth_${code}`,
        '_blank',
        'noopener,noreferrer',
      );
    } finally {
      setLoadingStart(false);
    }
  };

  const handleLogout = () => {
    try {
      window.localStorage.removeItem(TG_STORAGE_KEY);
      window.localStorage.removeItem(TG_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
    setTgUser(null);
    setPendingCode(null);
    window.dispatchEvent(new Event('tg-auth-changed'));
  };

  if (tgUser) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-200">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
        <span className="max-w-[120px] truncate">
          {tgUser.username ? `@${tgUser.username}` : tgUser.first_name}
        </span>
        <button
          type="button"
          onClick={handleLogout}
          title="Выйти"
          className="ml-0.5 text-[#E4E2DC] hover:text-white transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (!cleanBot) return null;

  return (
    <button
      type="button"
      onClick={handleBotLogin}
      disabled={loadingStart}
      className="inline-flex items-center gap-2 rounded-lg bg-[#2AABEE] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#229ED9] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
    >
      {loadingStart || pendingCode ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Send className="w-3.5 h-3.5" />
      )}
      <span>{pendingCode ? 'Ждём Start...' : 'Войти через Telegram'}</span>
    </button>
  );
}