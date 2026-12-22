export type VotingStatus = 'scheduled' | 'active' | 'finished';

export type NominationCategory =
  | 'Главные'
  | 'Характер и вайб'
  | 'Игры и баттл'
  | 'Музыка и мемы'
  | 'Специальные';

export const NOMINATION_CATEGORIES: NominationCategory[] = [
  'Главные',
  'Характер и вайб',
  'Игры и баттл',
  'Музыка и мемы',
  'Специальные',
];

export const DEFAULT_VOTING_START_ISO = '2026-12-25T00:00:00+03:00';

export const HERO_STAGE_IMAGE = '/src/assets/images/hero_slay_stage_1795394077214.jpg';
export const CROWN_IMAGE = '/src/assets/images/nomination_slay_crown_1795394077353.jpg';
export const GAMING_IMAGE = '/src/assets/images/nomination_gaming_arena_1795394077266.jpg';
export const MUSIC_IMAGE = '/src/assets/images/nomination_music_mic_1795394078136.jpg';
export const STYLE_IMAGE = '/src/assets/images/nomination_style_editorial_1795394077263.jpg';

export interface Participant {
  id: number;
  name: string;
  handle: string;
  tagline: string;
  avatarUrl: string | null;
}

export interface Nominee {
  id: number;
  nominationId: number;
  participantId: number | null;
  label: string;
  pitch: string;
  votes: number;
  webVotes: number;
  telegramVotes: number;
  sortOrder: number;
}

export interface Nomination {
  id: number;
  slug: string;
  title: string;
  description: string;
  category: NominationCategory;
  imageUrl: string | null;
  sortOrder: number;
  nominees: Nominee[];
  totalVotes: number;
}

export interface TelegramBotStatus {
  configured: boolean;
  running: boolean;
  username: string | null;
  adminCount: number;
}

export interface AwardsStatePayload {
  seasonTitle: string;
  status: VotingStatus;
  effectivePhase: VotingStatus;
  votingStartsAt: string;
  totalVotes: number;
  totalParticipants: number;
  nominations: Nomination[];
  participants: Participant[];
  myVotes: Record<number, number>;
  telegram: TelegramBotStatus;
  serverTime: string;
}

export interface CountdownParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
}

export interface NomineeResult extends Nominee {
  percentage: number;
  isLeader: boolean;
  rank: number;
}

export interface NominationResultSummary {
  nominationId: number;
  title: string;
  totalVotes: number;
  winners: NomineeResult[];
  rankedNominees: NomineeResult[];
}

export function resolveEffectivePhase(
  status: VotingStatus,
  votingStartsAtIso: string,
  nowMs: number = Date.now(),
): VotingStatus {
  if (status === 'finished') {
    return 'finished';
  }
  if (status === 'active') {
    return 'active';
  }
  const startMs = Date.parse(votingStartsAtIso);
  if (Number.isFinite(startMs) && nowMs >= startMs) {
    return 'active';
  }
  return 'scheduled';
}

export function computeCountdown(
  targetIso: string,
  nowMs: number = Date.now(),
): CountdownParts {
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs) || nowMs >= targetMs) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true };
  }
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return { days, hours, minutes, seconds, expired: false };
}

export function computeNominationResults(
  nomination: Pick<Nomination, 'id' | 'title' | 'nominees'>,
): NominationResultSummary {
  const totalVotes = nomination.nominees.reduce((acc, item) => acc + item.votes, 0);
  const sorted = [...nomination.nominees].sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes;
    return a.sortOrder - b.sortOrder;
  });

  const topVotes = sorted.length > 0 ? sorted[0].votes : 0;

  let currentRank = 1;
  const rankedNominees: NomineeResult[] = sorted.map((item, idx) => {
    if (idx > 0 && item.votes < sorted[idx - 1].votes) {
      currentRank = idx + 1;
    }
    const percentage =
      totalVotes > 0 ? Math.round((item.votes / totalVotes) * 1000) / 10 : 0;
    return {
      ...item,
      percentage,
      isLeader: totalVotes > 0 && item.votes === topVotes,
      rank: currentRank,
    };
  });

  const winners = rankedNominees.filter((n) => n.isLeader);

  return {
    nominationId: nomination.id,
    title: nomination.title,
    totalVotes,
    winners,
    rankedNominees,
  };
}

export function sanitizeImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/uploads/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function slugifyTitle(title: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh',
    з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o',
    п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts',
    ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  };
  return title
    .toLowerCase()
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'nomination';
}

