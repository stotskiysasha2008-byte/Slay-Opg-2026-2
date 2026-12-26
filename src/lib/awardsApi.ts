import type { Session } from '@supabase/supabase-js';
import {
  AwardsStatePayload,
  INITIAL_NOMINATIONS_SEED,
  INITIAL_PARTICIPANTS_SEED,
  NOMINATION_CATEGORIES,
  NominationCategory,
  NominationRow,
  NomineeRow,
  ParticipantRow,
  SettingRow,
  VoteRow,
  VotingStatus,
  assembleAwardsState,
  buildPreviewAwardsState,
  resolveEffectivePhase,
  sanitizeImageUrl,
  slugifyTitle,
} from './awardsLogic';
import {
  SUPABASE_CONFIG_ERROR,
  getEnvTelegramUsername,
  isSupabaseConfigured,
  requireSupabase,
  supabase,
} from './supabase';

const STORAGE_BUCKET = 'nominations';
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function formatSupabaseError(error: { message?: string } | null | undefined, fallback: string): string {
  const msg = error?.message?.trim();
  if (!msg) return fallback;
  return msg;
}

export function normalizeVoterKey(rawKey: string): string {
  const clean = rawKey.trim().slice(0, 100);
  return clean.startsWith('web:') ? clean : `web:${clean}`;
}

export async function fetchAwardsState(rawVoterKey: string): Promise<AwardsStatePayload> {
  const envTelegramUsername = getEnvTelegramUsername();

  if (!isSupabaseConfigured || !supabase) {
    return buildPreviewAwardsState(envTelegramUsername);
  }

  const [settingsRes, participantsRes, nominationsRes, nomineesRes, resultsRes] =
    await Promise.all([
      supabase.from('settings').select('key, value'),
      supabase
        .from('participants')
        .select('id, name, handle, tagline, avatar_url')
        .order('id', { ascending: true }),
      supabase
        .from('nominations')
        .select('id, slug, title, description, category, image_url, sort_order')
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true }),
      supabase
        .from('nominees')
        .select('id, nomination_id, participant_id, custom_label, pitch, sort_order')
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true }),
      fetch('/api/results')
        .then((r) => (r.ok ? r.json() : { showResults: false, results: [] }))
        .catch(() => ({ showResults: false, results: [] })),
    ]);

  const firstError =
    settingsRes.error ||
    participantsRes.error ||
    nominationsRes.error ||
    nomineesRes.error;

  if (firstError) {
    throw new Error(
      formatSupabaseError(firstError, 'Не удалось загрузить данные из Supabase.'),
    );
  }

  const voterKey = rawVoterKey.trim() ? normalizeVoterKey(rawVoterKey) : '';

  // Если показ выключен — results будет пустым массивом []
  // Если включен — разворачиваем подсчитанные голоса обратно в массив для assembleAwardsState
  const votes: VoteRow[] = [];
  if (resultsRes?.showResults && Array.isArray(resultsRes.results)) {
    for (const row of resultsRes.results) {
      const count = Number(row.count) || 0;
      for (let i = 0; i < count; i += 1) {
        votes.push({
          nomination_id: Number(row.nomination_id),
          nominee_id: Number(row.nominee_id),
          voter_key: '',
          source: 'telegram',
        } as VoteRow);
      }
    }
  }

  return assembleAwardsState({
    settings: (settingsRes.data ?? []) as SettingRow[],
    participants: (participantsRes.data ?? []) as ParticipantRow[],
    nominations: (nominationsRes.data ?? []) as NominationRow[],
    nominees: (nomineesRes.data ?? []) as NomineeRow[],
    votes,
    voterKey,
    envTelegramUsername,
  });
}

export function subscribeAwardsRealtime(onChange: () => void): () => void {
  if (!isSupabaseConfigured || !supabase) {
    return () => {};
  }

  const client = supabase;
  let debounceTimer: number | null = null;
  const triggerRefresh = () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    debounceTimer = window.setTimeout(() => {
      debounceTimer = null;
      onChange();
    }, 180);
  };

  const channel = client
    .channel('slay-opg-realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'settings' },
      triggerRefresh,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'participants' },
      triggerRefresh,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'nominations' },
      triggerRefresh,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'nominees' },
      triggerRefresh,
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'votes' },
      triggerRefresh,
    )
    .subscribe();

  return () => {
    if (debounceTimer !== null) {
      window.clearTimeout(debounceTimer);
    }
    void client.removeChannel(channel);
  };
}

