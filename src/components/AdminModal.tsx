import { ImagePlus, KeyRound, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  AwardsStatePayload,
  NOMINATION_CATEGORIES,
  NOMINATION_IMAGE_PRESETS,
  Nomination,
  NominationCategory,
  VotingStatus,
} from '../lib/awardsLogic';

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  state: AwardsStatePayload;
  adminToken: string | null;
  onAuthSuccess: (token: string) => void;
  onLogout: () => void;
  onStateUpdated: (nextState: AwardsStatePayload) => void;
}

type AdminTab = 'ceremony' | 'nominations' | 'participants';

export function AdminModal({
  open,
  onClose,
  state,
  adminToken,
  onAuthSuccess,
  onLogout,
  onStateUpdated,
}: AdminModalProps) {
  const [authStatus, setAuthStatus] = useState<{
    needsSetup: boolean;
    envManaged: boolean;
  } | null>(null);
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('ceremony');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);

  // Ceremony tab state
  const [seasonTitleInput, setSeasonTitleInput] = useState(state.seasonTitle);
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
    setStartDateInput(toLocalDateTimeInput(state.votingStartsAt));
    if (
      state.nominations.length > 0 &&
      !state.nominations.some((n) => n.id === targetNomId)
    ) {
      setTargetNomId(state.nominations[0].id);
    }
  }, [state, targetNomId]);

  useEffect(() => {
    if (!open || adminToken) return;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((data) => setAuthStatus(data))
      .catch(() => setAuthStatus({ needsSetup: false, envManaged: false }));
  }, [open, adminToken]);

  if (!open) return null;

  const authHeaders = () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken ?? ''}`,
  });

  const showSuccess = (msg: string) => {
    setActionErr(null);
    setActionMsg(msg);
    window.setTimeout(() => setActionMsg(null), 3000);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint = authStatus?.needsSetup ? '/api/auth/claim' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Ошибка авторизации.');
        return;
      }
      setPassword('');
      onAuthSuccess(data.token);
    } catch {
      setAuthError('Сетевая ошибка при входе.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFileUpload = async (
    file: File,
    onUrl: (url: string) => void,
  ): Promise<void> => {
    setActionErr(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result || '');
        const res = await fetch('/api/admin/upload', {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ dataUrl, filename: file.name }),
        });
        const data = await res.json();
        if (!res.ok) {
          setActionErr(data.error || 'Не удалось загрузить файл.');
          return;
        }
        onUrl(data.url);
        showSuccess('Изображение загружено');
      } catch {
        setActionErr('Ошибка загрузки файла.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePhaseChange = async (status: VotingStatus) => {
    setActionErr(null);
    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось изменить статус.');
      return;
    }
    onStateUpdated(data);
    showSuccess(
      status === 'active'
        ? 'Голосование открыто'
        : status === 'finished'
          ? 'Голосование завершено — итоги опубликованы'
          : 'Включен режим старта по расписанию (25 декабря)',
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    const parsedDate = new Date(startDateInput);
    const iso = Number.isNaN(parsedDate.getTime())
      ? undefined
      : parsedDate.toISOString();

    const res = await fetch('/api/admin/settings', {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        seasonTitle: seasonTitleInput,
        votingStartsAt: iso,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось сохранить настройки.');
      return;
    }
    onStateUpdated(data);
    showSuccess('Настройки премии сохранены');
  };

  const handleGenerateTelegramCode = async () => {
    setActionErr(null);
    const res = await fetch('/api/admin/telegram-link-code', {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось создать код.');
      return;
    }
    setLinkCode(data.code);
  };

  const handleResetVotes = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setConfirmReset(false);
    const res = await fetch('/api/admin/reset-votes', {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data);
      showSuccess('Все голоса обнулены');
    }
  };

  const handleCreateNomination = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    const res = await fetch('/api/admin/nominations', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        title: newNomTitle,
        description: newNomDesc,
        category: newNomCat,
        imageUrl: newNomImg || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось создать номинацию.');
      return;
    }
    onStateUpdated(data.state);
    setNewNomTitle('');
    setNewNomDesc('');
    setNewNomImg('');
    showSuccess('Номинация добавлена');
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
    const res = await fetch(`/api/admin/nominations/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({
        title: editTitle,
        description: editDesc,
        category: editCat,
        imageUrl: editImg || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось обновить номинацию.');
      return;
    }
    onStateUpdated(data);
    setEditingNomId(null);
    showSuccess('Номинация обновлена');
  };

  const handleDeleteNomination = async (id: number) => {
    setActionErr(null);
    const res = await fetch(`/api/admin/nominations/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data);
      showSuccess('Номинация удалена');
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionErr(null);
    const res = await fetch('/api/admin/participants', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        name: partName,
        handle: partHandle,
        tagline: partTagline,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось добавить участника.');
      return;
    }
    onStateUpdated(data.state);
    setPartName('');
    setPartHandle('');
    setPartTagline('');
    showSuccess('Участник добавлен в состав OPG');
  };

  const handleDeleteParticipant = async (id: number) => {
    const res = await fetch(`/api/admin/participants/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data);
      showSuccess('Участник удален');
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

    const res = await fetch('/api/admin/nominees', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        nominationId: targetNomId,
        participantId,
        label,
        pitch,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionErr(data.error || 'Не удалось добавить претендента.');
      return;
    }
    onStateUpdated(data.state);
    setSelectedParticipantId('');
    setCustomNomineeLabel('');
    setNomineePitch('');
    showSuccess('Претендент добавлен');
  };

  const handleDeleteNominee = async (id: number) => {
    const res = await fetch(`/api/admin/nominees/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdated(data);
      showSuccess('Претендент удален');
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
            {adminToken && (
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#A1A1AA] hover:text-[#F4F2EC]"
              >
                Выйти
              </button>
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
          {!adminToken ? (
            <form
              onSubmit={handleAuthSubmit}
              className="mx-auto max-w-md space-y-4 rounded-xl border border-white/10 bg-[#09090B] p-6"
            >
              <div className="flex items-center gap-2.5 text-[#E7C86E]">
                <KeyRound className="w-5 h-5" />
                <h3 className="text-base font-semibold">
                  {authStatus?.needsSetup
                    ? 'Создайте пароль администратора'
                    : 'Вход в админ-панель'}
                </h3>
              </div>

              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                {authStatus?.needsSetup
                  ? 'Задайте пароль организатора для первого запуска. Он сохранится в зашифрованном виде на сервере.'
                  : 'Введите пароль администратора (или ADMIN_PASSCODE из настроек сервера).'}
              </p>

              <div>
                <label
                  htmlFor="admin-password-input"
                  className="block text-xs text-[#A1A1AA] mb-1.5"
                >
                  Пароль администратора
                </label>
                <input
                  id="admin-password-input"
                  type="password"
                  required
                  minLength={4}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Минимум 4 символа"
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
                disabled={authBusy}
                className="w-full rounded-lg bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E7C86E] disabled:opacity-60 transition-colors"
              >
                {authBusy
                  ? 'Проверка...'
                  : authStatus?.needsSetup
                    ? 'Сохранить пароль и войти'
                    : 'Войти'}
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
                      Этап голосования (меняется мгновенно для всех)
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
                      Название сезона и дата старта
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                        Создайте одноразовый код и отправьте боту команду{' '}
                        <span className="font-mono-num text-[#F4F2EC]">/linkadmin КОД</span>.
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
                          Ссылка на изображение (или загрузите файл)
                        </label>
                        <input
                          id="new-nom-img"
                          type="text"
                          value={newNomImg}
                          onChange={(e) => setNewNomImg(e.target.value)}
                          placeholder="/uploads/... или https://..."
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
                            className="rounded p-1 text-red-300 hover:bg-red-950/40"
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
