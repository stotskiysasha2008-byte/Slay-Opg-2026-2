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
import {
  castVoteInSupabase,
  fetchAwardsState,
  getAdminSession,
  onAdminAuthChange,
  signOutAdmin,
  subscribeAwardsRealtime,
} from './lib/awardsApi';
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
  const [adminEmail, setAdminEmail] = useState<string | null>(null);

  const myVotesRef = useRef<Record<number, number>>({});

  const loadState = useCallback(async () => {
    try {
      const data = await fetchAwardsState(voterKey);
      myVotesRef.current = data.myVotes;
      setState(data);
      setLoadError(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Не удалось загрузить данные премии из Supabase.';
      setLoadError(msg);
    }
  }, [voterKey]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  // Supabase Realtime subscription (replaces local /ws WebSocket)
  useEffect(() => {
    return subscribeAwardsRealtime(() => {
      void loadState();
    });
  }, [loadState]);

  // Keep admin auth session in sync with Supabase Auth
  useEffect(() => {
    let active = true;
    void getAdminSession().then((session) => {
      if (active) setAdminEmail(session?.user?.email ?? null);
    });
    const unsubscribe = onAdminAuthChange((session) => {
      setAdminEmail(session?.user?.email ?? null);
    });
    return () => {
      active = false;
      unsubscribe();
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
    if (!state) return;
    setVoteError(null);
    setVotingBusyKey(`${nominationId}:${nomineeId}`);
    try {
      const nextState = await castVoteInSupabase({
        nominationId,
        nomineeId,
        voterKey,
        voterName,
        currentStatus: state.status,
        votingStartsAt: state.votingStartsAt,
      });
      myVotesRef.current = nextState.myVotes;
      setState(nextState);
    } catch (err) {
      setVoteError(
        err instanceof Error && err.message
          ? err.message
          : 'Не удалось учесть голос.',
      );
    } finally {
      setVotingBusyKey(null);
    }
  };

  const handleStateUpdatedFromAdmin = (nextState: AwardsStatePayload) => {
    myVotesRef.current = nextState.myVotes;
    setState(nextState);
  };

  const handleAdminLogout = async () => {
    await signOutAdmin();
    setAdminEmail(null);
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
            onClick={() => void loadState()}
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

  const isAdminAuthed = Boolean(adminEmail);

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F4F2EC]">
      <Header
        isAdminAuthed={isAdminAuthed}
        onOpenAdmin={() => setAdminModalOpen(true)}
        botUsername={state.telegram.username || 'SlayOpgBot'}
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
        voterKey={voterKey}
        isAdminAuthed={isAdminAuthed}
        adminEmail={adminEmail}
        onLogout={handleAdminLogout}
        onStateUpdated={handleStateUpdatedFromAdmin}
      />
    </div>
  );
}
