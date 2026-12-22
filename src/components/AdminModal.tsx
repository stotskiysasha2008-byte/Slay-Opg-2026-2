import { Database, ImagePlus, KeyRound, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  addNomineeInSupabase,
  createNominationInSupabase,
  createParticipantInSupabase,
  createTelegramLinkCodeInSupabase,
  deleteNominationInSupabase,
  deleteNomineeInSupabase,
  deleteParticipantInSupabase,
  resetAllVotesInSupabase,
  seedInitialDataToSupabase,
  signInAdmin,
  updateNominationInSupabase,
  updateSettingsInSupabase,
  uploadNominationImage,
} from '../lib/awardsApi';
import {
  AwardsStatePayload,
  NOMINATION_CATEGORIES,
  NOMINATION_IMAGE_PRESETS,
  Nomination,
  NominationCategory,
  VotingStatus,
} from '../lib/awardsLogic';
import { isSupabaseConfigured } from '../lib/supabase';

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  state: AwardsStatePayload;
  voterKey: string;
  isAdminAuthed: boolean;
  adminEmail: string | null;
  onLogout: () => Promise<void>;
  onStateUpdated: (nextState: AwardsStatePayload) => void;
}

type AdminTab = 'ceremony' | 'nominations' | 'participants';

export function AdminModal({
  open,
  onClose,
  state,
  voterKey,
  isAdminAuthed,
  adminEmail,
  onLogout,
  onStateUpdated,
}: AdminModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('ceremony');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [seedBusy, setSeedBusy] = useState(false);

  // Ceremony tab state
  const [seasonTitleInput, setSeasonTitleInput] = useState(state.seasonTitle);
  const [telegramUsernameInput, setTelegramUsernameInput] = useState(
    state.telegram.username ?? '',
  );
  const [startDateInput, setStartDateInput] = useState(() =>
    toLocalDateTimeInput(state.votingStartsAt),
  );
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Nominations tab state
  const [newNomTitle, setNewNomTitle] = useState('');
  const [newNomDesc, setNewNomDesc] = useState('');
  const [newNomCat, setNewNomCat] = useState<NominationCategory>('Главные');
  const [newNomImg, setNewNomImg] = useState('');
  const [editingNomId, setEditingNomId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editCat, setEditCat] = useState<NominationCategory>('Главные');
  const [editImg, setEditImg] = useState('');

  // Participants & Nominees tab state
  const [partName, setPartName] = useState('');
  const [partHandle, setPartHandle] = useState('');
  const [partTagline, setPartTagline] = useState('');
  const [targetNomId, setTargetNomId] = useState<number>(
    state.nominations[0]?.id ?? 0,
  );
  const [selectedParticipantId, setSelectedParticipantId] = useState<string>('');
  const [customNomineeLabel, setCustomNomineeLabel] = useState('');
  const [nomineePitch, setNomineePitch] = useState('');

  useEffect(() => {
    setSeasonTitleInput(state.seasonTitle);
    setTelegramUsernameInput(state.telegram.username ?? '');
    setStartDateInput(toLocalDateTimeInput(state.votingStartsAt));
    if (
      state.nominations.length > 0 &&
      !state.nominations.some((n) => n.id === targetNomId)
    ) {
      setTargetNomId(state.nominations[0].id);
    }
  }, [state, targetNomId]);

  if (!open) return null;

  const showSuccess = (msg: string) => {
    setActionErr(null);
    setActionMsg(msg);
    window.setTimeout(() => setActionMsg(null), 3000);
  };

  const showError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error && err.message ? err.message : fallback;
    setActionErr(msg);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signInAdmin(email, password);
      setPassword('');
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message
          ? err.message
          : 'Ошибка входа через Supabase Auth.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFileUpload = async (
    file: File,
    onUrl: (url: string) => void,
  ): Promise<void> => {
    setActionErr(null);
    try {
      const publicUrl = await uploadNominationImage(file);
      onUrl(publicUrl);
      showSuccess('Изображение загружено в Supabase Storage');
    } catch (err) {
      showError(err, 'Не удалось загрузить файл.');
    }
  };

  const handlePhaseChange = async (status: VotingStatus) => {
    setActionErr(null);
    try {
      const next = await updateSettingsInSupabase({ status }, voterKey);
      onStateUpdated(next);
      showSuccess(
        status === 'active'
          ? 'Голосование открыто'
          : status === 'finished'
            ? 'Голосование завершено — итоги опубликованы'
            : 'Включен режим старта по расписанию (25 декабря)',
      );
    } catch (err) {
      showError(err, 'Не удалось изменить статус.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    const parsedDate = new Date(startDateInput);
    const iso = Number.isNaN(parsedDate.getTime())
      ? undefined
      : parsedDate.toISOString();

    try {
      const next = await updateSettingsInSupabase(
        {
          seasonTitle: seasonTitleInput,
          votingStartsAt: iso,
          telegramBotUsername: telegramUsernameInput,
        },
        voterKey,
      );
      onStateUpdated(next);
      showSuccess('Настройки премии сохранены в Supabase');
    } catch (err) {
      showError(err, 'Не удалось сохранить настройки.');
    }
  };

  const handleGenerateTelegramCode = async () => {
    setActionErr(null);
    try {
      const code = await createTelegramLinkCodeInSupabase();
      setLinkCode(code);
      showSuccess('Одноразовый код создан');
    } catch (err) {
      showError(err, 'Не удалось создать код.');
    }
  };

  const handleSeedDatabase = async () => {
    setActionErr(null);
    setSeedBusy(true);
    try {
      const next = await seedInitialDataToSupabase(voterKey);
      onStateUpdated(next);
      showSuccess('Стартовые 20 номинаций и 32 участника загружены');
    } catch (err) {
      showError(err, 'Не удалось заполнить базу.');
    } finally {
      setSeedBusy(false);
    }
  };

  const handleResetVotes = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    setActionErr(null);
    try {
      const next = await resetAllVotesInSupabase(voterKey);
      onStateUpdated(next);
      showSuccess('Все голоса обнулены');
    } catch (err) {
      showError(err, 'Не удалось сбросить голоса.');
    }
  };

  const handleCreateNomination = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    try {
      const next = await createNominationInSupabase(
        {
          title: newNomTitle,
          description: newNomDesc,
          category: newNomCat,
          imageUrl: newNomImg || null,
        },
        voterKey,
      );
      onStateUpdated(next);
      setNewNomTitle('');
      setNewNomDesc('');
      setNewNomImg('');
      showSuccess('Номинация добавлена');
    } catch (err) {
      showError(err, 'Не удалось создать номинацию.');
    }
  };

  const startEditNomination = (nom: Nomination) => {
    setEditingNomId(nom.id);
    setEditTitle(nom.title);
    setEditDesc(nom.description);
    setEditCat(nom.category);
    setEditImg(nom.imageUrl || '');
  };

  const handleSaveEditNomination = async (id: number) => {
    setActionErr(null);
    try {
      const next = await updateNominationInSupabase(
        id,
        {
          title: editTitle,
          description: editDesc,
          category: editCat,
          imageUrl: editImg || null,
        },
        voterKey,
      );
      onStateUpdated(next);
      setEditingNomId(null);
      showSuccess('Номинация обновлена');
    } catch (err) {
      showError(err, 'Не удалось обновить номинацию.');
    }
  };

  const handleDeleteNomination = async (id: number) => {
    setActionErr(null);
    try {
      const next = await deleteNominationInSupabase(id, voterKey);
      onStateUpdated(next);
      showSuccess('Номинация удалена');
    } catch (err) {
      showError(err, 'Не удалось удалить номинацию.');
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    try {
      const next = await createParticipantInSupabase(
        {
          name: partName,
          handle: partHandle,
          tagline: partTagline,
        },
        voterKey,
      );
      onStateUpdated(next);
      setPartName('');
      setPartHandle('');
      setPartTagline('');
      showSuccess('Участник добавлен в состав OPG');
    } catch (err) {
      showError(err, 'Не удалось добавить участника.');
    }
  };

  const handleDeleteParticipant = async (id: number) => {
    setActionErr(null);
    try {
      const next = await deleteParticipantInSupabase(id, voterKey);
      onStateUpdated(next);
      showSuccess('Участник удален');
    } catch (err) {
      showError(err, 'Не удалось удалить участника.');
    }
  };

  const handleAddNominee = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    const participantId = selectedParticipantId ? Number(selectedParticipantId) : null;
    const pickedParticipant = participantId
      ? state.participants.find((p) => p.id === participantId)
      : undefined;

    const label = customNomineeLabel.trim() || pickedParticipant?.name || '';
    const pitch = nomineePitch.trim() || pickedParticipant?.tagline || '';

    if (!label) {
      setActionErr('Выберите участника из списка или введите название претендента.');
      return;
    }

    try {
      const next = await addNomineeInSupabase(
        {
          nominationId: targetNomId,
          participantId,
          label,
          pitch,
        },
        voterKey,
      );
      onStateUpdated(next);
      setSelectedParticipantId('');
      setCustomNomineeLabel('');
      setNomineePitch('');
      showSuccess('Претендент добавлен');
    } catch (err) {
      showError(err, 'Не удалось добавить претендента.');
    }
  };

  const handleDeleteNominee = async (id: number) => {
    setActionErr(null);
    try {
      const next = await deleteNomineeInSupabase(id, voterKey);
      onStateUpdated(next);
      showSuccess('Претендент удален');
    } catch (err) {
      showError(err, 'Не удалось удалить претендента.');
    }
  };

  const selectedNomination = state.nominations.find((n) => n.id === targetNomId);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111115] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <div className="text-xs text-[#D4AF37]">Панель организатора</div>
            <h2
              id="admin-modal-title"
              className="font-display text-2xl font-semibold text-[#F4F2EC]"
            >
              Управление премией Slay OPG
            </h2>
          </div>

          <div className="flex items-center gap-2">
            {isAdminAuthed && (
              <div className="flex items-center gap-2">
                {adminEmail && (
                  <span className="hidden sm:inline text-xs text-[#8E8E98]">
                    {adminEmail}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F2EC]"
                >
                  Выйти
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть админ-панель"
              className="rounded-lg border border-white/15 p-2 text-[#F4F2EC] hover:border-[#D4AF37]/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          {!isAdminAuthed ? (
            <form
              onSubmit={handleAuthSubmit}
              className="mx-auto max-w-md space-y-4 rounded-xl border border-white/10 bg-[#09090B] p-6"
            >
              <div className="flex items-center gap-2.5 text-[#E7C86E]">
                <KeyRound className="w-5 h-5" />
                <h3 className="text-base font-semibold">
                  Вход в админ-панель (Supabase Auth)
                </h3>
              </div>

              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Войдите под учетной записью администратора, созданной в разделе
                Authentication вашего проекта Supabase.
              </p>

              {!isSupabaseConfigured && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed"
                >
                  Сейчас приложение запущено в режиме предпросмотра без подключения к
                  базе. Добавьте переменные окружения{' '}
                  <span className="font-mono-num">VITE_SUPABASE_URL</span> и{' '}
                  <span className="font-mono-num">VITE_SUPABASE_ANON_KEY</span> на
                  Vercel или в <span className="font-mono-num">.env</span> и выполните
                  скрипт <span className="font-mono-num">supabase/schema.sql</span>.
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-email-input"
                  className="block text-xs text-[#A1A1AA] mb-1.5"
                >
                  Email администратора
                </label>
                <input
                  id="admin-email-input"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full rounded-lg border border-white/15 bg-[#111115] px-3.5 py-2.5 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs text-[#A1A1AA] mb-1.5"
                >
                  Пароль
                </label>
                <input
                  id="admin-password-input"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Введите пароль"
                  className="w-full rounded-lg border border-white/15 bg-[#111115] px-3.5 py-2.5 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              {authError && (
                <div role="alert" className="text-xs text-red-400">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy || !isSupabaseConfigured}
                className="w-full rounded-lg bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E7C86E] disabled:opacity-60 transition-colors"
              >
                {authBusy ? 'Проверка...' : 'Войти'}
              </button>
            </form>
          ) : (
            <>
              <div
                role="tablist"
                aria-label="Разделы админ-панели"
                className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[#09090B] p-1"
              >
                {[
                  { id: 'ceremony' as const, label: 'Церемония и статус' },
                  { id: 'nominations' as const, label: 'Номинации и фото' },
                  { id: 'participants' as const, label: 'Участники и претенденты' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-[#D4AF37] text-[#09090B]'
                        : 'text-[#A1A1AA] hover:text-[#F4F2EC]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {actionMsg && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
                  {actionMsg}
                </div>
              )}
              {actionErr && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-2.5 text-xs text-red-200"
                >
                  {actionErr}
                </div>
              )}

              {activeTab === 'ceremony' && (
                <div className="space-y-6">
                  <div className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-4">
                    <div className="text-sm font-semibold text-[#F4F2EC]">
                      Этап голосования (меняется мгновенно для всех через Supabase)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => void handlePhaseChange('scheduled')}
                        className={`rounded-lg border px-4 py-3 text-left text-xs transition-colors ${
                          state.status === 'scheduled'
                            ? 'border-[#D4AF37] bg-[#1B170F] text-[#E7C86E]'
                            : 'border-white/10 bg-[#111115] text-[#B5B3AC] hover:border-white/25'
                        }`}
                      >
                        <div className="font-semibold">Ожидание 25 декабря</div>
                        <div className="mt-1 text-[#8E8E98]">
                          Откроется автоматически по дате
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePhaseChange('active')}
                        className={`rounded-lg border px-4 py-3 text-left text-xs transition-colors ${
                          state.status === 'active'
                            ? 'border-[#D4AF37] bg-[#1B170F] text-[#E7C86E]'
                            : 'border-white/10 bg-[#111115] text-[#B5B3AC] hover:border-white/25'
                        }`}
                      >
                        <div className="font-semibold">Открыть голосование сейчас</div>
                        <div className="mt-1 text-[#8E8E98]">
                          Разрешить прием голосов сразу
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePhaseChange('finished')}
                        className={`rounded-lg border px-4 py-3 text-left text-xs transition-colors ${
                          state.status === 'finished'
                            ? 'border-[#D4AF37] bg-[#1B170F] text-[#E7C86E]'
                            : 'border-white/10 bg-[#111115] text-[#B5B3AC] hover:border-white/25'
                        }`}
                      >
                        <div className="font-semibold">Завершить голосование</div>
                        <div className="mt-1 text-[#8E8E98]">
                          Остановить прием и показать победителей
                        </div>
                      </button>
                    </div>
                  </div>

                  <form
                    onSubmit={handleSaveSettings}
                    className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-4"
                  >
                    <div className="text-sm font-semibold text-[#F4F2EC]">
                      Название сезона, дата старта и Telegram-бот
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label
                          htmlFor="season-title-input"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Название премии
                        </label>
                        <input
                          id="season-title-input"
                          type="text"
                          value={seasonTitleInput}
                          onChange={(e) => setSeasonTitleInput(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="start-date-input"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Дата автозапуска голосования
                        </label>
                        <input
                          id="start-date-input"
                          type="datetime-local"
                          value={startDateInput}
                          onChange={(e) => setStartDateInput(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="tg-username-input"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Username Telegram-бота
                        </label>
                        <input
                          id="tg-username-input"
                          type="text"
                          value={telegramUsernameInput}
                          onChange={(e) => setTelegramUsernameInput(e.target.value)}
                          placeholder="slay_opg_bot"
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E7C86E]"
                    >
                      Сохранить настройки
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-3">
                      <div className="text-sm font-semibold text-[#F4F2EC]">
                        Привязать свой Telegram к /admin
                      </div>
                      <p className="text-xs text-[#8E8E98]">
                        Создайте одноразовый код (хранится в таблице{' '}
                        <span className="font-mono-num">telegram_link_codes</span>) и
                        отправьте боту{' '}
                        <span className="font-mono-num text-[#F4F2EC]">
                          /linkadmin КОД
                        </span>
                        .
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleGenerateTelegramCode()}
                        className="rounded-lg border border-[#D4AF37]/50 px-3.5 py-2 text-xs font-semibold text-[#E7C86E] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors"
                      >
                        Создать код привязки
                      </button>
                      {linkCode && (
                        <div className="rounded-lg border border-white/10 bg-[#111115] px-3 py-2 font-mono-num text-sm text-[#E7C86E]">
                          /linkadmin {linkCode}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-3">
                      <div className="text-sm font-semibold text-[#F4F2EC]">
                        Очистить голоса
                      </div>
                      <p className="text-xs text-[#8E8E98]">
                        Обнуляет счетчики во всех номинациях, оставляя список номинаций и
                        участников нетронутым.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleResetVotes()}
                        className="rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-950/50 transition-colors"
                      >
                        {confirmReset
                          ? 'Нажмите еще раз для подтверждения'
                          : 'Сбросить все голоса'}
                      </button>
                    </div>
                  </div>

                  {state.nominations.length < 20 && (
                    <div className="rounded-xl border border-white/10 bg-[#09090B] p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2EC]">
                          <Database className="w-4 h-4 text-[#D4AF37]" />
                          <span>Загрузить стартовый набор в Supabase</span>
                        </div>
                        <p className="text-xs text-[#8E8E98]">
                          Добавляет недостающих участников из списка (32 чел.) и
                          номинации сезона (20 шт.) без перезаписи существующих записей.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={seedBusy}
                        onClick={() => void handleSeedDatabase()}
                        className="rounded-lg border border-[#D4AF37]/50 px-4 py-2 text-xs font-semibold text-[#E7C86E] hover:bg-[#D4AF37] hover:text-[#09090B] disabled:opacity-60 transition-colors"
                      >
                        {seedBusy ? 'Загрузка...' : 'Заполнить стартовые данные'}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'nominations' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateNomination}
                    className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-4"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F2EC]">
                      <Plus className="w-4 h-4 text-[#D4AF37]" />
                      <span>Добавить новую номинацию</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="new-nom-title"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Название номинации
                        </label>
                        <input
                          id="new-nom-title"
                          type="text"
                          required
                          value={newNomTitle}
                          onChange={(e) => setNewNomTitle(e.target.value)}
                          placeholder="Например, Легенда дискорда года"
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="new-nom-cat"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Категория
                        </label>
                        <select
                          id="new-nom-cat"
                          value={newNomCat}
                          onChange={(e) => setNewNomCat(e.target.value as NominationCategory)}
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                        >
                          {NOMINATION_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="new-nom-desc"
                        className="block text-xs text-[#8E8E98] mb-1"
                      >
                        Описание
                      </label>
                      <input
                        id="new-nom-desc"
                        type="text"
                        value={newNomDesc}
                        onChange={(e) => setNewNomDesc(e.target.value)}
                        placeholder="Короткое описание номинации"
                        className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[200px]">
                        <label
                          htmlFor="new-nom-img"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Ссылка на изображение (или загрузите в Supabase Storage)
                        </label>
                        <input
                          id="new-nom-img"
                          type="text"
                          value={newNomImg}
                          onChange={(e) => setNewNomImg(e.target.value)}
                          placeholder="https://..."
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC] focus:border-[#D4AF37] focus:outline-none"
                        />
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#18181D] px-3.5 py-2 text-xs font-medium text-[#E4E2DC] hover:border-[#D4AF37]/60">
                        <ImagePlus className="w-4 h-4 text-[#D4AF37]" />
                        <span>Загрузить фото</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleFileUpload(f, setNewNomImg);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <button
                        type="submit"
                        className="rounded-lg bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E7C86E]"
                      >
                        Создать номинацию
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-xs text-[#8E8E98]">Готовые обложки:</span>
                      {NOMINATION_IMAGE_PRESETS.map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => setNewNomImg(preset.url)}
                          className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                            newNomImg === preset.url
                              ? 'border-[#D4AF37] bg-[#1B170F] text-[#E7C86E]'
                              : 'border-white/10 bg-[#111115] text-[#A1A1AA] hover:text-[#F4F2EC]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </form>

                  <div className="space-y-3">
                    {state.nominations.map((nom) => {
                      const isEditing = editingNomId === nom.id;
                      return (
                        <div
                          key={nom.id}
                          className="rounded-xl border border-white/10 bg-[#09090B] p-4"
                        >
                          {!isEditing ? (
                            <div className="flex flex-wrap items-center justify-between gap-4">
                              <div className="min-w-0 flex-1">
                                <div className="text-sm font-semibold text-[#F4F2EC]">
                                  {nom.title}
                                </div>
                                <div className="text-xs text-[#8E8E98]">
                                  {nom.category} · {nom.nominees.length} претендентов ·{' '}
                                  {nom.imageUrl ? 'Фото прикреплено' : 'Без фото'}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditNomination(nom)}
                                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#E4E2DC] hover:border-[#D4AF37]/50"
                                >
                                  Редактировать / Фото
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteNomination(nom.id)}
                                  aria-label={`Удалить номинацию ${nom.title}`}
                                  className="rounded-lg border border-red-500/30 p-1.5 text-red-300 hover:bg-red-950/40"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input
                                  type="text"
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  aria-label="Название номинации"
                                  className="rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                                />
                                <select
                                  value={editCat}
                                  onChange={(e) =>
                                    setEditCat(e.target.value as NominationCategory)
                                  }
                                  aria-label="Категория номинации"
                                  className="rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                                >
                                  {NOMINATION_CATEGORIES.map((cat) => (
                                    <option key={cat} value={cat}>
                                      {cat}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <input
                                type="text"
                                value={editDesc}
                                onChange={(e) => setEditDesc(e.target.value)}
                                aria-label="Описание номинации"
                                className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                              />
                              <div className="flex flex-wrap items-center gap-3">
                                <input
                                  type="text"
                                  value={editImg}
                                  onChange={(e) => setEditImg(e.target.value)}
                                  placeholder="URL изображения"
                                  aria-label="URL изображения номинации"
                                  className="flex-1 min-w-[200px] rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                                />
                                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#18181D] px-3 py-2 text-xs text-[#E4E2DC]">
                                  <ImagePlus className="w-4 h-4 text-[#D4AF37]" />
                                  <span>Загрузить новое фото</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    className="sr-only"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) void handleFileUpload(f, setEditImg);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEditNomination(nom.id)}
                                  className="rounded-lg bg-[#D4AF37] px-4 py-1.5 text-xs font-semibold text-[#09090B]"
                                >
                                  Сохранить
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingNomId(null)}
                                  className="rounded-lg border border-white/15 px-4 py-1.5 text-xs text-[#A1A1AA]"
                                >
                                  Отмена
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'participants' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <form
                      onSubmit={handleAddParticipant}
                      className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-3"
                    >
                      <div className="text-sm font-semibold text-[#F4F2EC]">
                        Добавить участника (друга)
                      </div>
                      <input
                        type="text"
                        required
                        value={partName}
                        onChange={(e) => setPartName(e.target.value)}
                        placeholder="Имя и фамилия / ник"
                        aria-label="Имя участника"
                        className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                      />
                      <input
                        type="text"
                        value={partHandle}
                        onChange={(e) => setPartHandle(e.target.value)}
                        placeholder="Telegram (@username)"
                        aria-label="Telegram ник участника"
                        className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                      />
                      <input
                        type="text"
                        value={partTagline}
                        onChange={(e) => setPartTagline(e.target.value)}
                        placeholder="Короткое описание / фишка"
                        aria-label="Описание участника"
                        className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E7C86E]"
                      >
                        Добавить участника
                      </button>
                    </form>

                    <div className="rounded-xl border border-white/10 bg-[#09090B] p-4 space-y-2 max-h-80 overflow-y-auto">
                      <div className="text-xs font-medium text-[#8E8E98] mb-2">
                        Состав друзей ({state.participants.length})
                      </div>
                      {state.participants.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#111115] px-3 py-2"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-[#F4F2EC] truncate">
                              {p.name}
                            </div>
                            {p.handle && (
                              <div className="font-mono-num text-xs text-[#D4AF37] truncate">
                                {p.handle}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteParticipant(p.id)}
                            aria-label={`Удалить участника ${p.name}`}
                            className="shrink-0 rounded p-1 text-red-300 hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <form
                      onSubmit={handleAddNominee}
                      className="rounded-xl border border-white/10 bg-[#09090B] p-5 space-y-3"
                    >
                      <div className="text-sm font-semibold text-[#F4F2EC]">
                        Претенденты в номинации
                      </div>
                      <div>
                        <label
                          htmlFor="target-nom-select"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Выберите номинацию
                        </label>
                        <select
                          id="target-nom-select"
                          value={targetNomId}
                          onChange={(e) => setTargetNomId(Number(e.target.value))}
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                        >
                          {state.nominations.map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.title}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="pick-participant-select"
                          className="block text-xs text-[#8E8E98] mb-1"
                        >
                          Выбрать из участников (или оставьте пустым для своего варианта)
                        </label>
                        <select
                          id="pick-participant-select"
                          value={selectedParticipantId}
                          onChange={(e) => setSelectedParticipantId(e.target.value)}
                          className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                        >
                          <option value="">Свой вариант (трек, мем, пара...)</option>
                          {state.participants.map((p) => (
                            <option key={p.id} value={String(p.id)}>
                              {p.name} {p.handle}
                            </option>
                          ))}
                        </select>
                      </div>

                      <input
                        type="text"
                        value={customNomineeLabel}
                        onChange={(e) => setCustomNomineeLabel(e.target.value)}
                        placeholder="Название претендента (если свой вариант)"
                        aria-label="Название претендента"
                        className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                      />
                      <input
                        type="text"
                        value={nomineePitch}
                        onChange={(e) => setNomineePitch(e.target.value)}
                        placeholder="Почему номинирован (необязательно)"
                        aria-label="Описание заслуги претендента"
                        className="w-full rounded-lg border border-white/15 bg-[#111115] px-3 py-2 text-sm text-[#F4F2EC]"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E7C86E]"
                      >
                        Добавить в номинацию
                      </button>
                    </form>

                    <div className="rounded-xl border border-white/10 bg-[#09090B] p-4 space-y-2 max-h-80 overflow-y-auto">
                      <div className="text-xs font-medium text-[#8E8E98] mb-2">
                        Текущие претенденты ({selectedNomination?.nominees.length ?? 0})
                      </div>
                      {selectedNomination?.nominees.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#111115] px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[#F4F2EC] truncate">
                              {item.label}
                            </div>
                            <div className="text-xs text-[#8E8E98] font-mono-num">
                              Голосов: {item.votes}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDeleteNominee(item.id)}
                            aria-label={`Удалить претендента ${item.label}`}
                            className="shrink-0 rounded p-1 text-red-300 hover:bg-red-950/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '2026-12-25T00:00';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}