export function formatVotingStartLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '25 декабря';
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Moscow',
  });
}

export interface SettingRow {
  key: string;
  value: string;
}

export interface ParticipantRow {
  id: number;
  name: string;
  handle: string;
  tagline: string;
  avatar_url: string | null;
}

export interface NominationRow {
  id: number;
  slug: string;
  title: string;
  description: string;
  category: string;
  image_url: string | null;
  sort_order: number;
}

export interface NomineeRow {
  id: number;
  nomination_id: number;
  participant_id: number | null;
  custom_label: string;
  pitch: string;
  sort_order: number;
}

export interface VoteRow {
  nomination_id: number;
  nominee_id: number;
  voter_key: string;
  source: string;
}

export function assembleAwardsState(input: {
  settings: SettingRow[];
  participants: ParticipantRow[];
  nominations: NominationRow[];
  nominees: NomineeRow[];
  votes: VoteRow[];
  voterKey: string;
  envTelegramUsername?: string | null;
  nowMs?: number;
}): AwardsStatePayload {
  const settingsMap = new Map<string, string>();
  for (const row of input.settings) {
    settingsMap.set(row.key, row.value);
  }

  const seasonTitle = settingsMap.get('season_title')?.trim() || 'Премия Slay OPG 2026';
  const rawStatus = settingsMap.get('voting_status') ?? 'scheduled';
  const status: VotingStatus =
    rawStatus === 'active' || rawStatus === 'finished' ? rawStatus : 'scheduled';
  const votingStartsAt =
    settingsMap.get('voting_starts_at')?.trim() || DEFAULT_VOTING_START_ISO;
  const effectivePhase = resolveEffectivePhase(
    status,
    votingStartsAt,
    input.nowMs ?? Date.now(),
  );

  const dbTelegramUsername =
    settingsMap.get('telegram_bot_username')?.trim().replace(/^@+/, '') || null;
  const telegramUsername =
    dbTelegramUsername ||
    input.envTelegramUsername?.trim().replace(/^@+/, '') ||
    null;

  const adminIdsRaw = settingsMap.get('telegram_admin_ids') ?? '';
  const adminCount = adminIdsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean).length;

  const participants: Participant[] = [...input.participants]
    .sort((a, b) => a.id - b.id)
    .map((r) => ({
      id: r.id,
      name: r.name,
      handle: r.handle ?? '',
      tagline: r.tagline ?? '',
      avatarUrl: sanitizeImageUrl(r.avatar_url),
    }));

  const participantNameById = new Map<number, string>();
  for (const p of participants) {
    participantNameById.set(p.id, p.name);
  }

  const voteStats = new Map<
    number,
    { total: number; web: number; telegram: number }
  >();
  const myVotes: Record<number, number> = {};
  const normalizedVoterKey = input.voterKey.trim();

  for (const vote of input.votes) {
    const stat = voteStats.get(vote.nominee_id) ?? {
      total: 0,
      web: 0,
      telegram: 0,
    };
    stat.total += 1;
    if (vote.source === 'telegram') {
      stat.telegram += 1;
    } else {
      stat.web += 1;
    }
    voteStats.set(vote.nominee_id, stat);

    if (normalizedVoterKey && vote.voter_key === normalizedVoterKey) {
      myVotes[vote.nomination_id] = vote.nominee_id;
    }
  }

  const nomineesByNomination = new Map<number, Nominee[]>();
  for (const row of input.nominees) {
    const stat = voteStats.get(row.id) ?? { total: 0, web: 0, telegram: 0 };
    const resolvedLabel =
      row.participant_id && participantNameById.has(row.participant_id)
        ? (participantNameById.get(row.participant_id) as string)
        : row.custom_label;
    const list = nomineesByNomination.get(row.nomination_id) ?? [];
    list.push({
      id: row.id,
      nominationId: row.nomination_id,
      participantId: row.participant_id,
      label: resolvedLabel,
      pitch: row.pitch ?? '',
      votes: stat.total,
      webVotes: stat.web,
      telegramVotes: stat.telegram,
      sortOrder: row.sort_order ?? 0,
    });
    nomineesByNomination.set(row.nomination_id, list);
  }

  const nominations: Nomination[] = [...input.nominations]
    .sort((a, b) => {
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return a.id - b.id;
    })
    .map((row) => {
      const nominees = (nomineesByNomination.get(row.id) ?? []).sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.id - b.id;
      });
      const totalVotes = nominees.reduce((sum, n) => sum + n.votes, 0);
      const category = NOMINATION_CATEGORIES.includes(
        row.category as NominationCategory,
      )
        ? (row.category as NominationCategory)
        : 'Специальные';

      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description ?? '',
        category,
        imageUrl: sanitizeImageUrl(row.image_url),
        sortOrder: row.sort_order ?? 0,
        nominees,
        totalVotes,
      };
    });

  const totalVotes = nominations.reduce((sum, n) => sum + n.totalVotes, 0);

  return {
    seasonTitle,
    status,
    effectivePhase,
    votingStartsAt,
    totalVotes,
    totalParticipants: participants.length,
    nominations,
    participants,
    myVotes,
    telegram: {
      configured: Boolean(telegramUsername),
      running: Boolean(telegramUsername),
      username: telegramUsername,
      adminCount,
    },
    serverTime: new Date(input.nowMs ?? Date.now()).toISOString(),
  };
}

