import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminModal } from './components/AdminModal';
import { FaqSection } from './components/FaqSection';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { LiveResultsSection } from './components/LiveResultsSection';
import { NominationDetailModal } from './components/NominationDetailModal';
import { NominationsSection } from './components/NominationsSection';
import { TelegramSection } from './components/TelegramSection';
import { WinnersShowcase } from './components/WinnersShowcase';
import { AwardsStatePayload, Nomination } from './lib/awardsLogic';

function getOrCreateBrowserVoterKey(): string {
  const storageKey = 'slay_opg_voter_id';
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(storageKey, generated);
    return generated;
  } catch {
    return `session-${Date.now()}`;
  }
}

function getStoredVoterName(): string {
  try {
    return window.localStorage.getItem('slay_opg_voter_name') || 'Участник OPG';
  } catch {
    return 'Участник OPG';
  }
}

export default function App() {
  const [voterKey] = useState<string>(() => getOrCreateBrowserVoterKey());
  const [voterName, setVoterName] = useState<string>(() => getStoredVoterName());
  const [state, setState] = useState<AwardsStatePayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [votingBusyKey, setVotingBusyKey] = useState<string | null>(null);

  const [selectedNominationId, setSelectedNominationId] = useState<number | null>(null);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const myVotesRef = useRef<Record<number, number>>({});

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch(`/api/state?voterKey=web:${encodeURIComponent(voterKey)}`);
      if (!res.ok) throw new Error('Failed to load state');
      const data = (await res.json()) as AwardsStatePayload;
      myVotesRef.current = data.myVotes;
      setState(data);
      setLoadError(null);
    } catch {
      setLoadError('Не удалось загрузить данные премии. Попробуйте обновить страницу.');
    }
  }, [voterKey]);

  useEffect(() => {
    void fetchState();
  }, [fetchState]);

  // Real-time WebSocket subscription
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            state?: AwardsStatePayload;
          };
          if (msg.type === 'state:sync' && msg.state) {
            const incoming = msg.state;
            setState((prev) => ({
              ...incoming,
              myVotes: prev?.myVotes ?? myVotesRef.current,
            }));
          }
        } catch {
          // Ignore malformed ws message
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  const handleVoterNameChange = (name: string) => {
    setVoterName(name);
    try {
      window.localStorage.setItem('slay_opg_voter_name', name);
    } catch {
      // Ignore storage errors
    }
  };

  const handleVote = async (nominationId: number, nomineeId: number) => {
    setVoteError(null);
    setVotingBusyKey(`${nominationId}:${nomineeId}`);
    try {
      const res = await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nominationId,
          nomineeId,
          voterKey,
          voterName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setVoteError(data.error || 'Не удалось учесть голос.');
        return;
      }
      const nextState = data as AwardsStatePayload;
      myVotesRef.current = nextState.myVotes;
      setState(nextState);
    } catch {
      setVoteError('Ошибка сети при отправке голоса.');
    } finally {
      setVotingBusyKey(null);
    }
  };

  const handleStateUpdatedFromAdmin = (nextState: AwardsStatePayload) => {
    setState((prev) => ({
      ...nextState,
      myVotes: prev?.myVotes ?? myVotesRef.current,
    }));
  };

  const selectedNomination: Nomination | null = useMemo(() => {
    if (!state || selectedNominationId === null) return null;
    return state.nominations.find((n) => n.id === selectedNominationId) ?? null;
  }, [state, selectedNominationId]);

  if (loadError && !state) {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#F4F2EC] flex items-center justify-center p-6">
        <div className="max-w-md rounded-xl border border-white/10 bg-[#111115] p-6 text-center space-y-4">
          <div className="font-display text-2xl font-semibold">Премия Slay OPG</div>
          <p className="text-sm text-[#A1A1AA]">{loadError}</p>
          <button
            type="button"
            onClick={() => void fetchState()}
            className="rounded-lg bg-[#D4AF37] px-5 py-2 text-sm font-semibold text-[#09090B]"
          >
            Повторить
          </button>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#F4F2EC] flex items-center justify-center p-6">
        <div className="text-sm text-[#A1A1AA]">Загрузка премии Slay OPG...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F2EC]">
      <Header
        isAdminAuthed={Boolean(adminToken)}
        onOpenAdmin={() => setAdminModalOpen(true)}
      />

      <main>
        <HeroSection
          seasonTitle={state.seasonTitle}
          effectivePhase={state.effectivePhase}
          votingStartsAt={state.votingStartsAt}
          nominationsCount={state.nominations.length}
          participantsCount={state.totalParticipants}
          totalVotes={state.totalVotes}
          telegramRunning={state.telegram.running}
        />

        {state.effectivePhase === 'finished' && (
          <WinnersShowcase nominations={state.nominations} />
        )}

        <NominationsSection
          nominations={state.nominations}
          effectivePhase={state.effectivePhase}
          votingStartsAt={state.votingStartsAt}
          myVotes={state.myVotes}
          voterName={voterName}
          onVoterNameChange={handleVoterNameChange}
          onVote={handleVote}
          onSelectNomination={(nom) => setSelectedNominationId(nom.id)}
          votingBusyKey={votingBusyKey}
          voteError={voteError}
        />

        <LiveResultsSection
          nominations={state.nominations}
          participants={state.participants}
          effectivePhase={state.effectivePhase}
          totalVotes={state.totalVotes}
        />

        <TelegramSection
          telegram={state.telegram}
          onOpenAdmin={() => setAdminModalOpen(true)}
        />

        <FaqSection
          votingStartsAt={state.votingStartsAt}
          nominationsCount={state.nominations.length}
          participantsCount={state.totalParticipants}
          onOpenAdmin={() => setAdminModalOpen(true)}
        />
      </main>

      <footer className="border-t border-white/10 py-8">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 sm:px-6 text-xs text-[#71717A]">
          <div>{state.seasonTitle} · Закрытая премия компании друзей</div>
          <div className="flex items-center gap-4">
            <a href="#nominations" className="hover:text-[#F4F2EC]">
              Номинации
            </a>
            <a href="#results" className="hover:text-[#F4F2EC]">
              Итоги
            </a>
            <a href="#faq" className="hover:text-[#F4F2EC]">
              FAQ
            </a>
            <button
              type="button"
              onClick={() => setAdminModalOpen(true)}
              className="hover:text-[#E7C86E]"
            >
              Админ-панель
            </button>
          </div>
        </div>
      </footer>

      <NominationDetailModal
        nomination={selectedNomination}
        effectivePhase={state.effectivePhase}
        myPickId={selectedNomination ? state.myVotes[selectedNomination.id] : undefined}
        onClose={() => setSelectedNominationId(null)}
        onVote={handleVote}
      />

      <AdminModal
        open={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        state={state}
        adminToken={adminToken}
        onAuthSuccess={(token) => setAdminToken(token)}
        onLogout={() => setAdminToken(null)}
        onStateUpdated={handleStateUpdatedFromAdmin}
      />
    </div>
  );
}
