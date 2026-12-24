import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Проверяем, что данные реально подписаны Telegram
function verifyTelegramAuth(data, botToken) {
  const { hash, ...rest } = data;
  if (!hash) return false;

  const checkString = Object.keys(rest)
    .sort()
    .map((key) => `${key}=${rest[key]}`)
    .join('\n');

  const secretKey = crypto.createHash('sha256').update(botToken).digest();
  const hmac = crypto
    .createHmac('sha256', secretKey)
    .update(checkString)
    .digest('hex');

  if (hmac !== hash) return false;

  // Защита от повторной отправки старого входа (старше 1 часа)
  const now = Math.floor(Date.now() / 1000);
  return now - Number(rest.auth_date) < 3600;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { telegramUser, nomination_id, nominee_id } = req.body;

    // 1. Проверка подписи Telegram
    const isValid = verifyTelegramAuth(
      telegramUser,
      process.env.TELEGRAM_BOT_TOKEN
    );
    if (!isValid) {
      return res.status(401).json({ error: 'Неверная подпись Telegram' });
    }

    const voterKey = `tg_${telegramUser.id}`;

    // 2. Записываем или обновляем голос (обходит RLS благодаря service_role)
    const { error } = await supabase
      .from('votes')
      .upsert(
        {
          nomination_id,
          nominee_id,
          voter_key: voterKey,
        },
        { onConflict: 'nomination_id,voter_key' }
      );

    if (error) throw error;

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