export function buildPreviewAwardsState(
  envTelegramUsername?: string | null,
  nowMs: number = Date.now(),
): AwardsStatePayload {
  const participants: ParticipantRow[] = INITIAL_PARTICIPANTS_SEED.map((p, idx) => ({
    id: idx + 1,
    name: p.name,
    handle: p.handle,
    tagline: p.tagline,
    avatar_url: null,
  }));

  const participantIdByHandle = new Map<string, number>();
  for (const p of participants) {
    participantIdByHandle.set(p.handle, p.id);
  }

  let nextNomineeId = 1;
  const nominations: NominationRow[] = [];
  const nominees: NomineeRow[] = [];

  INITIAL_NOMINATIONS_SEED.forEach((nom, idx) => {
    const nomId = idx + 1;
    nominations.push({
      id: nomId,
      slug: `${slugifyTitle(nom.title)}-${nomId}`,
      title: nom.title,
      description: nom.description,
      category: nom.category,
      image_url: nom.imageUrl,
      sort_order: nomId,
    });
    nom.nominees.forEach((n, nIdx) => {
      nominees.push({
        id: nextNomineeId++,
        nomination_id: nomId,
        participant_id: n.participantHandle
          ? (participantIdByHandle.get(n.participantHandle) ?? null)
          : null,
        custom_label: n.label,
        pitch: n.pitch,
        sort_order: nIdx + 1,
      });
    });
  });

  return assembleAwardsState({
    settings: [
      { key: 'season_title', value: 'Премия Slay OPG 2026' },
      { key: 'voting_status', value: 'scheduled' },
      { key: 'voting_starts_at', value: DEFAULT_VOTING_START_ISO },
    ],
    participants,
    nominations,
    nominees,
    votes: [],
    voterKey: '',
    envTelegramUsername,
    nowMs,
  });
}

export const NOMINATION_IMAGE_PRESETS = [
  { label: 'Корона', url: CROWN_IMAGE },
  { label: 'Сцена', url: HERO_STAGE_IMAGE },
  { label: 'Гейминг', url: GAMING_IMAGE },
  { label: 'Музыка', url: MUSIC_IMAGE },
  { label: 'Стиль', url: STYLE_IMAGE },
];

export interface SeedParticipant {
  name: string;
  handle: string;
  tagline: string;
}

export interface SeedNomination {
  title: string;
  description: string;
  category: NominationCategory;
  imageUrl: string;
  nominees: Array<{
    participantHandle?: string;
    label: string;
    pitch: string;
  }>;
}

