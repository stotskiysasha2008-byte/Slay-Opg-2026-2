import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // 1. Проверяем рубильник show_results
    const { data: setting, error: settingsError } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'show_results')
      .single();

    if (settingsError && settingsError.code !== 'PGRST116') {
      throw settingsError;
    }

    const showResults = setting?.value === true || setting?.value === 'true';

    // 2. Если выключено — не отдаём никаких цифр и победителей
    if (!showResults) {
      return res.status(200).json({
        showResults: false,
        results: []
      });
    }

    // 3. Если включено — читаем голоса и считаем
    const { data: votes, error: votesError } = await supabase
      .from('votes')
      .select('nomination_id, nominee_id'); // <-- проверь, так ли называются колонки у тебя!

    if (votesError) throw votesError;

    // Группируем и считаем количество голосов
    const counts = {};
    for (const v of votes || []) {
      const key = `${v.nomination_id}__${v.nominee_id}`;
      counts[key] = (counts[key] || 0) + 1;
    }

    const results = Object.entries(counts).map(([key, count]) => {
      const [nomination_id, nominee_id] = key.split('__');
      return { nomination_id, nominee_id, count };
    });

    return res.status(200).json({
      showResults: true,
      results
    });
  } catch (err) {
    console.error('Results API error:', err);
    return res.status(500).json({ error: 'Server error' });
  }
}
