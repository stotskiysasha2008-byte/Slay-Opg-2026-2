import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  AwardsStatePayload,
  DEFAULT_VOTING_START_ISO,
  INITIAL_NOMINATIONS_SEED,
  INITIAL_PARTICIPANTS_SEED,
  NOMINATION_CATEGORIES,
  Nomination,
  NominationCategory,
  Nominee,
  Participant,
  VotingStatus,
  resolveEffectivePhase,
  sanitizeImageUrl,
  slugifyTitle,
} from '../src/lib/awardsLogic';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'slay_opg.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    handle TEXT NOT NULL DEFAULT '',
    tagline TEXT NOT NULL DEFAULT '',
    avatar_url TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS nominations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Главные',
    image_url TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS nominees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nomination_id INTEGER NOT NULL,
    participant_id INTEGER,
    custom_label TEXT NOT NULL,
    pitch TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (nomination_id) REFERENCES nominations(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS votes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nomination_id INTEGER NOT NULL,
    nominee_id INTEGER NOT NULL,
    voter_key TEXT NOT NULL,
    voter_name TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'web',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (nomination_id, voter_key),
    FOREIGN KEY (nomination_id) REFERENCES nominations(id) ON DELETE CASCADE,
    FOREIGN KEY (nominee_id) REFERENCES nominees(id) ON DELETE CASCADE
  );