export async function castVoteInSupabase(input: {
  nominationId: number;
  nomineeId: number;
  voterKey: string;
  voterName: string;
  currentStatus: VotingStatus;
  votingStartsAt: string;
}): Promise<AwardsStatePayload> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(SUPABASE_CONFIG_ERROR);
  }

  const effectivePhase = resolveEffectivePhase(
    input.currentStatus,
    input.votingStartsAt,
    Date.now(),
  );
  if (effectivePhase === 'scheduled') {
    throw new Error(
      'Голосование откроется 25 декабря (или раньше по решению администратора).',
    );
  }
  if (effectivePhase === 'finished') {
    throw new Error('Голосование завершено администратором.');
  }

  const rawTgUser = localStorage.getItem('tg_user');
  const sessionToken = localStorage.getItem('tg_session_token');
  if (!rawTgUser || !sessionToken) {
    throw new Error('Сначала войди через Telegram-бота, чтобы проголосовать.');
  }

  let telegramUser: { id: number | string };
  try {
    telegramUser = JSON.parse(rawTgUser);
  } catch {
    throw new Error('Ошибка данных Telegram. Войди ещё раз.');
  }

  const response = await fetch('/api/vote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionToken,
      nomination_id: input.nominationId,
      nominee_id: input.nomineeId,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.ok) {
    throw new Error(
      data?.error || 'Не удалось сохранить голос. Проверьте вход через Telegram-бота.',
    );
  }

  return fetchAwardsState(`tg_${telegramUser.id}`);
}

// ---------- Admin Auth (Supabase Auth) ----------

export async function getAdminSession(): Promise<Session | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export function onAdminAuthChange(
  callback: (session: Session | null) => void,
): () => void {
  if (!isSupabaseConfigured || !supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInAdmin(email: string, password: string): Promise<Session> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error || !data.session) {
    throw new Error(
      formatSupabaseError(error, 'Неверный email или пароль администратора.'),
    );
  }
  return data.session;
}

export async function signOutAdmin(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

// ---------- Admin Mutations ----------

export async function updateSettingsInSupabase(
  input: {
    status?: VotingStatus;
    votingStartsAt?: string;
    seasonTitle?: string;
    telegramBotUsername?: string;
  },
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const upserts: Array<{ key: string; value: string }> = [];

  if (
    input.status === 'scheduled' ||
    input.status === 'active' ||
    input.status === 'finished'
  ) {
    upserts.push({ key: 'voting_status', value: input.status });
  }
  if (
    typeof input.votingStartsAt === 'string' &&
    !Number.isNaN(Date.parse(input.votingStartsAt))
  ) {
    upserts.push({ key: 'voting_starts_at', value: input.votingStartsAt });
  }
  if (typeof input.seasonTitle === 'string' && input.seasonTitle.trim().length > 0) {
    upserts.push({ key: 'season_title', value: input.seasonTitle.trim().slice(0, 80) });
  }
  if (typeof input.telegramBotUsername === 'string') {
    upserts.push({
      key: 'telegram_bot_username',
      value: input.telegramBotUsername.trim().replace(/^@+/, '').slice(0, 64),
    });
  }

  if (upserts.length > 0) {
    const { error } = await client
      .from('settings')
      .upsert(upserts, { onConflict: 'key' });
    if (error) {
      throw new Error(formatSupabaseError(error, 'Не удалось сохранить настройки.'));
    }
  }

  return fetchAwardsState(voterKey);
}

export async function createNominationInSupabase(
  input: {
    title: string;
    description: string;
    category: NominationCategory;
    imageUrl: string | null;
  },
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const title = input.title.trim().slice(0, 100);
  if (title.length < 2) {
    throw new Error('Введите название номинации.');
  }
  const description = input.description.trim().slice(0, 320);
  const category = NOMINATION_CATEGORIES.includes(input.category)
    ? input.category
    : 'Специальные';
  const imageUrl = sanitizeImageUrl(input.imageUrl);

  const { data: maxRows } = await client
    .from('nominations')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1);
  const sortOrder = ((maxRows?.[0]?.sort_order as number | undefined) ?? 0) + 1;
  const slug = `${slugifyTitle(title)}-${Date.now().toString(36)}`;

  const { error } = await client.from('nominations').insert({
    slug,
    title,
    description,
    category,
    image_url: imageUrl,
    sort_order: sortOrder,
  });
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось создать номинацию.'));
  }

  return fetchAwardsState(voterKey);
}

