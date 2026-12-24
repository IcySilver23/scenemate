// SceneMate background Web Push sender.
// Deploy with the Supabase Management API or CLI. Required function secrets:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
// Supabase supplies SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

type PushEvent = 'invite' | 'room_invite' | 'room_join' | 'night_start' | 'confirmation' | 'watchlist_request' | 'watchlist_response';

interface PushRequestBody {
  event?: PushEvent;
  sessionId?: string;
  coupleId?: string;
  movieId?: string;
  accepted?: boolean;
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}

function memberIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);

  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!token) return json({ error: 'Sign in required.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('PUSH_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return json({ error: 'Push service is not configured.' }, 503);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return json({ error: 'Sign in required.' }, 401);

  let body: PushRequestBody;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid request.' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

  const { data: actor } = await admin.from('profiles').select('display_name').eq('id', user.id).maybeSingle();
  const actorName = String(actor?.display_name || 'Your partner').trim() || 'Your partner';
  const event = body.event;

  let recipients: string[] = [];
  let title = '';
  let message = '';
  let url = '/';
  let tag = 'scenemate';

  async function loadSession() {
    const sessionId = String(body.sessionId || '');
    if (!sessionId) return { error: json({ error: 'Missing movie night.' }, 400), session: null };
    const { data: session, error: sessionError } = await admin.from('sessions').select('*').eq('id', sessionId).maybeSingle();
    if (sessionError) {
      console.error('Session lookup failed', sessionError.code, sessionError.message);
      return { error: json({ error: 'Could not load movie night.' }, 500), session: null };
    }
    if (!session) return { error: json({ error: 'Movie night not found.' }, 404), session: null };
    return { error: null, session };
  }

  if (event === 'invite') {
    const coupleId = String(body.coupleId || '');
    if (!coupleId) return json({ error: 'Missing couple.' }, 400);
    const { data: couple, error: coupleError } = await admin.from('couples').select('id, member_a, member_b').eq('id', coupleId).maybeSingle();
    if (coupleError) {
      console.error('Couple lookup failed', coupleError.code, coupleError.message);
      return json({ error: 'Could not load couple.' }, 500);
    }
    if (!couple) return json({ error: 'Couple not found.' }, 404);
    const members = [couple.member_a, couple.member_b].filter((id): id is string => typeof id === 'string');
    if (!members.includes(user.id) || members.length < 2) return json({ error: 'Not allowed.' }, 403);
    recipients = members.filter((id) => id !== user.id);
    title = 'Partner connected';
    message = `${actorName} connected with your invite code. Start planning your first movie night.`;
    url = '/';
    tag = `invite-${coupleId}`;
  } else if (event === 'watchlist_request') {
    const coupleId = String(body.coupleId || '');
    if (!coupleId) return json({ error: 'Missing couple.' }, 400);
    const { data: couple, error: coupleError } = await admin.from('couples').select('id, member_a, member_b').eq('id', coupleId).maybeSingle();
    if (coupleError) {
      console.error('Couple lookup failed', coupleError.code, coupleError.message);
      return json({ error: 'Could not load couple.' }, 500);
    }
    if (!couple) return json({ error: 'Couple not found.' }, 404);
    const members = [couple.member_a, couple.member_b].filter((id): id is string => typeof id === 'string');
    if (!members.includes(user.id) || members.length < 2) return json({ error: 'Not allowed.' }, 403);
    recipients = members.filter((id) => id !== user.id);
    title = 'Shared title request';
    message = `${actorName} wants to add an upcoming title to your shared watchlist. Open it to see what it is about, then accept or deny it.`;
    const movieId = String(body.movieId || '');
    url = movieId ? `/movie/${encodeURIComponent(movieId)}` : '/watchlist?tab=shared';
    tag = `watchlist-request-${movieId || coupleId}`;
  } else if (event === 'watchlist_response') {
    const coupleId = String(body.coupleId || '');
    if (!coupleId) return json({ error: 'Missing couple.' }, 400);
    const { data: couple, error: coupleError } = await admin.from('couples').select('id, member_a, member_b').eq('id', coupleId).maybeSingle();
    if (coupleError) {
      console.error('Couple lookup failed', coupleError.code, coupleError.message);
      return json({ error: 'Could not load couple.' }, 500);
    }
    if (!couple) return json({ error: 'Couple not found.' }, 404);
    const members = [couple.member_a, couple.member_b].filter((id): id is string => typeof id === 'string');
    if (!members.includes(user.id) || members.length < 2) return json({ error: 'Not allowed.' }, 403);
    recipients = members.filter((id) => id !== user.id);
    const accepted = body.accepted === true;
    title = accepted ? 'Partner accepted the title' : 'Partner denied the title';
    message = accepted
      ? `${actorName} accepted your shared watchlist request. It is now on your shared watchlist.`
      : `${actorName} denied your shared watchlist request.`;
    url = '/watchlist?tab=upcoming';
    tag = `watchlist-response-${String(body.movieId || coupleId)}`;
  } else if (event === 'room_invite' || event === 'room_join' || event === 'night_start' || event === 'confirmation') {
    const { error, session } = await loadSession();
    if (error || !session) return error || json({ error: 'Movie night not found.' }, 404);
    const members = memberIds(session.member_ids);
    if (!members.includes(user.id)) return json({ error: 'Not allowed.' }, 403);
    if (session.mode === 'same_device') return json({ sent: 0 });
    const sessionId = String(session.id);
    const hostId = String(session.host_id);

    if (event === 'room_invite') {
      if (hostId !== user.id || session.status !== 'lobby') return json({ sent: 0 });
      recipients = members.filter((id) => id !== user.id);
      if (!recipients.length) return json({ sent: 0 });
      title = 'Movie night invite';
      message = `${actorName} started a movie night room. Open the lobby to join.`;
      url = `/night/${sessionId}/lobby`;
      tag = `room-${sessionId}`;
    } else if (event === 'room_join') {
      if (hostId === user.id) return json({ sent: 0 });
      recipients = members.filter((id) => id === hostId);
      if (!recipients.length) return json({ sent: 0 });
      title = 'Partner joined your room';
      message = `${actorName} joined your movie night room. Open the lobby when you are ready.`;
      url = `/night/${sessionId}/lobby`;
      tag = `room-${sessionId}`;
    } else if (event === 'night_start') {
      if (session.status !== 'swiping') return json({ sent: 0 });
      recipients = members.filter((id) => id !== user.id);
      if (!recipients.length) return json({ sent: 0 });
      title = 'Movie night started';
      message = `${actorName} started the night. Open the room to swipe.`;
      url = `/night/${sessionId}/swipe`;
      tag = `night-${sessionId}`;
    } else {
      const confirmations = memberIds(session.confirmations);
      if (!confirmations.includes(user.id)) return json({ sent: 0 });
      recipients = members.filter((id) => id !== user.id);
      if (!recipients.length) return json({ sent: 0 });
      title = 'Partner confirmed the film';
      message = `${actorName} confirmed the film for tonight. Open the reveal to see the details.`;
      url = `/night/${sessionId}/reveal`;
      tag = `confirm-${sessionId}`;
    }
  } else {
    return json({ error: 'Unsupported notification event.' }, 400);
  }

  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  const subject = Deno.env.get('VAPID_SUBJECT') || 'https://icysilver23.github.io/scenemate/';
  if (!publicKey || !privateKey) return json({ error: 'Push keys are not configured.' }, 503);

  const { data: subscriptions, error: subscriptionError } = await admin
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth')
    .in('user_id', recipients);
  if (subscriptionError) return json({ error: 'Could not load push subscriptions.' }, 500);
  if (!subscriptions?.length) return json({ sent: 0 });

  webpush.setVapidDetails(subject, publicKey, privateKey);
  const payload = JSON.stringify({ title, body: message, url, tag });
  const staleEndpoints: string[] = [];
  let sent = 0;
  let failed = 0;

  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
        payload,
        { TTL: 3600, urgency: 'high' },
      );
      sent += 1;
    } catch (error) {
      failed += 1;
      const status = (error as { statusCode?: number } | null)?.statusCode;
      if (status === 404 || status === 410) staleEndpoints.push(subscription.endpoint);
      console.error('Web push delivery failed', status || 'unknown');
    }
  }

  if (staleEndpoints.length) {
    await admin.from('push_subscriptions').delete().in('endpoint', staleEndpoints);
  }

  return json({ sent, failed, removed: staleEndpoints.length });
});