`);

function ensureDefaultSettings(): void {
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
  );
  insertSetting.run('season_title', 'Премия Slay OPG 2026');
  insertSetting.run('voting_status', 'scheduled');
  insertSetting.run('voting_starts_at', DEFAULT_VOTING_START_ISO);
  insertSetting.run('telegram_admin_ids', '');
}

function seedDatabaseIfEmpty(): void {
  ensureDefaultSettings();
  const countRow = db
    .prepare('SELECT COUNT(*) as cnt FROM nominations')
    .get() as { cnt: number };

  if (countRow && countRow.cnt > 0) {
    return;
  }

  const insertParticipant = db.prepare(
    'INSERT INTO participants (name, handle, tagline) VALUES (?, ?, ?)',
  );
  const participantIdByHandle = new Map<string, number>();

  for (const p of INITIAL_PARTICIPANTS_SEED) {
    const res = insertParticipant.run(p.name, p.handle, p.tagline);
    participantIdByHandle.set(p.handle, Number(res.lastInsertRowid));
  }

  const insertNomination = db.prepare(
    'INSERT INTO nominations (slug, title, description, category, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
  );
  const insertNominee = db.prepare(
    'INSERT INTO nominees (nomination_id, participant_id, custom_label, pitch, sort_order) VALUES (?, ?, ?, ?, ?)',
  );

  INITIAL_NOMINATIONS_SEED.forEach((nom, idx) => {
    const baseSlug = slugifyTitle(nom.title);
    const uniqueSlug = `${baseSlug}-${idx + 1}`;
    const nomRes = insertNomination.run(
      uniqueSlug,
      nom.title,
      nom.description,
      nom.category,
      nom.imageUrl,
      idx + 1,
    );
    const nominationId = Number(nomRes.lastInsertRowid);

    nom.nominees.forEach((n, nIdx) => {
      const participantId = n.participantHandle
        ? (participantIdByHandle.get(n.participantHandle) ?? null)
        : null;
      insertNominee.run(
        nominationId,
        participantId,
        n.label,
        n.pitch,
        nIdx + 1,
      );
    });
  });
}

function migrateRosterAndChronNomination(): void {
  const migratedRow = db
    .prepare("SELECT value FROM settings WHERE key = 'roster_v2_applied'")
    .get() as { value: string } | undefined;

  if (migratedRow?.value === '1') {
    return;
  }

  const voteCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM votes')
    .get() as { cnt: number };

  const hasOldSeed = db
    .prepare("SELECT id FROM participants WHERE handle = '@mvolkov' LIMIT 1")
    .get();

  db.exec('BEGIN');
  try {
    if (hasOldSeed && (voteCountRow?.cnt ?? 0) === 0) {
      db.exec('DELETE FROM nominees; DELETE FROM nominations; DELETE FROM participants;');
      seedDatabaseIfEmpty();
    } else {
      // Replace old sample participants if present, add any missing new participants
      db.exec(
        "DELETE FROM participants WHERE handle IN ('@mvolkov','@alinaslay','@kravts_gg','@kbelov','@lizmoro','@grom_mc','@vsamoylov','@sonya_or')",
      );
      const existingHandles = new Set(
        (
          db.prepare('SELECT handle FROM participants').all() as Array<{ handle: string }>
        ).map((r) => r.handle),
      );
      const insertPart = db.prepare(
        'INSERT INTO participants (name, handle, tagline) VALUES (?, ?, ?)',
      );
      for (const p of INITIAL_PARTICIPANTS_SEED) {
        if (!existingHandles.has(p.handle)) {
          insertPart.run(p.name, p.handle, p.tagline);
        }
      }

      // Ensure Хрон Года exists
      const chronExists = db
        .prepare("SELECT id FROM nominations WHERE LOWER(title) = LOWER('Хрон Года') LIMIT 1")
        .get();
      if (!chronExists) {
        const chronSeed = INITIAL_NOMINATIONS_SEED.find((n) => n.title === 'Хрон Года');
        if (chronSeed) {
          const maxSort = db
            .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM nominations')
            .get() as { m: number };
          const nomRes = db
            .prepare(
              'INSERT INTO nominations (slug, title, description, category, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
            )
            .run(
              `hron-goda-${Date.now().toString(36)}`,
              chronSeed.title,
              chronSeed.description,
              chronSeed.category,
              chronSeed.imageUrl,
              (maxSort?.m ?? 0) + 1,
            );
          const nomId = Number(nomRes.lastInsertRowid);
          const insertNominee = db.prepare(
            'INSERT INTO nominees (nomination_id, participant_id, custom_label, pitch, sort_order) VALUES (?, ?, ?, ?, ?)',
          );
          chronSeed.nominees.forEach((n, idx) => {
            const pRow = n.participantHandle
              ? (db
                  .prepare('SELECT id FROM participants WHERE handle = ? LIMIT 1')
                  .get(n.participantHandle) as { id: number } | undefined)
              : undefined;
            insertNominee.run(nomId, pRow?.id ?? null, n.label, n.pitch, idx + 1);
          });
        }
      }
    }

    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('roster_v2_applied', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
    ).run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function ensureEventOfTheYearNomination(): void {
  const applied = db
    .prepare("SELECT value FROM settings WHERE key = 'nominations_v3_event_applied'")
    .get() as { value: string } | undefined;

  if (applied?.value === '1') {
    return;
  }

  db.exec('BEGIN');
  try {
    const exists = db
      .prepare("SELECT id FROM nominations WHERE LOWER(title) = LOWER('Мероприятие Года') LIMIT 1")
      .get();

    if (!exists) {
      const eventSeed = INITIAL_NOMINATIONS_SEED.find(
        (n) => n.title === 'Мероприятие Года',
      );
      if (eventSeed) {
        const maxSort = db
          .prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM nominations')
          .get() as { m: number };
        const nomRes = db
          .prepare(
            'INSERT INTO nominations (slug, title, description, category, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .run(
            `meropriyatie-goda-${Date.now().toString(36)}`,
            eventSeed.title,
            eventSeed.description,
            eventSeed.category,
            eventSeed.imageUrl,
            (maxSort?.m ?? 0) + 1,
          );
        const nomId = Number(nomRes.lastInsertRowid);
        const insertNominee = db.prepare(
          'INSERT INTO nominees (nomination_id, participant_id, custom_label, pitch, sort_order) VALUES (?, ?, ?, ?, ?)',
        );
        eventSeed.nominees.forEach((n, idx) => {
          const pRow = n.participantHandle
            ? (db
                .prepare('SELECT id FROM participants WHERE handle = ? LIMIT 1')
                .get(n.participantHandle) as { id: number } | undefined)
            : undefined;
          insertNominee.run(nomId, pRow?.id ?? null, n.label, n.pitch, idx + 1);
        });
      }
    }

    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('nominations_v3_event_applied', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
    ).run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

seedDatabaseIfEmpty();
migrateRosterAndChronNomination();
ensureEventOfTheYearNomination();

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export function getTelegramAdminIds(): Set<string> {
  const envIds = (process.env.TELEGRAM_ADMIN_IDS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const dbIds = getSetting('telegram_admin_ids', '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set([...envIds, ...dbIds]);
}

export function addTelegramAdminId(userId: string): void {
  const clean = userId.trim();
  if (!clean) return;
  const current = new Set(
    getSetting('telegram_admin_ids', '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  current.add(clean);
  setSetting('telegram_admin_ids', Array.from(current).join(','));
}

export function getVotingMeta(): {
  seasonTitle: string;
  status: VotingStatus;
  votingStartsAt: string;
  effectivePhase: VotingStatus;
} {
  const seasonTitle = getSetting('season_title', 'Премия Slay OPG 2026');
  const rawStatus = getSetting('voting_status', 'scheduled');
  const status: VotingStatus =
    rawStatus === 'active' || rawStatus === 'finished' ? rawStatus : 'scheduled';
  const votingStartsAt = getSetting('voting_starts_at', DEFAULT_VOTING_START_ISO);
  const effectivePhase = resolveEffectivePhase(status, votingStartsAt, Date.now());
  return { seasonTitle, status, votingStartsAt, effectivePhase };
}

export function setVotingStatus(status: VotingStatus): void {
  setSetting('voting_status', status);
}

export function setVotingStartsAt(isoString: string): void {
  setSetting('voting_starts_at', isoString);
}

export function listParticipants(): Participant[] {
  const rows = db
    .prepare(
      'SELECT id, name, handle, tagline, avatar_url FROM participants ORDER BY id ASC',
    )
    .all() as Array<{
    id: number;
    name: string;
    handle: string;
    tagline: string;
    avatar_url: string | null;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    handle: r.handle,
    tagline: r.tagline,
    avatarUrl: r.avatar_url,
  }));
}

export function listNominations(): Nomination[] {
  const nomRows = db
    .prepare(
      'SELECT id, slug, title, description, category, image_url, sort_order FROM nominations ORDER BY sort_order ASC, id ASC',
    )
    .all() as Array<{
    id: number;
    slug: string;
    title: string;
    description: string;
    category: string;
    image_url: string | null;
    sort_order: number;
  }>;

  const nomineeRows = db
    .prepare(
      `SELECT
         n.id,
         n.nomination_id,
         n.participant_id,
         COALESCE(p.name, n.custom_label) AS resolved_label,
         n.custom_label,
         n.pitch,
         n.sort_order,
         COALESCE(SUM(CASE WHEN v.id IS NOT NULL THEN 1 ELSE 0 END), 0) AS total_votes,
         COALESCE(SUM(CASE WHEN v.source = 'web' THEN 1 ELSE 0 END), 0) AS web_votes,
         COALESCE(SUM(CASE WHEN v.source = 'telegram' THEN 1 ELSE 0 END), 0) AS telegram_votes
       FROM nominees n
       LEFT JOIN participants p ON p.id = n.participant_id
       LEFT JOIN votes v ON v.nominee_id = n.id
       GROUP BY n.id
       ORDER BY n.sort_order ASC, n.id ASC`,
    )
    .all() as Array<{
    id: number;
    nomination_id: number;
    participant_id: number | null;
    resolved_label: string;
    custom_label: string;
    pitch: string;
    sort_order: number;
    total_votes: number;
    web_votes: number;
    telegram_votes: number;
  }>;

  const nomineesByNomination = new Map<number, Nominee[]>();
  for (const row of nomineeRows) {
    const list = nomineesByNomination.get(row.nomination_id) ?? [];
    list.push({
      id: row.id,
      nominationId: row.nomination_id,
      participantId: row.participant_id,
      label: row.participant_id ? row.resolved_label : row.custom_label,
      pitch: row.pitch,
      votes: Number(row.total_votes) || 0,
      webVotes: Number(row.web_votes) || 0,
      telegramVotes: Number(row.telegram_votes) || 0,
      sortOrder: row.sort_order,
    });
    nomineesByNomination.set(row.nomination_id, list);
  }

  return nomRows.map((row) => {
    const nominees = nomineesByNomination.get(row.id) ?? [];
    const totalVotes = nominees.reduce((sum, n) => sum + n.votes, 0);
    const category = NOMINATION_CATEGORIES.includes(row.category as NominationCategory)
      ? (row.category as NominationCategory)
      : 'Специальные';
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      category,
      imageUrl: row.image_url,
      sortOrder: row.sort_order,
      nominees,
      totalVotes,
    };
  });
}

export function getVotesForVoter(voterKey: string): Record<number, number> {
  if (!voterKey) return {};
  const rows = db
    .prepare('SELECT nomination_id, nominee_id FROM votes WHERE voter_key = ?')
    .all(voterKey) as Array<{ nomination_id: number; nominee_id: number }>;
  const map: Record<number, number> = {};
  for (const r of rows) {
    map[r.nomination_id] = r.nominee_id;
  }
  return map;
}

export function buildAwardsState(
  voterKey: string,
  telegramStatus: { configured: boolean; running: boolean; username: string | null },
): AwardsStatePayload {
  const meta = getVotingMeta();
  const nominations = listNominations();
  const participants = listParticipants();
  const totalVotes = nominations.reduce((sum, n) => sum + n.totalVotes, 0);
  const myVotes = getVotesForVoter(voterKey);

  return {
    seasonTitle: meta.seasonTitle,
    status: meta.status,
    effectivePhase: meta.effectivePhase,
    votingStartsAt: meta.votingStartsAt,
    totalVotes,
    totalParticipants: participants.length,
    nominations,
    participants,
    myVotes,
    telegram: {
      ...telegramStatus,
      adminCount: getTelegramAdminIds().size,
    },
    serverTime: new Date().toISOString(),
  };
}

export function createParticipant(input: {
  name: string;
  handle?: string;
  tagline?: string;
  avatarUrl?: string | null;
}): Participant {
  const name = input.name.trim().slice(0, 80);
  const handle = (input.handle ?? '').trim().slice(0, 40);
  const tagline = (input.tagline ?? '').trim().slice(0, 140);
  const avatarUrl = sanitizeImageUrl(input.avatarUrl);
  const res = db
    .prepare(
      'INSERT INTO participants (name, handle, tagline, avatar_url) VALUES (?, ?, ?, ?)',
    )
    .run(name, handle, tagline, avatarUrl);
  return {
    id: Number(res.lastInsertRowid),
    name,
    handle,
    tagline,
    avatarUrl,
  };
}

export function updateParticipant(
  id: number,
  input: { name?: string; handle?: string; tagline?: string; avatarUrl?: string | null },
): boolean {
  const existing = db
    .prepare('SELECT id, name, handle, tagline, avatar_url FROM participants WHERE id = ?')
    .get(id) as
    | { id: number; name: string; handle: string; tagline: string; avatar_url: string | null }
    | undefined;
  if (!existing) return false;

  const name = input.name !== undefined ? input.name.trim().slice(0, 80) : existing.name;
  const handle = input.handle !== undefined ? input.handle.trim().slice(0, 40) : existing.handle;
  const tagline = input.tagline !== undefined ? input.tagline.trim().slice(0, 140) : existing.tagline;
  const avatarUrl =
    input.avatarUrl !== undefined ? sanitizeImageUrl(input.avatarUrl) : existing.avatar_url;

  db.prepare(
    'UPDATE participants SET name = ?, handle = ?, tagline = ?, avatar_url = ? WHERE id = ?',
  ).run(name, handle, tagline, avatarUrl, id);
  return true;
}

export function deleteParticipant(id: number): boolean {
  const res = db.prepare('DELETE FROM participants WHERE id = ?').run(id);
  return res.changes > 0;
}

export function createNomination(input: {
  title: string;
  description?: string;
  category?: NominationCategory;
  imageUrl?: string | null;
}): Nomination {
  const title = input.title.trim().slice(0, 100);
  const description = (input.description ?? '').trim().slice(0, 320);
  const category = NOMINATION_CATEGORIES.includes(input.category as NominationCategory)
    ? (input.category as NominationCategory)
    : 'Специальные';
  const imageUrl = sanitizeImageUrl(input.imageUrl);

  const maxSortRow = db
    .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM nominations')
    .get() as { max_sort: number };
  const sortOrder = (maxSortRow?.max_sort ?? 0) + 1;
  const slug = `${slugifyTitle(title)}-${Date.now().toString(36)}`;

  const res = db
    .prepare(
      'INSERT INTO nominations (slug, title, description, category, image_url, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(slug, title, description, category, imageUrl, sortOrder);

  const id = Number(res.lastInsertRowid);
  return {
    id,
    slug,
    title,
    description,
    category,
    imageUrl,
    sortOrder,
    nominees: [],
    totalVotes: 0,
  };
}

export function updateNomination(
  id: number,
  input: {
    title?: string;
    description?: string;
    category?: NominationCategory;
    imageUrl?: string | null;
  },
): boolean {
  const existing = db
    .prepare('SELECT id, title, description, category, image_url FROM nominations WHERE id = ?')
    .get(id) as
    | {
        id: number;
        title: string;
        description: string;
        category: string;
        image_url: string | null;
      }
    | undefined;
  if (!existing) return false;

  const title = input.title !== undefined ? input.title.trim().slice(0, 100) : existing.title;
  const description =
    input.description !== undefined
      ? input.description.trim().slice(0, 320)
      : existing.description;
  const category =
    input.category !== undefined && NOMINATION_CATEGORIES.includes(input.category)
      ? input.category
      : existing.category;
  const imageUrl =
    input.imageUrl !== undefined ? sanitizeImageUrl(input.imageUrl) : existing.image_url;

  db.prepare(
    'UPDATE nominations SET title = ?, description = ?, category = ?, image_url = ? WHERE id = ?',
  ).run(title, description, category, imageUrl, id);
  return true;
}

export function deleteNomination(id: number): boolean {
  const res = db.prepare('DELETE FROM nominations WHERE id = ?').run(id);
  return res.changes > 0;
}

export function addNominee(input: {
  nominationId: number;
  participantId?: number | null;
  label: string;
  pitch?: string;
}): Nominee | null {
  const nomExists = db
    .prepare('SELECT id FROM nominations WHERE id = ?')
    .get(input.nominationId);
  if (!nomExists) return null;

  let participantId: number | null = null;
  let resolvedLabel = input.label.trim().slice(0, 100);

  if (input.participantId) {
    const p = db
      .prepare('SELECT id, name FROM participants WHERE id = ?')
      .get(input.participantId) as { id: number; name: string } | undefined;
    if (p) {
      participantId = p.id;
      if (!resolvedLabel) resolvedLabel = p.name;
    }
  }

  if (!resolvedLabel) return null;

  const pitch = (input.pitch ?? '').trim().slice(0, 180);
  const maxSortRow = db
    .prepare(
      'SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM nominees WHERE nomination_id = ?',
    )
    .get(input.nominationId) as { max_sort: number };
  const sortOrder = (maxSortRow?.max_sort ?? 0) + 1;

  const res = db
    .prepare(
      'INSERT INTO nominees (nomination_id, participant_id, custom_label, pitch, sort_order) VALUES (?, ?, ?, ?, ?)',
    )
    .run(input.nominationId, participantId, resolvedLabel, pitch, sortOrder);

  return {
    id: Number(res.lastInsertRowid),
    nominationId: input.nominationId,
    participantId,
    label: resolvedLabel,
    pitch,
    votes: 0,
    webVotes: 0,
    telegramVotes: 0,
    sortOrder,
  };
}

export function deleteNominee(id: number): boolean {
  const res = db.prepare('DELETE FROM nominees WHERE id = ?').run(id);
  return res.changes > 0;
}

export function castVote(input: {
  nominationId: number;
  nomineeId: number;
  voterKey: string;
  voterName: string;
  source: 'web' | 'telegram';
}): { ok: true } | { ok: false; error: string } {
  const meta = getVotingMeta();
  if (meta.effectivePhase === 'scheduled') {
    return {
      ok: false,
      error: 'Голосование откроется 25 декабря (или раньше по решению администратора).',
    };
  }
  if (meta.effectivePhase === 'finished') {
    return { ok: false, error: 'Голосование завершено администратором.' };
  }

  const nomineeRow = db
    .prepare('SELECT id, nomination_id FROM nominees WHERE id = ? AND nomination_id = ?')
    .get(input.nomineeId, input.nominationId) as
    | { id: number; nomination_id: number }
    | undefined;
  if (!nomineeRow) {
    return { ok: false, error: 'Претендент в этой номинации не найден.' };
  }

  const cleanVoterKey = input.voterKey.trim().slice(0, 120);
  const cleanVoterName = input.voterName.trim().slice(0, 80);
  if (!cleanVoterKey) {
    return { ok: false, error: 'Не указан идентификатор участника.' };
  }

  db.prepare(
    `INSERT INTO votes (nomination_id, nominee_id, voter_key, voter_name, source)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(nomination_id, voter_key)
     DO UPDATE SET nominee_id = excluded.nominee_id,
                   voter_name = excluded.voter_name,
                   source = excluded.source,
                   created_at = CURRENT_TIMESTAMP`,
  ).run(input.nominationId, input.nomineeId, cleanVoterKey, cleanVoterName, input.source);

  return { ok: true };
}

export function resetAllVotes(): void {
  db.exec('DELETE FROM votes;');
}
