import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true });
  }

  const message = req.body?.message || req.body?.edited_message;
  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  const from = message?.from;
  const chatId = message?.chat?.id;

  const match = text.match(/^\/start(?:@\w+)?\s+auth_([A-Za-z0-9_-]+)$/);
  if (!match || !from?.id || !chatId) {
    return res.status(200).json({ ok: true });
  }

  const code = match[1].toUpperCase();
  const nowIso = new Date().toISOString();

  const { data: row, error: selectErr } = await supabase
    .from('telegram_link_codes')
    .select('code, status, expires_at')
    .eq('code', code)
    .maybeSingle();

  if (selectErr || !row) {
    await sendTelegramMessage(chatId, 'Код входа не найден. Запроси новый на сайте.');
    return res.status(200).json({ ok: true });
  }

  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
    await sendTelegramMessage(chatId, 'Код устарел. Нажми кнопку входа на сайте ещё раз.');
    return res.status(200).json({ ok: true });
  }

  const { error: updateErr } = await supabase
    .from('telegram_link_codes')
    .update({
      status: 'verified',
      telegram_user_id: from.id,
      telegram_username: from.username || null,
      telegram_first_name: from.first_name || 'Telegram',
      verified_at: nowIso,
    })
    .eq('code', code);

  if (updateErr) {
    await sendTelegramMessage(chatId, 'Не удалось подтвердить вход. Попробуй позже.');
    return res.status(200).json({ ok: true });
  }

  await sendTelegramMessage(
    chatId,
    'Вход для голосования на сайте Slay OPG подтверждён. Можешь вернуться в браузер.',
  );

  return res.status(200).json({ ok: true });
}

async function sendTelegramMessage(chatId, text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text }),
  }).catch(() => {});
}