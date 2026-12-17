import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  NOMINATION_CATEGORIES,
  NominationCategory,
  computeNominationResults,
} from '../src/lib/awardsLogic';
import { consumeTelegramAdminLinkCode } from './auth';
import {
  UPLOADS_DIR,
  addNominee,
  addTelegramAdminId,
  castVote,
  createNomination,
  createParticipant,
  deleteNomination,
  deleteNominee,
  deleteParticipant,
  getTelegramAdminIds,
  getVotingMeta,
  listNominations,
  listParticipants,
  setVotingStatus,
  updateNomination,
} from './db';

interface TelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramPhotoSize {
  file_id: string;
  file_size?: number;
  width: number;
  height: number;
}

interface TelegramMessage {
  message_id: number;
  chat: { id: number };
  from?: TelegramUser;
  text?: string;
  photo?: TelegramPhotoSize[];
  caption?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

type AdminDraftStep =
  | { type: 'add_nom_title' }
  | { type: 'add_nom_desc'; title: string }
  | { type: 'add_nom_photo'; title: string; description: string }
  | { type: 'edit_nom_title'; nominationId: number }
  | { type: 'edit_nom_desc'; nominationId: number }
  | { type: 'edit_nom_photo'; nominationId: number }
  | { type: 'add_participant_name' }
  | { type: 'add_participant_handle'; name: string }
  | { type: 'add_custom_nominee_label'; nominationId: number }
  | { type: 'add_custom_nominee_pitch'; nominationId: number; label: string };

interface InlineButton {
  text: string;
  callback_data: string;
}

export class SlayTelegramBot {
  private token: string;
  private running = false;
  private username: string | null = null;
  private offset = 0;
  private abortController: AbortController | null = null;
  private adminDrafts = new Map<number, AdminDraftStep>();
  private onStateChanged: () => void;

  constructor(token: string, onStateChanged: () => void) {
    this.token = token.trim();
    this.onStateChanged = onStateChanged;
  }

  getStatus(): { configured: boolean; running: boolean; username: string | null } {
    return {
      configured: this.token.length > 0,
      running: this.running,
      username: this.username,
    };
  }

  async start(): Promise<void> {
    if (!this.token) return;
    try {
      const me = await this.apiCall<{ username?: string }>('getMe', {});
      this.username = me?.username ?? null;
      this.running = true;
      void this.pollLoop();
    } catch {
      this.running = false;
    }
  }

  stop(): void {
    this.running = false;
    this.abortController?.abort();
  }

  private async apiCall<T>(method: string, body: Record<string, unknown>): Promise<T | null> {
    const res = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: this.abortController?.signal,
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!data.ok) {
      throw new Error(data.description || `Telegram API error on ${method}`);
    }
    return data.result ?? null;
  }

  private async pollLoop(): Promise<void> {
    while (this.running) {
      try {
        this.abortController = new AbortController();
        const updates = await this.apiCall<TelegramUpdate[]>('getUpdates', {
          offset: this.offset,
          timeout: 25,
          allowed_updates: ['message', 'callback_query'],
        });
        if (Array.isArray(updates)) {
          for (const upd of updates) {
            this.offset = Math.max(this.offset, upd.update_id + 1);
            await this.handleUpdate(upd);
          }
        }
      } catch {
        if (!this.running) break;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }

  private isAdmin(userId?: number): boolean {
    if (!userId) return false;
    return getTelegramAdminIds().has(String(userId));
  }

  private formatVoterName(user: TelegramUser): string {
    if (user.username) return `@${user.username}`;
    return [user.first_name, user.last_name].filter(Boolean).join(' ') || `ID ${user.id}`;
  }

  private async sendMessage(
    chatId: number,
    text: string,
    keyboard?: InlineButton[][],
  ): Promise<void> {
    await this.apiCall('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
    });
  }

  private async sendPhotoOrMessage(
    chatId: number,
    imageUrl: string | null,
    caption: string,
    keyboard: InlineButton[][],
  ): Promise<void> {
    if (imageUrl) {
      try {
        let localFilePath: string | null = null;
        if (imageUrl.startsWith('/uploads/')) {
          const filename = path.basename(imageUrl);
          const candidate = path.resolve(UPLOADS_DIR, filename);
          if (candidate.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(candidate)) {
            localFilePath = candidate;
          }
        } else if (imageUrl.startsWith('/src/assets/images/')) {
          const assetsDir = path.resolve(process.cwd(), 'src', 'assets', 'images');
          const candidate = path.resolve(assetsDir, path.basename(imageUrl));
          if (candidate.startsWith(assetsDir + path.sep) && fs.existsSync(candidate)) {
            localFilePath = candidate;
          }
        }

        if (localFilePath) {
          const form = new FormData();
          const buf = fs.readFileSync(localFilePath);
          const blob = new Blob([buf], { type: 'image/jpeg' });
          form.append('chat_id', String(chatId));
          form.append('photo', blob, path.basename(localFilePath));
          form.append('caption', caption);
          form.append('parse_mode', 'HTML');
          form.append('reply_markup', JSON.stringify({ inline_keyboard: keyboard }));

          const res = await fetch(`https://api.telegram.org/bot${this.token}/sendPhoto`, {
            method: 'POST',
            body: form,
          });
          const data = (await res.json()) as { ok: boolean };
          if (data.ok) return;
        } else if (imageUrl.startsWith('https://')) {
          await this.apiCall('sendPhoto', {
            chat_id: chatId,
            photo: imageUrl,
            caption,
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: keyboard },
          });
          return;
        }
      } catch {
        // Fall through to text message
      }
    }
    await this.sendMessage(chatId, caption, keyboard);
  }