export async function updateNominationInSupabase(
  id: number,
  input: {
    title: string;
    description: string;
    category: NominationCategory;
    imageUrl: string | null;
  },
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const title = input.title.trim().slice(0, 100);
  if (title.length < 2) {
    throw new Error('Введите название номинации.');
  }
  const description = input.description.trim().slice(0, 320);
  const category = NOMINATION_CATEGORIES.includes(input.category)
    ? input.category
    : 'Специальные';
  const imageUrl = sanitizeImageUrl(input.imageUrl);

  const { error } = await client
    .from('nominations')
    .update({
      title,
      description,
      category,
      image_url: imageUrl,
    })
    .eq('id', id);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось обновить номинацию.'));
  }

  return fetchAwardsState(voterKey);
}

export async function deleteNominationInSupabase(
  id: number,
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const { error } = await client.from('nominations').delete().eq('id', id);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось удалить номинацию.'));
  }
  return fetchAwardsState(voterKey);
}

export async function createParticipantInSupabase(
  input: { name: string; handle: string; tagline: string },
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const name = input.name.trim().slice(0, 80);
  if (!name) {
    throw new Error('Введите имя участника.');
  }
  const { error } = await client.from('participants').insert({
    name,
    handle: input.handle.trim().slice(0, 40),
    tagline: input.tagline.trim().slice(0, 140),
  });
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось добавить участника.'));
  }
  return fetchAwardsState(voterKey);
}

export async function deleteParticipantInSupabase(
  id: number,
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const { error } = await client.from('participants').delete().eq('id', id);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось удалить участника.'));
  }
  return fetchAwardsState(voterKey);
}

export async function addNomineeInSupabase(
  input: {
    nominationId: number;
    participantId: number | null;
    label: string;
    pitch: string;
  },
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const label = input.label.trim().slice(0, 100);
  if (!label) {
    throw new Error('Выберите участника или введите название претендента.');
  }

  const { data: maxRows } = await client
    .from('nominees')
    .select('sort_order')
    .eq('nomination_id', input.nominationId)
    .order('sort_order', { ascending: false })
    .limit(1);
  const sortOrder = ((maxRows?.[0]?.sort_order as number | undefined) ?? 0) + 1;

  const { error } = await client.from('nominees').insert({
    nomination_id: input.nominationId,
    participant_id: input.participantId,
    custom_label: label,
    pitch: input.pitch.trim().slice(0, 180),
    sort_order: sortOrder,
  });
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось добавить претендента.'));
  }
  return fetchAwardsState(voterKey);
}

export async function deleteNomineeInSupabase(
  id: number,
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const { error } = await client.from('nominees').delete().eq('id', id);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось удалить претендента.'));
  }
  return fetchAwardsState(voterKey);
}

export async function resetAllVotesInSupabase(
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();
  const { error } = await client.from('votes').delete().gte('id', 0);
  if (error) {
    throw new Error(formatSupabaseError(error, 'Не удалось сбросить голоса.'));
  }
  return fetchAwardsState(voterKey);
}

