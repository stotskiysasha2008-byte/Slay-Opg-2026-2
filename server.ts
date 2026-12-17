import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { NominationCategory, VotingStatus } from './src/lib/awardsLogic';
import {
  claimFirstAdminPassword,
  createTelegramAdminLinkCode,
  getAuthStatus,
  issueAdminToken,
  requireAdminAuth,
  verifyAdminPassword,
} from './server/auth';
import {
  UPLOADS_DIR,
  addNominee,
  buildAwardsState,
  castVote,
  createNomination,
  createParticipant,
  deleteNomination,
  deleteNominee,
  deleteParticipant,
  getVotingMeta,
  resetAllVotes,
  setSetting,
  setVotingStartsAt,
  setVotingStatus,
  updateNomination,
  updateParticipant,
} from './server/db';
import { SlayTelegramBot } from './server/telegramBot';

dotenv.config();

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '8mb' }));
app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '/', 'http://localhost');
  if (url.pathname === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

let telegramBot: SlayTelegramBot | null = null;

function getTelegramStatus() {
  return telegramBot
    ? telegramBot.getStatus()
    : { configured: false, running: false, username: null };
}

function broadcastState(): void {
  const payload = JSON.stringify({
    type: 'state:sync',
    state: buildAwardsState('', getTelegramStatus()),
  });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

// Public state endpoint
app.get('/api/state', (req, res) => {
  const voterKey = typeof req.query.voterKey === 'string' ? req.query.voterKey : '';
  res.json(buildAwardsState(voterKey, getTelegramStatus()));
});

// Cast or update vote from website
app.post('/api/vote', (req, res) => {
  const { nominationId, nomineeId, voterKey, voterName } = req.body ?? {};
  if (
    typeof nominationId !== 'number' ||
    typeof nomineeId !== 'number' ||
    typeof voterKey !== 'string' ||
    voterKey.trim().length < 3
  ) {
    res.status(400).json({ error: 'Некорректные данные для голосования.' });
    return;
  }

  const result = castVote({
    nominationId,
    nomineeId,
    voterKey: `web:${voterKey.trim()}`,
    voterName: typeof voterName === 'string' ? voterName : 'Гость сайта',
    source: 'web',
  });

  if (!result.ok) {
    res.status(403).json({ error: result.error });
    return;
  }

  broadcastState();
  res.json(buildAwardsState(`web:${voterKey.trim()}`, getTelegramStatus()));
});

// Admin authentication endpoints
app.get('/api/auth/status', (_req, res) => {
  res.json(getAuthStatus());
});

app.post('/api/auth/claim', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.trim().length < 4) {
    res.status(400).json({ error: 'Пароль должен содержать минимум 4 символа.' });
    return;
  }
  const claimed = claimFirstAdminPassword(password);
  if (!claimed) {
    res.status(409).json({ error: 'Пароль администратора уже задан.' });
    return;
  }
  const token = issueAdminToken();
  res.json({ token });
});

app.post('/api/auth/login', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Неверный пароль администратора.' });
    return;
  }
  const token = issueAdminToken();
  res.json({ token });
});

// Admin-only routes
app.post('/api/admin/telegram-link-code', requireAdminAuth, (_req, res) => {
  res.json(createTelegramAdminLinkCode());
});

app.patch('/api/admin/settings', requireAdminAuth, (req, res) => {
  const { status, votingStartsAt, seasonTitle } = req.body ?? {};

  if (status === 'scheduled' || status === 'active' || status === 'finished') {
    setVotingStatus(status as VotingStatus);
  }
  if (typeof votingStartsAt === 'string' && !Number.isNaN(Date.parse(votingStartsAt))) {
    setVotingStartsAt(votingStartsAt);
  }
  if (typeof seasonTitle === 'string' && seasonTitle.trim().length > 0) {
    setSetting('season_title', seasonTitle.trim().slice(0, 80));
  }

  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

app.post('/api/admin/upload', requireAdminAuth, (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Допустимы только изображения PNG, JPG или WEBP.' });
    return;
  }

  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 5 * 1024 * 1024) {
    res.status(400).json({ error: 'Размер файла не должен превышать 5 МБ.' });
    return;
  }

  // Verify magic bytes
  const isPng =
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (
    (mime === 'image/png' && !isPng) ||
    (mime === 'image/jpeg' && !isJpeg) ||
    (mime === 'image/webp' && !isWebp)
  ) {
    res.status(400).json({ error: 'Содержимое файла не соответствует формату изображения.' });
    return;
  }

  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);

  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Недопустимый путь сохранения.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  res.json({ url: `/uploads/${filename}` });
});