  private async downloadTelegramPhoto(fileId: string): Promise<string | null> {
    try {
      const fileInfo = await this.apiCall<{ file_path?: string }>('getFile', {
        file_id: fileId,
      });
      if (!fileInfo?.file_path) return null;
      const downloadUrl = `https://api.telegram.org/file/bot${this.token}/${fileInfo.file_path}`;
      const resp = await fetch(downloadUrl);
      if (!resp.ok) return null;
      const arr = await resp.arrayBuffer();
      if (arr.byteLength > 5 * 1024 * 1024) return null;

      const ext = path.extname(fileInfo.file_path).toLowerCase();
      const safeExt = ext === '.png' || ext === '.webp' ? ext : '.jpg';
      const filename = `tg-${crypto.randomUUID()}${safeExt}`;
      const destPath = path.resolve(UPLOADS_DIR, filename);
      if (!destPath.startsWith(UPLOADS_DIR + path.sep)) return null;
      fs.writeFileSync(destPath, Buffer.from(arr));
      return `/uploads/${filename}`;
    } catch {
      return null;
    }
  }

  private async handleUpdate(upd: TelegramUpdate): Promise<void> {
    if (upd.callback_query) {
      await this.handleCallback(upd.callback_query);
      return;
    }
    if (upd.message) {
      await this.handleMessage(upd.message);
    }
  }

  private async handleMessage(msg: TelegramMessage): Promise<void> {
    const chatId = msg.chat.id;
    const userId = msg.from?.id;
    const text = (msg.text || '').trim();

    if (text.startsWith('/linkadmin')) {
      const parts = text.split(/\s+/);
      const code = parts[1] || '';
      if (userId && consumeTelegramAdminLinkCode(code)) {
        addTelegramAdminId(String(userId));
        this.onStateChanged();
        await this.sendMessage(
          chatId,
          'Права администратора подтверждены. Откройте меню командой /admin.',
        );
        await this.sendAdminMenu(chatId);
      } else {
        await this.sendMessage(
          chatId,
          'Неверный или просроченный код привязки. Сгенерируйте новый код в админ-панели на сайте.',
        );
      }
      return;
    }

    if (text === '/cancel') {
      this.adminDrafts.delete(chatId);
      await this.sendMessage(chatId, 'Действие отменено.');
      return;
    }

    // Handle active admin draft step
    if (userId && this.isAdmin(userId) && this.adminDrafts.has(chatId)) {
      await this.handleAdminDraftInput(chatId, msg);
      return;
    }

    if (text === '/start' || text === '/menu') {
      await this.sendMainMenu(chatId, userId);
      return;
    }

    if (text === '/vote') {
      await this.sendNominationsPage(chatId, 0);
      return;
    }

    if (text === '/results') {
      await this.sendResultsSummary(chatId);
      return;
    }

    if (text === '/admin') {
      if (!this.isAdmin(userId)) {
        await this.sendMessage(
          chatId,
          'У вас нет доступа администратора. Попросите код привязки на сайте и отправьте /linkadmin КОД.',
        );
        return;
      }
      await this.sendAdminMenu(chatId);
      return;
    }

    await this.sendMainMenu(chatId, userId);
  }