export async function uploadNominationImage(file: File): Promise<string> {
  const client = requireSupabase();
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Допустимы только изображения PNG, JPG или WEBP.');
  }
  if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Размер файла не должен превышать 5 МБ.');
  }

  const ext =
    file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const filePath = `covers/${crypto.randomUUID()}.${ext}`;

  const { error } = await client.storage
    .from(STORAGE_BUCKET)
    .upload(filePath, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });

  if (error) {
    throw new Error(
      formatSupabaseError(
        error,
        'Не удалось загрузить файл в Supabase Storage (bucket "nominations").',
      ),
    );
  }

  const { data } = client.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function createTelegramLinkCodeInSupabase(): Promise<string> {
  const client = requireSupabase();
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const code = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const { error } = await client.from('telegram_link_codes').insert({
    code,
    expires_at: expiresAt,
  });
  if (error) {
    throw new Error(
      formatSupabaseError(error, 'Не удалось создать одноразовый код привязки.'),
    );
  }
  return code;
}

export async function seedInitialDataToSupabase(
  voterKey: string,
): Promise<AwardsStatePayload> {
  const client = requireSupabase();

  const { data: existingParticipants, error: existingPartErr } = await client
    .from('participants')
    .select('id, handle');
  if (existingPartErr) {
    throw new Error(
      formatSupabaseError(existingPartErr, 'Ошибка чтения таблицы participants.'),
    );
  }

  const participantIdByHandle = new Map<string, number>();
  for (const row of (existingParticipants ?? []) as Array<{ id: number; handle: string }>) {
    if (row.handle) {
      participantIdByHandle.set(row.handle, row.id);
    }
  }

  const missingParticipants = INITIAL_PARTICIPANTS_SEED.filter(
    (p) => !participantIdByHandle.has(p.handle),
  );
  if (missingParticipants.length > 0) {
    const { data: insertedParts, error: insertPartErr } = await client
      .from('participants')
      .insert(
        missingParticipants.map((p) => ({
          name: p.name,
          handle: p.handle,
          tagline: p.tagline,
        })),
      )
      .select('id, handle');
    if (insertPartErr) {
      throw new Error(
        formatSupabaseError(insertPartErr, 'Не удалось добавить стартовых участников.'),
      );
    }
    for (const row of (insertedParts ?? []) as Array<{ id: number; handle: string }>) {
      if (row.handle) {
        participantIdByHandle.set(row.handle, row.id);
      }
    }
  }

  const { data: existingNoms, error: existingNomErr } = await client
    .from('nominations')
    .select('id, title');
  if (existingNomErr) {
    throw new Error(
      formatSupabaseError(existingNomErr, 'Ошибка чтения таблицы nominations.'),
    );
  }
  const existingTitles = new Set(
    ((existingNoms ?? []) as Array<{ id: number; title: string }>).map((n) =>
      n.title.toLowerCase(),
    ),
  );

  for (let idx = 0; idx < INITIAL_NOMINATIONS_SEED.length; idx += 1) {
    const nom = INITIAL_NOMINATIONS_SEED[idx];
    if (existingTitles.has(nom.title.toLowerCase())) continue;

    const slug = `${slugifyTitle(nom.title)}-${idx + 1}`;
    const { data: insertedNom, error: nomErr } = await client
      .from('nominations')
      .insert({
        slug,
        title: nom.title,
        description: nom.description,
        category: nom.category,
        image_url: nom.imageUrl,
        sort_order: idx + 1,
      })
      .select('id')
      .single();

    if (nomErr || !insertedNom) {
      throw new Error(
        formatSupabaseError(nomErr, `Не удалось добавить номинацию «${nom.title}».`),
      );
    }

    if (nom.nominees.length > 0) {
      const { error: nomineeErr } = await client.from('nominees').insert(
        nom.nominees.map((n, nIdx) => ({
          nomination_id: insertedNom.id,
          participant_id: n.participantHandle
            ? (participantIdByHandle.get(n.participantHandle) ?? null)
            : null,
          custom_label: n.label,
          pitch: n.pitch,
          sort_order: nIdx + 1,
        })),
      );
      if (nomineeErr) {
        throw new Error(
          formatSupabaseError(
            nomineeErr,
            `Не удалось добавить претендентов в «${nom.title}».`,
          ),
        );
      }
    }
  }

  return fetchAwardsState(voterKey);
}