export const INITIAL_PARTICIPANTS_SEED: SeedParticipant[] = [
  { name: 'Сергей Грищук', handle: '@Tw1bet', tagline: '' },
  { name: 'Влад Куничик', handle: '@vla_D1', tagline: '' },
  { name: 'Артем Хан', handle: '@pema2281488pozvoniimipodbrosim', tagline: '' },
  { name: 'Дима Бяков', handle: '@DmitrySkalleto', tagline: '' },
  { name: 'Егор Шепшелей', handle: '@axequzee', tagline: '' },
  { name: 'Вадим Бухлитский', handle: '@buhlitskiy044', tagline: '' },
  { name: 'Вова Потапенко', handle: '@hgfddsb', tagline: '' },
  { name: 'Иван Шваб', handle: '@KAP0ttt', tagline: '' },
  { name: 'Иван Харченко', handle: '@khrchnk2', tagline: '' },
  { name: 'Дима Левковский', handle: '@q1ska', tagline: '' },
  { name: 'Даня Сорокин', handle: '@humiliattted', tagline: '' },
  { name: 'Дима Редчиц', handle: '@Yshatiy', tagline: '' },
  { name: 'Платон Левковский', handle: '@kynichikcrazypig', tagline: '' },
  { name: 'Денис Захарчук', handle: '@zaharovruch', tagline: '' },
  { name: 'Артем Филоненко', handle: '@artem_2312', tagline: '' },
  { name: 'Никита Самойленко', handle: '@Blood_on_the_wall', tagline: '' },
  { name: 'Полина Фирова', handle: '@laggvvisss', tagline: '' },
  { name: 'Егор Цалко', handle: '@egortsalk', tagline: '' },
  { name: 'Ростик Соболь', handle: '@dodofgo', tagline: '' },
  { name: 'Рома Коруд', handle: '@eeeeeeeeeeeeeee5deneg', tagline: '' },
  { name: 'Влад Коруд', handle: '@VLADYSLAV_KORUD_23', tagline: '' },
  { name: 'Карина Мотрук', handle: '@motrukkkarina', tagline: '' },
  { name: 'Виталя Стебивка', handle: '@wee_tal', tagline: '' },
  { name: 'Егор Шиманский', handle: '@e_shimm', tagline: '' },
  { name: 'Даня Яковенко', handle: '@konwixxx', tagline: '' },
  { name: 'Богдан Путятин', handle: '@Puchacho_ovr', tagline: '' },
  { name: 'Даша Шепшелей', handle: 'Обьект СМ', tagline: '' },
  { name: 'Богдан Зьолко', handle: '@Xgljz', tagline: '' },
  { name: 'Максим Юрченко', handle: '@Mqqqlqk', tagline: '' },
  { name: 'Тимофей Феврикс', handle: '@fewwwrix', tagline: '' },
  { name: 'Виталя Кураченко', handle: '@freeusedrugs', tagline: '' },
  { name: 'Саша Стоцкий', handle: '@Baton_Wav', tagline: '' },
];