  private async sendMainMenu(chatId: number, userId?: number): Promise<void> {
    const meta = getVotingMeta();
    const phaseLabel =
      meta.effectivePhase === 'scheduled'
        ? 'Ожидание старта (25 декабря)'
        : meta.effectivePhase === 'active'
          ? 'Голосование открыто'
          : 'Голосование завершено — итоги подведены';

    const kb: InlineButton[][] = [
      [{ text: 'Голосовать / Номинации', callback_data: 'vote_page:0' }],
      [{ text: 'Итоги в реальном времени', callback_data: 'results' }],
    ];
    if (this.isAdmin(userId)) {
      kb.push([{ text: 'Админ-панель', callback_data: 'adm:menu' }]);
    }

    await this.sendMessage(
      chatId,
      `<b>${escapeHtml(meta.seasonTitle)}</b>\nСтатус: <b>${phaseLabel}</b>\n\nВыберите раздел ниже:`,
      kb,
    );
  }

  private async sendNominationsPage(chatId: number, page: number): Promise<void> {
    const nominations = listNominations();
    const pageSize = 6;
    const totalPages = Math.max(1, Math.ceil(nominations.length / pageSize));
    const safePage = Math.max(0, Math.min(page, totalPages - 1));
    const slice = nominations.slice(safePage * pageSize, (safePage + 1) * pageSize);

    const kb: InlineButton[][] = slice.map((nom) => [
      {
        text: `${nom.title} (${nom.totalVotes})`,
        callback_data: `nom:${nom.id}`,
      },
    ]);

    const navRow: InlineButton[] = [];
    if (safePage > 0) {
      navRow.push({ text: 'Назад', callback_data: `vote_page:${safePage - 1}` });
    }
    if (safePage < totalPages - 1) {
      navRow.push({ text: 'Далее', callback_data: `vote_page:${safePage + 1}` });
    }
    if (navRow.length > 0) kb.push(navRow);
    kb.push([{ text: 'Итоги', callback_data: 'results' }]);

    await this.sendMessage(
      chatId,
      `<b>Номинации Slay OPG</b> (стр. ${safePage + 1}/${totalPages})\nНажмите на номинацию, чтобы посмотреть претендентов и отдать голос:`,
      kb,
    );
  }

  private async sendNominationDetail(chatId: number, nominationId: number): Promise<void> {
    const nom = listNominations().find((n) => n.id === nominationId);
    if (!nom) {
      await this.sendMessage(chatId, 'Номинация не найдена.');
      return;
    }
    const meta = getVotingMeta();
    const results = computeNominationResults(nom);

    const lines = [
      `<b>${escapeHtml(nom.title)}</b>`,
      escapeHtml(nom.description),
      '',
      `Категория: ${escapeHtml(nom.category)} · Всего голосов: <b>${nom.totalVotes}</b>`,
    ];

    if (results.rankedNominees.length === 0) {
      lines.push('', 'Претенденты пока не добавлены администратором.');
    } else {
      lines.push('');
      results.rankedNominees.forEach((n, idx) => {
        lines.push(`${idx + 1}. <b>${escapeHtml(n.label)}</b> — ${n.votes} (${n.percentage}%)`);
      });
    }

    const kb: InlineButton[][] = nom.nominees.map((n) => [
      {
        text:
          meta.effectivePhase === 'active'
            ? `Голосовать: ${n.label}`
            : `${n.label} (${n.votes})`,
        callback_data: `cast:${nom.id}:${n.id}`,
      },
    ]);
    kb.push([{ text: 'К списку номинаций', callback_data: 'vote_page:0' }]);

    await this.sendPhotoOrMessage(chatId, nom.imageUrl, lines.join('\n'), kb);
  }

