import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

function verifySession(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [body, sig] = parts;
  const secret = process.env.AUTH_SESSION_SECRET || process.env.TELEGRAM_BOT_TOKEN;
  if (!secret) return null;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload?.uid || !payload?.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { sessionToken, nomination_id, nominee_id } = req.body || {};

    if (!nomination_id || !nominee_id) {
      return res.status(400).json({ error: 'Не указаны nomination_id или nominee_id' });
    }

    const session = verifySession(sessionToken);
    if (!session) {
      return res.status(401).json({ error: 'Требуется вход через Telegram-бота' });
    }

    const voterKey = `tg_${session.uid}`;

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