app.post('/api/admin/nominations', requireAdminAuth, (req, res) => {
  const { title, description, category, imageUrl } = req.body ?? {};
  if (typeof title !== 'string' || title.trim().length < 2) {
    res.status(400).json({ error: 'Введите название номинации.' });
    return;
  }
  const nomination = createNomination({
    title,
    description: typeof description === 'string' ? description : '',
    category: category as NominationCategory,
    imageUrl: typeof imageUrl === 'string' ? imageUrl : null,
  });
  broadcastState();
  res.json({ nomination, state: buildAwardsState('', getTelegramStatus()) });
});

app.patch('/api/admin/nominations/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const { title, description, category, imageUrl } = req.body ?? {};
  const ok = updateNomination(id, {
    title: typeof title === 'string' ? title : undefined,
    description: typeof description === 'string' ? description : undefined,
    category: typeof category === 'string' ? (category as NominationCategory) : undefined,
    imageUrl: imageUrl === null || typeof imageUrl === 'string' ? imageUrl : undefined,
  });
  if (!ok) {
    res.status(404).json({ error: 'Номинация не найдена.' });
    return;
  }
  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

app.delete('/api/admin/nominations/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!deleteNomination(id)) {
    res.status(404).json({ error: 'Номинация не найдена.' });
    return;
  }
  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

app.post('/api/admin/participants', requireAdminAuth, (req, res) => {
  const { name, handle, tagline, avatarUrl } = req.body ?? {};
  if (typeof name !== 'string' || name.trim().length < 1) {
    res.status(400).json({ error: 'Введите имя участника.' });
    return;
  }
  const participant = createParticipant({
    name,
    handle: typeof handle === 'string' ? handle : '',
    tagline: typeof tagline === 'string' ? tagline : '',
    avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : null,
  });
  broadcastState();
  res.json({ participant, state: buildAwardsState('', getTelegramStatus()) });
});

app.patch('/api/admin/participants/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  const { name, handle, tagline, avatarUrl } = req.body ?? {};
  const ok = updateParticipant(id, {
    name: typeof name === 'string' ? name : undefined,
    handle: typeof handle === 'string' ? handle : undefined,
    tagline: typeof tagline === 'string' ? tagline : undefined,
    avatarUrl: avatarUrl === null || typeof avatarUrl === 'string' ? avatarUrl : undefined,
  });
  if (!ok) {
    res.status(404).json({ error: 'Участник не найден.' });
    return;
  }
  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

app.delete('/api/admin/participants/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!deleteParticipant(id)) {
    res.status(404).json({ error: 'Участник не найден.' });
    return;
  }
  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

app.post('/api/admin/nominees', requireAdminAuth, (req, res) => {
  const { nominationId, participantId, label, pitch } = req.body ?? {};
  if (typeof nominationId !== 'number') {
    res.status(400).json({ error: 'Не указана номинация.' });
    return;
  }
  const nominee = addNominee({
    nominationId,
    participantId: typeof participantId === 'number' ? participantId : null,
    label: typeof label === 'string' ? label : '',
    pitch: typeof pitch === 'string' ? pitch : '',
  });
  if (!nominee) {
    res.status(400).json({ error: 'Не удалось добавить претендента.' });
    return;
  }
  broadcastState();
  res.json({ nominee, state: buildAwardsState('', getTelegramStatus()) });
});

app.delete('/api/admin/nominees/:id', requireAdminAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!deleteNominee(id)) {
    res.status(404).json({ error: 'Претендент не найден.' });
    return;
  }
  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

app.post('/api/admin/reset-votes', requireAdminAuth, (_req, res) => {
  resetAllVotes();
  broadcastState();
  res.json(buildAwardsState('', getTelegramStatus()));
});

// Automatic transition watch for Dec 25 start
let lastKnownEffectivePhase = getVotingMeta().effectivePhase;
setInterval(() => {
  const current = getVotingMeta().effectivePhase;
  if (current !== lastKnownEffectivePhase) {
    lastKnownEffectivePhase = current;
    broadcastState();
  }
}, 5000);

async function startServer() {
  const token = process.env.TELEGRAM_BOT_TOKEN || '';
  if (token.trim()) {
    telegramBot = new SlayTelegramBot(token, broadcastState);
    void telegramBot.start();
  }

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Slay OPG server listening on http://localhost:${PORT}`);
  });
}

void startServer();
