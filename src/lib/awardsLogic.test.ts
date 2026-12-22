import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleAwardsState,
  buildPreviewAwardsState,
  computeCountdown,
  computeNominationResults,
  formatVotingStartLabel,
  INITIAL_NOMINATIONS_SEED,
  INITIAL_PARTICIPANTS_SEED,
  resolveEffectivePhase,
  sanitizeImageUrl,
  slugifyTitle,
} from './awardsLogic';

test('formatVotingStartLabel always renders Dec 25 in Moscow time', () => {
  assert.equal(formatVotingStartLabel('2026-12-25T00:00:00+03:00'), '25 декабря');
});

test('seed includes all 20 requested Slay OPG nominations and 32 participants', () => {
  assert.equal(INITIAL_NOMINATIONS_SEED.length, 20);
  assert.equal(INITIAL_PARTICIPANTS_SEED.length, 32);
  const titles = INITIAL_NOMINATIONS_SEED.map((n) => n.title);
  const expected = [
    'Slay King OPG',
    'Slay Queen OPG',
    'Прорыв года',
    'Стиль года',
    'Мем года',
    'Человек мем года',
    'Харизма года',
    'Дота плеер года',
    'КС плеер года',
    'Пара года',
    'Боец года',
    'Репер года',
    'Трек года',
    'Рейдж года',
    'Человек кринж года',
    'Токсик года',
    'Самый добрый человек года',
    'Мигрант года',
    'Хрон Года',
    'Мероприятие Года',
  ];
  for (const title of expected) {
    assert.ok(titles.includes(title), `Missing nomination: ${title}`);
  }
});

test('resolveEffectivePhase respects Dec 25 schedule and admin overrides', () => {
  const startIso = '2026-12-25T00:00:00+03:00';
  const beforeDec25 = Date.parse('2026-12-24T23:59:00+03:00');
  const onDec25 = Date.parse('2026-12-25T00:00:00+03:00');

  assert.equal(resolveEffectivePhase('scheduled', startIso, beforeDec25), 'scheduled');
  assert.equal(resolveEffectivePhase('scheduled', startIso, onDec25), 'active');
  assert.equal(resolveEffectivePhase('active', startIso, beforeDec25), 'active');
  assert.equal(resolveEffectivePhase('finished', startIso, beforeDec25), 'finished');
  assert.equal(resolveEffectivePhase('finished', startIso, onDec25), 'finished');
});

test('computeCountdown calculates remaining days/hours/minutes/seconds', () => {
  const target = '2026-12-25T00:00:00Z';
  const now = Date.parse('2026-12-23T22:58:50Z'); // 1d 1h 1m 10s before target
  const result = computeCountdown(target, now);
  assert.equal(result.expired, false);
  assert.equal(result.days, 1);
  assert.equal(result.hours, 1);
  assert.equal(result.minutes, 1);
  assert.equal(result.seconds, 10);

  const expired = computeCountdown(target, Date.parse('2026-12-25T00:00:01Z'));
  assert.equal(expired.expired, true);
  assert.equal(expired.days, 0);
});

test('computeNominationResults sorts nominees, calculates percentages, and handles ties', () => {
  const summary = computeNominationResults({
    id: 1,
    title: 'Slay King OPG',
    nominees: [
      { id: 1, nominationId: 1, participantId: 1, label: 'Макс', pitch: '', votes: 5, webVotes: 3, telegramVotes: 2, sortOrder: 1 },
      { id: 2, nominationId: 1, participantId: 2, label: 'Даня', pitch: '', votes: 5, webVotes: 4, telegramVotes: 1, sortOrder: 2 },
      { id: 3, nominationId: 1, participantId: 3, label: 'Артем', pitch: '', votes: 2, webVotes: 2, telegramVotes: 0, sortOrder: 3 },
    ],
  });

  assert.equal(summary.totalVotes, 12);
  assert.equal(summary.winners.length, 2);
  assert.equal(summary.rankedNominees[0].rank, 1);
  assert.equal(summary.rankedNominees[1].rank, 1);
  assert.equal(summary.rankedNominees[2].rank, 3);
  assert.equal(summary.rankedNominees[0].percentage, 41.7);
});

