import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

function signSession(payload) {
  const secret = process.env.AUTH_SESSION_SECRET || process.env.TELEGRAM_BOT_TOKEN;
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export default async function handler(req, res) {
  const code = String(req.query?.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ ok: false, error: 'Missing code' });
  }

  const { data: row, error } = await supabase
    .from('telegram_link_codes')
    .select(
      'code, status, expires_at, consumed_at, used_at, telegram_user_id, telegram_username, telegram_first_name',
    )
    .eq('code', code)
    .maybeSingle();

  if (error || !row) {
    return res.status(404).json({ ok: false, status: 'not_found' });
  }

  if (row.consumed_at || row.used_at) {
    return res.status(200).json({ ok: true, status: 'consumed' });
  }

  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
    return res.status(200).json({ ok: true, status: 'expired' });
  }

  if (row.status !== 'verified' || !row.telegram_user_id) {
    return res.status(200).json({ ok: true, status: 'pending' });
  }

  const user = {
    id: row.telegram_user_id,
    username: row.telegram_username,
    first_name: row.telegram_first_name,
  };

  const sessionToken = signSession({
    uid: user.id,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });

  const nowIso = new Date().toISOString();
  await supabase
    .from('telegram_link_codes')
    .update({ consumed_at: nowIso, used_at: nowIso })
    .eq('code', code);

  return res.status(200).json({
    ok: true,
    status: 'verified',
    user,
    sessionToken,
  });
}