import { readFile, writeFile } from 'node:fs/promises';
import { computeEvaluationReport, formatEvaluationReport, parseEvaluationInput } from '../src/lib/evaluation.ts';

function usage() {
  return [
    'SceneMate session evaluation report',
    '',
    'Usage:',
    '  npm run evaluation:report -- --input <file.json> [--json] [--out <snapshot.json>]',
    '  SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run evaluation:report -- [--json] [--out <snapshot.json>]',
    '',
    'Input file can be a SessionMate data export, a log array, or a snapshot with logs and ratings.',
    'Without --input, the script reads consented logs and couple ratings from Supabase with the service role key.',
    '',
    'Metrics: top-pick like rate, both-like rate, mutual-match rate, undo rate, time to pick,',
    'fairness penalty average, and confidence-band breakdown (strong pick vs close call).',
  ].join('\n');
}

function argValue(args, name) {
  const index = args.indexOf(name);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : null;
}

function addRating(map, sessionId, movieId, values) {
  if (!sessionId || !movieId) return;
  const clean = values.filter((value) => typeof value === 'number' && Number.isFinite(value));
  if (!clean.length) return;
  const key = `${sessionId}:${movieId}`;
  // Keep both partner ratings even when they have the same value.
  if (!map.has(key)) map.set(key, clean);
}

function ratingsFromMap(map) {
  return [...map.entries()].map(([key, values]) => {
    const split = key.indexOf(':');
    return { sessionId: key.slice(0, split), movieId: key.slice(split + 1), ratings: values };
  });
}

async function loadFromSupabase(url, key) {
  const base = url.replace(/\/$/, '');
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const get = async (path) => {
    const response = await fetch(`${base}${path}`, { headers });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Supabase request failed (${response.status}): ${text.slice(0, 240)}`);
    }
    return response.json();
  };

  const profiles = await get('/rest/v1/profiles?select=id,evaluation_consent,taste');
  const sessions = await get('/rest/v1/sessions?select=id,member_ids,selected_movie_id,evaluation_log&evaluation_log=not.is.null');
  const couples = await get('/rest/v1/couples?select=id,joint_watched');

  const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
  const logs = [];
  const includedSessions = [];
  for (const row of sessions || []) {
    const log = row.evaluation_log;
    if (!log || log.version !== 1 || !Array.isArray(log.swipes)) continue;
    const members = Array.isArray(row.member_ids) ? row.member_ids : [];
    if (!members.length) continue;
    const allConsented = members.every((id) => Boolean(profileById.get(id)?.evaluation_consent));
    if (!allConsented) continue;
    logs.push(log);
    includedSessions.push({ row, log, members });
  }

  const ratingMap = new Map();
  for (const couple of couples || []) {
    const entries = Array.isArray(couple.joint_watched) ? couple.joint_watched : [];
    for (const entry of entries) {
      addRating(ratingMap, entry.sessionId, entry.movieId, [entry.ratingA, entry.ratingB]);
    }
  }
  // Solo nights keep their rating on the member's profile, not in couple data.
  for (const { log, members } of includedSessions) {
    if (log.memberCount !== 1) continue;
    const selectedId = log.selectedMovieId || log.topPickId;
    const profile = profileById.get(members[0]);
    const rating = selectedId ? profile?.taste?.rated?.[selectedId] : undefined;
    addRating(ratingMap, log.sessionId, selectedId, [rating]);
  }

  return { logs, ratings: ratingsFromMap(ratingMap) };
}

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log(usage());
  process.exit(0);
}

const inputPath = argValue(args, '--input');
const outPath = argValue(args, '--out');
const asJson = args.includes('--json');

let logs;
let ratings;
let source;
try {
  if (inputPath) {
    const raw = await readFile(inputPath, 'utf8');
    const parsed = parseEvaluationInput(JSON.parse(raw));
    logs = parsed.logs;
    ratings = parsed.ratings;
    source = inputPath;
  } else {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, or pass --input <file.json>.');
      console.error('');
      console.error(usage());
      process.exit(1);
    }
    const loaded = await loadFromSupabase(url, key);
    logs = loaded.logs;
    ratings = loaded.ratings;
    source = 'Supabase (consented sessions)';
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load evaluation data.');
  process.exit(1);
}

const report = computeEvaluationReport(logs, ratings);

if (outPath) {
  await writeFile(outPath, JSON.stringify({ source, exportedAt: new Date().toISOString(), logs, ratings }, null, 2));
}

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Source: ${source}`);
  console.log(formatEvaluationReport(report));
  if (report.sessions === 0) {
    console.log('');
    console.log('No consented evaluation logs yet. Turn on "Share anonymous session logs" for both partners, finish a movie night, then run this report again.');
  }
}