test('sanitizeImageUrl allows local assets/uploads and http/https, blocks javascript:', () => {
  assert.equal(sanitizeImageUrl('/src/assets/images/test.jpg'), '/src/assets/images/test.jpg');
  assert.equal(sanitizeImageUrl('/uploads/abc.png'), '/uploads/abc.png');
  assert.equal(sanitizeImageUrl('https://example.com/pic.jpg'), 'https://example.com/pic.jpg');
  assert.equal(sanitizeImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeImageUrl('data:text/html,<script>'), null);
});

test('slugifyTitle transliterates Russian titles cleanly', () => {
  assert.equal(slugifyTitle('Прорыв года'), 'proryv-goda');
  assert.equal(slugifyTitle('Slay King OPG'), 'slay-king-opg');
});

test('assembleAwardsState aggregates Supabase rows, channel counts, myVotes, and sanitizes URLs', () => {
  const payload = assembleAwardsState({
    settings: [
      { key: 'season_title', value: 'Slay OPG Test' },
      { key: 'voting_status', value: 'active' },
      { key: 'voting_starts_at', value: '2026-12-25T00:00:00+03:00' },
      { key: 'telegram_bot_username', value: '@slay_opg_bot' },
      { key: 'telegram_admin_ids', value: '101, 202' },
    ],
    participants: [
      { id: 10, name: 'Саша Стоцкий', handle: '@Baton_Wav', tagline: '', avatar_url: null },
      { id: 11, name: 'Сергей Грищук', handle: '@Tw1bet', tagline: '', avatar_url: 'javascript:alert(1)' },
    ],
    nominations: [
      {
        id: 1,
        slug: 'slay-king-1',
        title: 'Slay King OPG',
        description: 'Тест',
        category: 'Неизвестная',
        image_url: 'javascript:alert(1)',
        sort_order: 2,
      },
    ],
    nominees: [
      { id: 100, nomination_id: 1, participant_id: 10, custom_label: 'old', pitch: '', sort_order: 1 },
      { id: 101, nomination_id: 1, participant_id: null, custom_label: 'Свой вариант', pitch: 'фишка', sort_order: 2 },
    ],
    votes: [
      { nomination_id: 1, nominee_id: 100, voter_key: 'web:me', source: 'web' },
      { nomination_id: 1, nominee_id: 100, voter_key: 'tg:42', source: 'telegram' },
      { nomination_id: 1, nominee_id: 101, voter_key: 'web:other', source: 'web' },
    ],
    voterKey: 'web:me',
    nowMs: Date.parse('2026-12-01T00:00:00Z'),
  });

  assert.equal(payload.seasonTitle, 'Slay OPG Test');
  assert.equal(payload.effectivePhase, 'active');
  assert.equal(payload.totalVotes, 3);
  assert.equal(payload.totalParticipants, 2);
  assert.equal(payload.myVotes[1], 100);
  assert.equal(payload.telegram.username, 'slay_opg_bot');
  assert.equal(payload.telegram.adminCount, 2);
  assert.equal(payload.participants[1].avatarUrl, null);
  assert.equal(payload.nominations[0].category, 'Специальные');
  assert.equal(payload.nominations[0].imageUrl, null);
  assert.equal(payload.nominations[0].nominees[0].label, 'Саша Стоцкий');
  assert.equal(payload.nominations[0].nominees[0].webVotes, 1);
  assert.equal(payload.nominations[0].nominees[0].telegramVotes, 1);
  assert.equal(payload.nominations[0].nominees[0].votes, 2);
});

test('buildPreviewAwardsState yields 20 nominations and 32 participants', () => {
  const state = buildPreviewAwardsState('@demo_bot');
  assert.equal(state.nominations.length, 20);
  assert.equal(state.participants.length, 32);
  assert.equal(state.telegram.username, 'demo_bot');
  assert.equal(state.totalVotes, 0);
});