  private async sendResultsSummary(chatId: number): Promise<void> {
    const meta = getVotingMeta();
    const nominations = listNominations();
    const header =
      meta.effectivePhase === 'finished'
        ? `<b>ИТОГИ ${escapeHtml(meta.seasonTitle)}</b>`
        : `<b>Промежуточные итоги (${escapeHtml(meta.seasonTitle)})</b>`;

    const blocks = nominations.slice(0, 24).map((nom) => {
      const res = computeNominationResults(nom);
      if (res.totalVotes === 0) {
        return `• <b>${escapeHtml(nom.title)}</b>: пока нет голосов`;
      }
      const winners = res.winners.map((w) => escapeHtml(w.label)).join(' / ');
      const topVotes = res.winners[0]?.votes ?? 0;
      return `• <b>${escapeHtml(nom.title)}</b>: ${winners} (${topVotes} из ${res.totalVotes})`;
    });

    await this.sendMessage(chatId, `${header}\n\n${blocks.join('\n')}`, [
      [{ text: 'К номинациям', callback_data: 'vote_page:0' }],
    ]);
  }

  private async sendAdminMenu(chatId: number): Promise<void> {
    const meta = getVotingMeta();
    const statusText =
      meta.effectivePhase === 'scheduled'
        ? 'Ожидание (старт 25 декабря)'
        : meta.effectivePhase === 'active'
          ? 'Голосование ИДЕТ'
          : 'Голосование ЗАВЕРШЕНО';

    const kb: InlineButton[][] = [
      [{ text: 'Добавить номинацию', callback_data: 'adm:add_nom' }],
      [{ text: 'Редактировать номинации / фото', callback_data: 'adm:edit_noms:0' }],
      [{ text: 'Участники (список друзей)', callback_data: 'adm:participants:0' }],
      [{ text: 'Претенденты в номинациях', callback_data: 'adm:nominees_pick:0' }],
      [
        { text: 'Открыть сейчас', callback_data: 'adm:phase:active' },
        { text: 'Завершить премию', callback_data: 'adm:phase:finished' },
      ],
      [{ text: 'Режим: старт 25 декабря', callback_data: 'adm:phase:scheduled' }],
      [{ text: 'Главное меню', callback_data: 'main_menu' }],
    ];

    await this.sendMessage(
      chatId,
      `<b>Админ-панель Slay OPG</b>\nТекущий статус: <b>${statusText}</b>\n\nЛюбое изменение сразу отображается на сайте в реальном времени.`,
      kb,
    );
  }