export const INITIAL_NOMINATIONS_SEED: SeedNomination[] = [
  {
    title: 'Slay King OPG',
    description: 'Главный титул года среди парней компании: харизма, влияние на движ и максимальный стиль.',
    category: 'Главные',
    imageUrl: CROWN_IMAGE,
    nominees: [
      { participantHandle: '@Baton_Wav', label: 'Саша Стоцкий', pitch: '' },
      { participantHandle: '@Tw1bet', label: 'Сергей Грищук', pitch: '' },
      { participantHandle: '@vla_D1', label: 'Влад Куничик', pitch: '' },
      { participantHandle: '@axequzee', label: 'Егор Шепшелей', pitch: '' },
    ],
  },
  {
    title: 'Slay Queen OPG',
    description: 'Королева года в тусовке OPG: задавала тон, собирала всех вместе и сияла на каждом вечере.',
    category: 'Главные',
    imageUrl: CROWN_IMAGE,
    nominees: [
      { participantHandle: '@laggvvisss', label: 'Полина Фирова', pitch: '' },
      { participantHandle: '@motrukkkarina', label: 'Карина Мотрук', pitch: '' },
      { participantHandle: 'Обьект СМ', label: 'Даша Шепшелей', pitch: '' },
    ],
  },
  {
    title: 'Прорыв года',
    description: 'Кто удивил компанию сильнее всех: новый уровень в жизни, делах, контенте или личном росте.',
    category: 'Главные',
    imageUrl: HERO_STAGE_IMAGE,
    nominees: [
      { participantHandle: '@q1ska', label: 'Дима Левковский', pitch: '' },
      { participantHandle: '@fewwwrix', label: 'Тимофей Феврикс', pitch: '' },
      { participantHandle: '@egortsalk', label: 'Егор Цалко', pitch: '' },
    ],
  },
  {
    title: 'Стиль года',
    description: 'Лучший гардероб, образы на встречах и безошибочное чувство кадра в любой локации.',
    category: 'Характер и вайб',
    imageUrl: STYLE_IMAGE,
    nominees: [
      { participantHandle: '@laggvvisss', label: 'Полина Фирова', pitch: '' },
      { participantHandle: '@VLADYSLAV_KORUD_23', label: 'Влад Коруд', pitch: '' },
      { participantHandle: '@buhlitskiy044', label: 'Вадим Бухлитский', pitch: '' },
    ],
  },
  {
    title: 'Мем года',
    description: 'Событие, цитата или ситуация из чата OPG, которая жила в стикерах весь год.',
    category: 'Музыка и мемы',
    imageUrl: STYLE_IMAGE,
    nominees: [
      { label: '«Я только на один каток» до утра', pitch: 'Добавьте свои локальные мемы в админке' },
      { label: 'Ночной войс без тормозов', pitch: 'Редактируется через /admin в боте или на сайте' },
    ],
  },
  {
    title: 'Человек мем года',
    description: 'Тот самый друг, чьи фразы и реакции автоматически становятся локальной классикой.',
    category: 'Музыка и мемы',
    imageUrl: STYLE_IMAGE,
    nominees: [
      { participantHandle: '@pema2281488pozvoniimipodbrosim', label: 'Артем Хан', pitch: '' },
      { participantHandle: '@eeeeeeeeeeeeeee5deneg', label: 'Рома Коруд', pitch: '' },
      { participantHandle: '@kynichikcrazypig', label: 'Платон Левковский', pitch: '' },
    ],
  },
  {
    title: 'Харизма года',
    description: 'Человек, который заходит в комнату или голосовой канал и сразу забирает все внимание.',
    category: 'Характер и вайб',
    imageUrl: HERO_STAGE_IMAGE,
    nominees: [
      { participantHandle: '@DmitrySkalleto', label: 'Дима Бяков', pitch: '' },
      { participantHandle: '@dodofgo', label: 'Ростик Соболь', pitch: '' },
      { participantHandle: '@motrukkkarina', label: 'Карина Мотрук', pitch: '' },
    ],
  },
  {
    title: 'Дота плеер года',
    description: 'Лучший по рейтингу, клатч-моментам или хотя бы по желанию не фидить после 20-й минуты.',
    category: 'Игры и баттл',
    imageUrl: GAMING_IMAGE,
    nominees: [
      { participantHandle: '@humiliattted', label: 'Даня Сорокин', pitch: '' },
      { participantHandle: '@khrchnk2', label: 'Иван Харченко', pitch: '' },
      { participantHandle: '@Yshatiy', label: 'Дима Редчиц', pitch: '' },
    ],
  },
  {
    title: 'КС плеер года',
    description: 'Эйсы, хайлайты на мираже и железные нервы в клатче 1 в 4 под крики тиммейтов.',
    category: 'Игры и баттл',
    imageUrl: GAMING_IMAGE,
    nominees: [
      { participantHandle: '@KAP0ttt', label: 'Иван Шваб', pitch: '' },
      { participantHandle: '@Blood_on_the_wall', label: 'Никита Самойленко', pitch: '' },
      { participantHandle: '@konwixxx', label: 'Даня Яковенко', pitch: '' },
    ],
  },
  {
    title: 'Пара года',
    description: 'Самый гармоничный или легендарный дуэт компании — в жизни, в кадре или в совместном пати.',
    category: 'Главные',
    imageUrl: CROWN_IMAGE,
    nominees: [
      { label: 'Дуэт #1 (настройте в админке)', pitch: 'Укажите актуальные пары в админ-панели или боте' },
      { label: 'Дуэт #2 (настройте в админке)', pitch: '' },
    ],
  },
  {
    title: 'Боец года',
    description: 'За стойкость, спортивный дух, зал, спарринги или умение идти до конца вопреки всему.',
    category: 'Игры и баттл',
    imageUrl: HERO_STAGE_IMAGE,
    nominees: [
      { participantHandle: '@artem_2312', label: 'Артем Филоненко', pitch: '' },
      { participantHandle: '@Puchacho_ovr', label: 'Богдан Путятин', pitch: '' },
      { participantHandle: '@Xgljz', label: 'Богдан Зьолко', pitch: '' },
    ],
  },
  {
    title: 'Репер года',
    description: 'Мастер флоу на домашних фристайлах, в караоке и в голосовых чата OPG.',
    category: 'Музыка и мемы',
    imageUrl: MUSIC_IMAGE,
    nominees: [
      { participantHandle: '@freeusedrugs', label: 'Виталя Кураченко', pitch: '' },
      { participantHandle: '@wee_tal', label: 'Виталя Стебивка', pitch: '' },
      { participantHandle: '@Mqqqlqk', label: 'Максим Юрченко', pitch: '' },
    ],
  },
  {
    title: 'Трек года',
    description: 'Гимн тусовок 2026: композиция, под которую компания собиралась чаще всего.',
    category: 'Музыка и мемы',
    imageUrl: MUSIC_IMAGE,
    nominees: [
      { label: 'Главный трек сезона #1', pitch: 'Добавьте любимые треки компании в админке' },
      { label: 'Главный трек сезона #2', pitch: '' },
    ],
  },
  {
    title: 'Рейдж года',
    description: 'Самый громкий срыв микрофона, удар по столу и легендарный тильт в истории нашего дискорда.',
    category: 'Игры и баттл',
    imageUrl: GAMING_IMAGE,
    nominees: [
      { participantHandle: '@zaharovruch', label: 'Денис Захарчук', pitch: '' },
      { participantHandle: '@e_shimm', label: 'Егор Шиманский', pitch: '' },
      { participantHandle: '@hgfddsb', label: 'Вова Потапенко', pitch: '' },
    ],
  },
  {
    title: 'Человек кринж года',
    description: 'Любящая номинация за самые смелые, неловкие и незабываемые поступки на глазах у всей компании.',
    category: 'Музыка и мемы',
    imageUrl: STYLE_IMAGE,
    nominees: [
      { participantHandle: '@pema2281488pozvoniimipodbrosim', label: 'Артем Хан', pitch: '' },
      { participantHandle: '@eeeeeeeeeeeeeee5deneg', label: 'Рома Коруд', pitch: '' },
      { participantHandle: '@dodofgo', label: 'Ростик Соболь', pitch: '' },
    ],
  },
  {
    title: 'Токсик года',
    description: 'Ироничный щитпостинг в чате, подколы без пощады и самый острый язык OPG.',
    category: 'Характер и вайб',
    imageUrl: GAMING_IMAGE,
    nominees: [
      { participantHandle: '@humiliattted', label: 'Даня Сорокин', pitch: '' },
      { participantHandle: '@axequzee', label: 'Егор Шепшелей', pitch: '' },
      { participantHandle: '@zaharovruch', label: 'Денис Захарчук', pitch: '' },
    ],
  },
  {
    title: 'Самый добрый человек года',
    description: 'Тот, кто всегда выручит ночью, поддержит словом, привезет кофе и не даст компании развалиться.',
    category: 'Характер и вайб',
    imageUrl: HERO_STAGE_IMAGE,
    nominees: [
      { participantHandle: 'Обьект СМ', label: 'Даша Шепшелей', pitch: '' },
      { participantHandle: '@motrukkkarina', label: 'Карина Мотрук', pitch: '' },
      { participantHandle: '@laggvvisss', label: 'Полина Фирова', pitch: '' },
    ],
  },
  {
    title: 'Мигрант года',
    description: 'Рекордсмен по переездам, вокзалам, аэропортам и смене локаций среди всех друзей.',
    category: 'Специальные',
    imageUrl: STYLE_IMAGE,
    nominees: [
      { participantHandle: '@vla_D1', label: 'Влад Куничик', pitch: '' },
      { participantHandle: '@VLADYSLAV_KORUD_23', label: 'Влад Коруд', pitch: '' },
      { participantHandle: '@Baton_Wav', label: 'Саша Стоцкий', pitch: '' },
    ],
  },
  {
    title: 'Хрон Года',
    description: 'Главный хроникер, ночной марафонец и герой самых продолжительных посиделок компании OPG.',
    category: 'Специальные',
    imageUrl: STYLE_IMAGE,
    nominees: [
      { participantHandle: '@freeusedrugs', label: 'Виталя Кураченко', pitch: '' },
      { participantHandle: '@wee_tal', label: 'Виталя Стебивка', pitch: '' },
      { participantHandle: '@Tw1bet', label: 'Сергей Грищук', pitch: '' },
    ],
  },
  {
    title: 'Мероприятие Года',
    description: 'Самая легендарная встреча, выезд, празднование или вечеринка компании OPG за весь год.',
    category: 'Специальные',
    imageUrl: HERO_STAGE_IMAGE,
    nominees: [
      { label: 'Главный сбор компании #1', pitch: 'Добавьте ключевые встречи и тусовки в админке' },
      { label: 'Выезд / вечеринка сезона #2', pitch: 'Редактируется через /admin в боте или на сайте' },
    ],
  },
];