  private async handleCallback(cb: TelegramCallbackQuery): Promise<void> {
    const data = cb.data || '';
    const chatId = cb.message?.chat.id ?? cb.from.id;
    const userId = cb.from.id;

    try {
      await this.apiCall('answerCallbackQuery', { callback_query_id: cb.id });
    } catch {
      // Ignore callback answer timeout
    }

    if (data === 'main_menu') {
      await this.sendMainMenu(chatId, userId);
      return;
    }

    if (data.startsWith('vote_page:')) {
      const page = Number(data.split(':')[1] || 0);
      await this.sendNominationsPage(chatId, page);
      return;
    }

    if (data.startsWith('nom:')) {
      const nomId = Number(data.split(':')[1]);
      await this.sendNominationDetail(chatId, nomId);
      return;
    }

    if (data === 'results') {
      await this.sendResultsSummary(chatId);
      return;
    }

    if (data.startsWith('cast:')) {
      const [, nomIdStr, nomineeIdStr] = data.split(':');
      const result = castVote({
        nominationId: Number(nomIdStr),
        nomineeId: Number(nomineeIdStr),
        voterKey: `tg:${userId}`,
        voterName: this.formatVoterName(cb.from),
        source: 'telegram',
      });
      if (!result.ok) {
        await this.sendMessage(chatId, result.error);
        return;
      }
      this.onStateChanged();
      await this.sendMessage(
        chatId,
        'Ваш голос засчитан и уже обновлен на сайте в реальном времени.',
        [[{ text: 'Назад к номинациям', callback_data: 'vote_page:0' }]],
      );
      return;
    }

    // Admin actions below
    if (!data.startsWith('adm:')) return;
    if (!this.isAdmin(userId)) {
      await this.sendMessage(chatId, 'Доступ запрещен.');
      return;
    }

    if (data === 'adm:menu') {
      this.adminDrafts.delete(chatId);
      await this.sendAdminMenu(chatId);
      return;
    }

    if (data.startsWith('adm:phase:')) {
      const phase = data.split(':')[2] as 'scheduled' | 'active' | 'finished';
      setVotingStatus(phase);
      this.onStateChanged();
      await this.sendAdminMenu(chatId);
      return;
    }

    if (data === 'adm:add_nom') {
      this.adminDrafts.set(chatId, { type: 'add_nom_title' });
      await this.sendMessage(
        chatId,
        'Введите название новой номинации (или /cancel для отмены):',
      );
      return;
    }

    if (data.startsWith('adm:edit_noms:')) {
      const page = Number(data.split(':')[2] || 0);
      const noms = listNominations();
      const slice = noms.slice(page * 6, (page + 1) * 6);
      const kb: InlineButton[][] = slice.map((n) => [
        { text: n.title, callback_data: `adm:edit_nom:${n.id}` },
      ]);
      const nav: InlineButton[] = [];
      if (page > 0) nav.push({ text: 'Назад', callback_data: `adm:edit_noms:${page - 1}` });
      if ((page + 1) * 6 < noms.length) {
        nav.push({ text: 'Далее', callback_data: `adm:edit_noms:${page + 1}` });
      }
      if (nav.length) kb.push(nav);
      kb.push([{ text: 'В админ-меню', callback_data: 'adm:menu' }]);
      await this.sendMessage(chatId, 'Выберите номинацию для редактирования:', kb);
      return;
    }

    if (data.startsWith('adm:edit_nom:')) {
      const nomId = Number(data.split(':')[2]);
      const nom = listNominations().find((n) => n.id === nomId);
      if (!nom) return;
      await this.sendMessage(
        chatId,
        `<b>${escapeHtml(nom.title)}</b>\n${escapeHtml(nom.description)}`,
        [
          [{ text: 'Изменить название', callback_data: `adm:ren_nom:${nomId}` }],
          [{ text: 'Изменить описание', callback_data: `adm:desc_nom:${nomId}` }],
          [{ text: 'Прикрепить / заменить фото', callback_data: `adm:photo_nom:${nomId}` }],
          [{ text: 'Удалить номинацию', callback_data: `adm:del_nom:${nomId}` }],
          [{ text: 'Назад', callback_data: 'adm:edit_noms:0' }],
        ],
      );
      return;
    }

    if (data.startsWith('adm:ren_nom:')) {
      const nominationId = Number(data.split(':')[2]);
      this.adminDrafts.set(chatId, { type: 'edit_nom_title', nominationId });
      await this.sendMessage(chatId, 'Отправьте новое название номинации:');
      return;
    }

    if (data.startsWith('adm:desc_nom:')) {
      const nominationId = Number(data.split(':')[2]);
      this.adminDrafts.set(chatId, { type: 'edit_nom_desc', nominationId });
      await this.sendMessage(chatId, 'Отправьте новое описание номинации:');
      return;
    }

    if (data.startsWith('adm:photo_nom:')) {
      const nominationId = Number(data.split(':')[2]);
      this.adminDrafts.set(chatId, { type: 'edit_nom_photo', nominationId });
      await this.sendMessage(
        chatId,
        'Отправьте фотографию прямо в чат (как фото) или ссылку https:// на картинку:',
      );
      return;
    }

    if (data.startsWith('adm:del_nom:')) {
      const nomId = Number(data.split(':')[2]);
      deleteNomination(nomId);
      this.onStateChanged();
      await this.sendMessage(chatId, 'Номинация удалена.');
      await this.sendAdminMenu(chatId);
      return;
    }

    if (data.startsWith('adm:participants:')) {
      const page = Number(data.split(':')[2] || 0);
      const participants = listParticipants();
      const slice = participants.slice(page * 8, (page + 1) * 8);
      const kb: InlineButton[][] = [
        [{ text: 'Добавить участника (друга)', callback_data: 'adm:add_part' }],
        ...slice.map((p) => [
          {
            text: `Удалить: ${p.name} ${p.handle}`.trim(),
            callback_data: `adm:del_part:${p.id}`,
          },
        ]),
        [{ text: 'В админ-меню', callback_data: 'adm:menu' }],
      ];
      await this.sendMessage(
        chatId,
        `<b>Список участников OPG (${participants.length})</b>\nНажмите на участника, чтобы удалить, или добавьте нового:`,
        kb,
      );
      return;
    }

    if (data === 'adm:add_part') {
      this.adminDrafts.set(chatId, { type: 'add_participant_name' });
      await this.sendMessage(chatId, 'Введите имя участника (друга):');
      return;
    }

    if (data.startsWith('adm:del_part:')) {
      const id = Number(data.split(':')[2]);
      deleteParticipant(id);
      this.onStateChanged();
      await this.sendMessage(chatId, 'Участник удален.');
      await this.sendAdminMenu(chatId);
      return;
    }

    if (data.startsWith('adm:nominees_pick:')) {
      const page = Number(data.split(':')[2] || 0);
      const noms = listNominations();
      const slice = noms.slice(page * 6, (page + 1) * 6);
      const kb: InlineButton[][] = slice.map((n) => [
        {
          text: `${n.title} (${n.nominees.length} претенд.)`,
          callback_data: `adm:nom_noms:${n.id}`,
        },
      ]);
      const nav: InlineButton[] = [];
      if (page > 0) nav.push({ text: 'Назад', callback_data: `adm:nominees_pick:${page - 1}` });
      if ((page + 1) * 6 < noms.length) {
        nav.push({ text: 'Далее', callback_data: `adm:nominees_pick:${page + 1}` });
      }
      if (nav.length) kb.push(nav);
      kb.push([{ text: 'В админ-меню', callback_data: 'adm:menu' }]);
      await this.sendMessage(chatId, 'Выберите номинацию для управления претендентами:', kb);
      return;
    }

    if (data.startsWith('adm:nom_noms:')) {
      const nomId = Number(data.split(':')[2]);
      const nom = listNominations().find((n) => n.id === nomId);
      if (!nom) return;
      const kb: InlineButton[][] = [
        [{ text: 'Добавить из списка друзей', callback_data: `adm:add_from_part:${nomId}` }],
        [{ text: 'Добавить свой вариант (трек/мем/пара)', callback_data: `adm:add_custom:${nomId}` }],
        ...nom.nominees.map((item) => [
          {
            text: `Убрать: ${item.label}`,
            callback_data: `adm:del_nominee:${nomId}:${item.id}`,
          },
        ]),
        [{ text: 'Назад', callback_data: 'adm:nominees_pick:0' }],
      ];
      await this.sendMessage(
        chatId,
        `<b>Претенденты в «${escapeHtml(nom.title)}»</b>`,
        kb,
      );
      return;
    }

    if (data.startsWith('adm:add_from_part:')) {
      const nomId = Number(data.split(':')[2]);
      const participants = listParticipants();
      const kb: InlineButton[][] = participants.map((p) => [
        {
          text: p.name,
          callback_data: `adm:bind_part:${nomId}:${p.id}`,
        },
      ]);
      kb.push([{ text: 'Назад', callback_data: `adm:nom_noms:${nomId}` }]);
      await this.sendMessage(chatId, 'Выберите участника для добавления в номинацию:', kb);
      return;
    }

    if (data.startsWith('adm:bind_part:')) {
      const [, , nomIdStr, partIdStr] = data.split(':');
      const nomId = Number(nomIdStr);
      const partId = Number(partIdStr);
      const part = listParticipants().find((p) => p.id === partId);
      if (part) {
        addNominee({
          nominationId: nomId,
          participantId: part.id,
          label: part.name,
          pitch: part.tagline,
        });
        this.onStateChanged();
      }
      await this.sendMessage(chatId, 'Претендент добавлен.');
      await this.sendAdminMenu(chatId);
      return;
    }

    if (data.startsWith('adm:add_custom:')) {
      const nomId = Number(data.split(':')[2]);
      this.adminDrafts.set(chatId, { type: 'add_custom_nominee_label', nominationId: nomId });
      await this.sendMessage(chatId, 'Введите название претендента (имя, трек, мем или дуэт):');
      return;
    }

    if (data.startsWith('adm:del_nominee:')) {
      const [, , , nomineeIdStr] = data.split(':');
      deleteNominee(Number(nomineeIdStr));
      this.onStateChanged();
      await this.sendMessage(chatId, 'Претендент удален.');
      await this.sendAdminMenu(chatId);
    }
  }

  private async handleAdminDraftInput(chatId: number, msg: TelegramMessage): Promise<void> {
    const draft = this.adminDrafts.get(chatId);
    if (!draft) return;
    const text = (msg.text || '').trim();

    if (draft.type === 'add_nom_title') {
      if (!text) return;
      this.adminDrafts.set(chatId, { type: 'add_nom_desc', title: text });
      await this.sendMessage(chatId, 'Введите описание номинации (или отправьте - чтобы пропустить):');
      return;
    }

    if (draft.type === 'add_nom_desc') {
      const description = text === '-' ? '' : text;
      this.adminDrafts.set(chatId, {
        type: 'add_nom_photo',
        title: draft.title,
        description,
      });
      await this.sendMessage(
        chatId,
        'Отправьте фото для номинации (или /skip чтобы создать без фото):',
      );
      return;
    }

    if (draft.type === 'add_nom_photo') {
      let imageUrl: string | null = null;
      if (msg.photo && msg.photo.length > 0) {
        const largest = msg.photo[msg.photo.length - 1];
        imageUrl = await this.downloadTelegramPhoto(largest.file_id);
      } else if (text && text !== '/skip') {
        imageUrl = text;
      }
      const created = createNomination({
        title: draft.title,
        description: draft.description,
        category: NOMINATION_CATEGORIES[4] as NominationCategory,
        imageUrl,
      });
      this.adminDrafts.delete(chatId);
      this.onStateChanged();
      await this.sendMessage(chatId, `Номинация «${escapeHtml(created.title)}» создана!`);
      await this.sendAdminMenu(chatId);
      return;
    }

    if (draft.type === 'edit_nom_title') {
      if (!text) return;
      updateNomination(draft.nominationId, { title: text });
      this.adminDrafts.delete(chatId);
      this.onStateChanged();
      await this.sendMessage(chatId, 'Название номинации обновлено.');
      await this.sendAdminMenu(chatId);
      return;
    }

    if (draft.type === 'edit_nom_desc') {
      updateNomination(draft.nominationId, { description: text });
      this.adminDrafts.delete(chatId);
      this.onStateChanged();
      await this.sendMessage(chatId, 'Описание номинации обновлено.');
      await this.sendAdminMenu(chatId);
      return;
    }

    if (draft.type === 'edit_nom_photo') {
      let imageUrl: string | null = null;
      if (msg.photo && msg.photo.length > 0) {
        const largest = msg.photo[msg.photo.length - 1];
        imageUrl = await this.downloadTelegramPhoto(largest.file_id);
      } else if (text) {
        imageUrl = text;
      }
      if (!imageUrl) {
        await this.sendMessage(chatId, 'Не удалось получить изображение. Отправьте фото или https:// ссылку.');
        return;
      }
      updateNomination(draft.nominationId, { imageUrl });
      this.adminDrafts.delete(chatId);
      this.onStateChanged();
      await this.sendMessage(chatId, 'Изображение прикреплено к номинации.');
      await this.sendAdminMenu(chatId);
      return;
    }

    if (draft.type === 'add_participant_name') {
      if (!text) return;
      this.adminDrafts.set(chatId, { type: 'add_participant_handle', name: text });
      await this.sendMessage(chatId, 'Укажите ник в Telegram (например @username) или отправьте - :');
      return;
    }

    if (draft.type === 'add_participant_handle') {
      const handle = text === '-' ? '' : text;
      createParticipant({ name: draft.name, handle });
      this.adminDrafts.delete(chatId);
      this.onStateChanged();
      await this.sendMessage(chatId, `Участник «${escapeHtml(draft.name)}» добавлен.`);
      await this.sendAdminMenu(chatId);
      return;
    }

    if (draft.type === 'add_custom_nominee_label') {
      if (!text) return;
      this.adminDrafts.set(chatId, {
        type: 'add_custom_nominee_pitch',
        nominationId: draft.nominationId,
        label: text,
      });
      await this.sendMessage(chatId, 'Короткое описание / причина номинации (или - ):');
      return;
    }

    if (draft.type === 'add_custom_nominee_pitch') {
      const pitch = text === '-' ? '' : text;
      addNominee({
        nominationId: draft.nominationId,
        label: draft.label,
        pitch,
      });
      this.adminDrafts.delete(chatId);
      this.onStateChanged();
      await this.sendMessage(chatId, 'Претендент добавлен в номинацию.');
      await this.sendAdminMenu(chatId);
    }
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
