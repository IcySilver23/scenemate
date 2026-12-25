import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  CalendarDays, Check, Clock, Copy, HeartHandshake, Link2, Pencil, Play, Radio, Save, SlidersHorizontal, Smartphone, Trash2, UserRound, Users, Wifi, WifiOff, X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useSession } from '../hooks/useSession';
import { usePresenceHeartbeat } from '../hooks/usePresenceHeartbeat';
import { Avatar, EmptyState, ErrorBanner, LoadingBlock, Modal, SectionHeader, Spinner } from '../components/Ui';
import { DeleteRoomDialog } from '../components/DeleteRoomDialog';
import { parseMoodText, describeMood, formatRuntime, moodTopicLabel } from '../lib/moodParser';
import { CONTENT_LEVELS, GENRES, defaultFilters } from '../lib/constants';
import { appUrl } from '../lib/format';
import { isPresenceOnline, lastSeenText, presenceDetail, withPresenceSeenAt } from '../lib/presence';
import { formatScheduledDate, isFutureSchedule, resolveTimeZone, scheduleTimerDelay } from '../lib/schedule';
import type { MovieSession, NightFilters, ParticipantState } from '../types';

function mergeMoodIntoFilters(filters: NightFilters, text: string): NightFilters {
  const parsed = parseMoodText(text);
  return {
    ...filters,
    maxRuntime: Math.min(filters.maxRuntime, parsed.maxRuntime ?? Infinity),
    excludedGenres: [...new Set([...filters.excludedGenres, ...(parsed.excludedGenres || [])])],
    ...(parsed.nonEnglish ? { language: 'other' } : {}),
  };
}

export function NightLobbyPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { session, setSession, loading, error, refresh } = useSession(id);
  const { user, profile, partner, touchPresence, updateSession, joinSessionByInvite, notify, refresh: refreshApp } = useApp();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingMood, setSavingMood] = useState(false);
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [prefsDraft, setPrefsDraft] = useState<NightFilters>(() => defaultFilters());
  const [actionError, setActionError] = useState('');
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinRetry, setJoinRetry] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const joinAttemptRef = useRef<string | null>(null);
  const partnerRefreshRef = useRef<string | null>(null);
  const initialized = useRef(false);
  const startingRef = useRef(false);

  usePresenceHeartbeat({
    sessionId: id,
    userId: user?.id,
    session,
    active: session?.status === 'lobby',
    touchPresence,
    onSaved: (seenAt) => {
      const me = user?.id;
      if (!me) return;
      setSession((prev) => (prev ? withPresenceSeenAt(prev, me, seenAt) : prev));
    },
  });

  // A signed-in guest opening a room invite link joins the lobby here.
  useEffect(() => {
    if (!user || !id) return;
    if (session?.memberIds.includes(user.id)) return;
    if (loading && !session) return;
    const attemptKey = `${id}:${user.id}:${joinRetry}`;
    if (joinAttemptRef.current === attemptKey) return;
    joinAttemptRef.current = attemptKey;
    let alive = true;
    setJoiningInvite(true);
    setJoinError('');
    void joinSessionByInvite(id).then((joined) => {
      if (!alive) return;
      setSession(joined);
      void refresh(true);
    }).catch((e) => {
      if (!alive) return;
      setJoinError(e instanceof Error ? e.message : 'Could not join this room.');
    }).finally(() => {
      if (alive) setJoiningInvite(false);
    });
    return () => { alive = false; };
  }, [user, id, session, loading, joinSessionByInvite, setSession, refresh, joinRetry]);

  // A partner can join between user-data refreshes. Load the couple and partner right away.
  useEffect(() => {
    if (!user || !session || session.mode !== 'couple') return;
    const partnerId = session.memberIds.find((uid) => uid !== user.id);
    if (!partnerId) return;
    if (partner?.id === partnerId) {
      partnerRefreshRef.current = null;
      return;
    }
    if (partnerRefreshRef.current === partnerId) return;
    partnerRefreshRef.current = partnerId;
    void refreshApp().finally(() => {
      if (partnerRefreshRef.current === partnerId) partnerRefreshRef.current = null;
    });
  }, [user, session, partner, refreshApp]);

  // Re-check a scheduled room when its start time arrives. Long waits are split into
  // capped timers because browsers fire delays above about 24.8 days immediately.
  useEffect(() => {
    if (!session?.scheduledFor) return;
    const target = Date.parse(session.scheduledFor);
    if (!Number.isFinite(target)) return;
    let timer: number | undefined;
    const check = () => {
      const delay = scheduleTimerDelay(target, Date.now());
      if (delay <= 0) {
        setNow(Date.now());
        return;
      }
      timer = window.setTimeout(check, delay);
    };
    check();
    return () => { if (timer !== undefined) window.clearTimeout(timer); };
  }, [session?.scheduledFor]);

  // Initialize mood drafts from the session once.
  useEffect(() => {
    if (!session || initialized.current) return;
    initialized.current = true;
    const next: Record<string, string> = {};
    for (const uid of session.memberIds) next[uid] = session.participants?.[uid]?.mood?.text || '';
    setDrafts(next);
    setPrefsDraft({ ...defaultFilters(), ...session.filters });
  }, [session]);

  // When everyone is ready in a two-device room, open the swipe page.
  useEffect(() => {
    if (!session || !id || session.status !== 'lobby' || session.mode !== 'couple' || session.memberIds.length < 2) return;
    // A scheduled room waits for its time unless the host starts it early.
    if (isFutureSchedule(session.scheduledFor, now)) return;
    const allReady = session.memberIds.every((uid) => session.participants?.[uid]?.ready);
    if (allReady && !startingRef.current) {
      startingRef.current = true;
      void updateSession(id, { status: 'swiping' }).then(() => navigate(`/night/${id}/swipe`, { replace: true })).catch((e) => {
        startingRef.current = false;
        setActionError(e instanceof Error ? e.message : 'Could not start the session.');
      });
    }
  }, [session, id, updateSession, navigate, now]);

  const shareLink = useMemo(() => (id ? appUrl(`night/${id}/lobby`) : ''), [id]);

  const copyText = useCallback(async (text: string, which: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setActionError('Clipboard is blocked in this browser. Select the code or link and copy it manually.');
    }
  }, []);

  if (!user) return null;
  if (loading && !session) return <LoadingBlock label="Opening the room…" />;
  if (!session) {
    if (joiningInvite) return <LoadingBlock label="Joining the room…" />;
    if (joinError) {
      return (
        <div className="mx-auto max-w-[720px] px-4 py-16">
          <EmptyState
            icon={Radio}
            title="Could not join this room"
            text={joinError}
            action={<button type="button" onClick={() => setJoinRetry((n) => n + 1)} className="btn btn-primary">Try again</button>}
          />
        </div>
      );
    }
    if (error) {
      return (
        <div className="mx-auto max-w-[720px] px-4 py-16">
          <EmptyState
            icon={Radio}
            title="Room unavailable"
            text={error}
            action={<Link to="/" className="btn btn-primary">Back to home</Link>}
          />
        </div>
      );
    }
    return <LoadingBlock label="Opening the room…" />;
  }
  if (!session.memberIds.includes(user.id)) {
    if (joiningInvite || !joinError) return <LoadingBlock label="Joining the room…" />;
    return (
      <div className="mx-auto max-w-[720px] px-4 py-16">
        <EmptyState
          icon={Users}
          title="Could not join this room"
          text={joinError}
          action={<button type="button" onClick={() => setJoinRetry((n) => n + 1)} className="btn btn-primary">Try again</button>}
        />
      </div>
    );
  }
  if (session.status === 'swiping') return <Navigate to={`/night/${session.id}/swipe`} replace />;
  if (['ready', 'revealed', 'needs_choice', 'confirmed'].includes(session.status)) return <Navigate to={`/night/${session.id}/reveal`} replace />;

  const isHost = session.hostId === user.id;
  const isSolo = session.mode === 'solo';
  const isSameDevice = session.mode === 'same_device';
  const partnerId = session.memberIds.find((uid) => uid !== user.id);
  const myParticipant = session.participants?.[user.id];
  const partnerParticipant = partnerId ? session.participants?.[partnerId] : undefined;
  const partnerProfile = partnerId ? (partner?.id === partnerId ? partner : null) : null;
  const firstName = profile?.displayName.split(' ')[0] || 'You';
  const partnerName = partnerProfile?.displayName.split(' ')[0] || 'your partner';
  const myZone = resolveTimeZone(session.scheduledTimeZones?.[user.id], profile?.timezone);
  const partnerZone = partnerId ? resolveTimeZone(session.scheduledTimeZones?.[partnerId], partnerProfile?.timezone, myZone) : null;
  const partnerTimeLabel = partnerProfile ? `${partnerName}'s time` : 'Partner time';
  const myDraft = drafts[user.id] ?? session.participants?.[user.id]?.mood?.text ?? '';
  // Parse the current draft on every render so badges never lag behind the text.
  const parsedMyMood = parseMoodText(myDraft);
  const bothReady = Boolean(myParticipant?.ready && partnerParticipant?.ready);
  const myReady = Boolean(myParticipant?.ready);
  const partnerOnline = isPresenceOnline(partnerParticipant);
  const partnerReady = Boolean(partnerParticipant?.ready);
  const partnerHasBeenHere = Boolean(partnerParticipant?.lastSeenAt);
  const scheduledFuture = isFutureSchedule(session.scheduledFor, now);
  const lobbyTitle = isSolo
    ? 'Your room is ready.'
    : isSameDevice
      ? 'Settle in together.'
      : bothReady
        ? (scheduledFuture ? 'Both of you are ready.' : 'Both of you are in.')
        : !partnerOnline
          ? (partnerHasBeenHere ? `Waiting for ${partnerName} to come back.` : `Waiting for ${partnerName} to join.`)
          : partnerReady && !myReady
            ? `${partnerName} is ready. Your turn.`
            : myReady && !partnerReady
              ? `Waiting for ${partnerName} to get ready.`
              : 'Waiting for both of you to get ready.';
  const lobbyDescription = isSolo
    ? 'Take a breath, then start swiping. Every choice updates the queue.'
    : isSameDevice
      ? 'Add a mood note for each of you if you like, then pass the phone back and forth while you swipe.'
      : bothReady
        ? (scheduledFuture ? 'This room is scheduled for later. It opens automatically at the scheduled time, or the host can start early.' : 'Opening the swipe deck for both of you now.')
        : !partnerOnline
          ? partnerHasBeenHere
            ? `${partnerName} is offline right now. The room is saved with everyone’s ready state. When ${partnerName} reopens this page, the room picks up where you left off.`
            : `Share the room code or link below. Once ${partnerName} opens the room, you will see them come online.`
          : partnerReady && !myReady
            ? `${partnerName} is online and ready. Mark yourself ready below and the swipe deck opens for both of you.`
            : myReady && !partnerReady
              ? `${partnerName} is online. The room starts as soon as ${partnerName} marks ready.`
              : 'You are both online. Mark yourself ready below and the room starts.';

  async function saveMood(ready: boolean) {
    if (!session || !user) return;
    setActionError('');
    setSavingMood(true);
    try {
      const parsed = parseMoodText(drafts[user.id] || '');
      const mine: ParticipantState = {
        ready,
        mood: parsed,
        lastSeenAt: Date.now(),
      };
      const participants = { ...session.participants, [user.id]: mine };
      const filters = mergeMoodIntoFilters(session.filters, drafts[user.id] || '');
      const saved = await updateSession(session.id, { participants, filters });
      setSession(saved);
      setPrefsDraft({ ...defaultFilters(), ...saved.filters });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not save your mood.');
    } finally {
      setSavingMood(false);
    }
  }

  async function startSameDevice() {
    if (!session) return;
    setActionError('');
    setStarting(true);
    try {
      const participants: Record<string, ParticipantState> = {};
      let filters = { ...session.filters };
      for (const uid of session.memberIds) {
        const parsed = parseMoodText(drafts[uid] || '');
        participants[uid] = { ready: true, mood: parsed, lastSeenAt: Date.now() };
        filters = mergeMoodIntoFilters(filters, drafts[uid] || '');
      }
      const saved = await updateSession(session.id, { participants, filters, status: 'swiping' });
      setSession(saved);
      navigate(`/night/${session.id}/swipe`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not start the session.');
    } finally {
      setStarting(false);
    }
  }

  async function startSolo() {
    if (!session || !user) return;
    setStarting(true);
    setActionError('');
    try {
      const text = drafts[user.id] ?? session.participants?.[user.id]?.mood?.text ?? '';
      const mine: ParticipantState = {
        ...session.participants?.[user.id],
        ready: true,
        mood: parseMoodText(text),
        lastSeenAt: Date.now(),
      };
      const participants = { ...session.participants, [user.id]: mine };
      const filters = mergeMoodIntoFilters(session.filters, text);
      const saved = await updateSession(session.id, { participants, filters, status: 'swiping' });
      setSession(saved);
      navigate(`/night/${session.id}/swipe`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not start the session.');
    } finally {
      setStarting(false);
    }
  }

  async function startEarly() {
    if (!session || !user || !isHost || !scheduledFuture) return;
    setStarting(true);
    setActionError('');
    try {
      const text = drafts[user.id] ?? session.participants?.[user.id]?.mood?.text ?? '';
      const mine: ParticipantState = {
        ...session.participants?.[user.id],
        ready: true,
        mood: parseMoodText(text),
        lastSeenAt: Date.now(),
      };
      const participants = { ...session.participants, [user.id]: mine };
      const filters = mergeMoodIntoFilters(session.filters, text);
      const saved = await updateSession(session.id, { participants, filters, status: 'swiping' });
      setSession(saved);
      navigate(`/night/${session.id}/swipe`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not start the session early.');
    } finally {
      setStarting(false);
    }
  }

  async function savePrefs() {
    if (!session) return;
    if (prefsDraft.maxRuntime < 60) { setActionError('Keep at least 60 minutes available.'); return; }
    setActionError('');
    try {
      const saved = await updateSession(session.id, { filters: prefsDraft });
      setSession(saved);
      setPrefsOpen(false);
      notify('Tonight’s preferences are updated for both of you.', 'success');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not update preferences.');
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-16 pt-6 sm:px-6 sm:pt-9">
      <div className="mb-7 max-w-[680px]">
        <p className="eyebrow mb-2">Night lobby</p>
        <h1 className="font-display text-balance text-[2.2rem] font-medium leading-[1.03] tracking-[-0.03em] text-cream sm:text-[2.8rem]">
          {lobbyTitle}
        </h1>
        <p className="mt-3 text-[0.94rem] leading-relaxed text-muted">{lobbyDescription}</p>
        {!isSolo && !isSameDevice && (
          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={`${partnerName} status`}>
            <span className={`badge ${partnerOnline ? 'badge-mint' : '!bg-white/[0.06] text-faint'}`}>
              {partnerOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
              {partnerOnline ? `${partnerName} is online` : `${partnerName} is offline`}
            </span>
            <span className={`badge ${partnerReady ? 'badge-mint' : '!bg-white/[0.06] text-muted'}`}>
              {partnerReady ? <Check size={11} /> : <Clock size={11} />}
              {partnerReady ? `${partnerName} is ready` : `${partnerName} is not ready`}
            </span>
            {!partnerOnline && <span className="text-[11.5px] text-faint">{lastSeenText(partnerParticipant)}</span>}
          </div>
        )}
      </div>

      {session.scheduledFor && (
        <section className="mb-5 rounded-2xl border border-brand/25 bg-brand/[0.07] p-4 sm:p-5" aria-label="Scheduled night">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand/20 text-brand"><CalendarDays size={18} /></span>
            <div className="min-w-0">
              <p className="eyebrow mb-1 text-brand-soft">Scheduled night</p>
              <p className="font-display text-[1.35rem] font-medium leading-tight tracking-[-0.02em] text-cream"><span className="sr-only">Your time: </span>{formatScheduledDate(session.scheduledFor, myZone)}</p>
              <p className="mt-1 text-[12px] text-muted">Your time · {myZone}</p>
              {partnerId && partnerZone && (
                <p className="mt-0.5 text-[12px] text-muted"><span className="font-semibold text-cream/85">{partnerTimeLabel}:</span> {formatScheduledDate(session.scheduledFor, partnerZone)} · {partnerZone}</p>
              )}
              {!partnerId && <p className="mt-0.5 text-[12px] text-faint">Your partner will see this in their own time zone after joining.</p>}
              {scheduledFuture && isHost && (
                <div className="mt-3">
                  <button type="button" onClick={() => void startEarly()} disabled={starting} className="btn btn-primary btn-sm">
                    {starting ? <Spinner className="h-4 w-4" /> : <Play size={14} />} Start early
                  </button>
                  <p className="mt-1.5 text-[11px] text-faint">Only the host can open the room before the scheduled time.</p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {actionError && <div className="mb-5"><ErrorBanner message={actionError} /></div>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start">
        <div className="space-y-4">
          {!isSolo && (
            <section className="panel relative overflow-hidden p-5 sm:p-6">
              <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-brand/10 blur-[80px]" />
              <p className="eyebrow mb-2 flex items-center gap-1.5"><Radio size={13} /> Private room</p>
              {!isSameDevice ? (
                <>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-faint">Room code</p>
                      <button type="button" onClick={() => void copyText(session.code, 'code')} className="group mt-1 flex items-center gap-3 text-left" aria-label="Copy room code">
                        <span className="font-display text-[2.9rem] font-semibold leading-none tracking-[0.14em] text-cream">{session.code}</span>
                        <span className="text-faint group-hover:text-cream">{copied === 'code' ? <Check size={20} className="text-mint" /> : <Copy size={20} />}</span>
                      </button>
                    </div>
                    <div className="flex flex-col gap-2 sm:min-w-[190px]">
                      <button type="button" onClick={() => void copyText(shareLink, 'link')} className="btn btn-primary btn-sm">
                        {copied === 'link' ? <Check size={14} /> : <Link2 size={14} />} {copied === 'link' ? 'Link copied' : 'Copy invite link'}
                      </button>
                      <button type="button" onClick={() => void copyText(session.code, 'code')} className="btn btn-secondary btn-sm">
                        <Copy size={14} /> Copy code
                      </button>
                    </div>
                  </div>
                  <p className="mt-4 text-[12px] leading-relaxed text-muted">
                    {partnerProfile
                      ? `${partnerName} can open this link to enter the room, or find it on Home after signing in.`
                      : 'Send this link to your partner. They can sign in or create an account, then join the room.'}
                  </p>
                  <div className="mt-3 truncate rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2 text-[11px] text-faint">{shareLink}</div>
                </>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-plum/15 text-plum"><Smartphone size={20} /></span>
                  <p className="text-[13px] leading-relaxed text-muted">Same-device night: {firstName} and {partnerName} share one screen. Each of you swipes your own stack, with a “Pass device” switch between turns.</p>
                </div>
              )}
            </section>
          )}

          {isSolo && (
            <section className="panel p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand"><UserRound size={20} /></span>
                <div>
                  <h2 className="font-display text-[1.5rem] font-medium tracking-[-0.02em] text-cream">Solo mode</h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted">The engine weighs your taste, tonight’s swipes, your mood and a dash of discovery. No partner is needed.</p>
                </div>
              </div>
              <button type="button" onClick={startSolo} disabled={starting} className="btn btn-primary btn-lg mt-5 w-full sm:w-auto">
                {starting ? <Spinner className="h-4 w-4" /> : <Play size={16} />} Start swiping
              </button>
            </section>
          )}

          {!isSolo && !isSameDevice && (
            <section className="panel p-5 sm:p-6">
              <SectionHeader eyebrow="Who’s here" title={isSameDevice ? 'On the couch' : 'In the room'} className="!mb-4" />
              <div className="space-y-3">
                {session.memberIds.map((uid) => {
                  const isMe = uid === user.id;
                  const p = session.participants?.[uid];
                  const name = isMe ? profile?.displayName || 'You' : partnerProfile?.displayName || 'Your partner';
                  const online = isMe || isPresenceOnline(p);
                  return (
                    <div key={uid} className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                      <Avatar name={name} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-bold text-cream">{name} {isMe && <span className="ml-1 text-[11px] font-semibold text-brand">you</span>}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-faint">
                          {online ? <Wifi size={12} className="text-mint" /> : <WifiOff size={12} />}
                          {isMe ? 'Here now' : presenceDetail(p)}
                          {p?.mood?.text ? <> · “{p.mood.text.slice(0, 60)}{p.mood.text.length > 60 ? '…' : ''}”</> : null}
                        </p>
                      </div>
                      {p?.ready ? <span className="badge badge-mint"><Check size={11} /> Ready</span> : <span className="badge !bg-white/[0.06] text-faint">Not ready</span>}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        <div className="space-y-4">
          {!isSameDevice && (
            <section className="panel p-5 sm:p-6">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="font-display text-[1.45rem] font-medium tracking-[-0.02em] text-cream">Your mood note</h2>
                {myReady && <span className="badge badge-mint"><Check size={11} /> You’re ready</span>}
              </div>
              <p className="mb-3.5 text-[12.5px] leading-relaxed text-muted">Optional. Tell us what you feel like tonight. We read themes, topics (like Christmas or isekai), genre requests, a language request, a runtime limit and not-mainstream requests from it.</p>
              {myReady ? (
                <>
                  <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3.5">
                    {parsedMyMood.text ? (
                      <>
                        <p className="text-[13px] leading-relaxed text-cream/90">“{myDraft}”</p>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {parsedMyMood.tags.map((tag) => <span key={tag} className="badge badge-brand">{describeMood({ text: '', tags: [tag] })}</span>)}
                          {(parsedMyMood.requiredTopics || []).map((topic) => <span key={topic} className="badge badge-plum">{moodTopicLabel(topic)}</span>)}
                          {(parsedMyMood.requiredGenres || []).map((genre) => <span key={genre} className="badge badge-brand">{genre}</span>)}
                          {parsedMyMood.unpopular && <span className="badge badge-amber">Not mainstream</span>}
                          {parsedMyMood.nonEnglish && <span className="badge badge-amber">Non-English</span>}
                          {parsedMyMood.maxRuntime && <span className="badge badge-amber">Max {formatRuntime(parsedMyMood.maxRuntime)}</span>}
                        </div>
                      </>
                    ) : <p className="text-[12.5px] text-faint">No mood note. That is fine — swipes will guide the queue.</p>}
                  </div>
                  {!isSolo && (
                    <button type="button" onClick={() => void saveMood(false)} disabled={savingMood} className="btn btn-ghost btn-sm mt-3 !px-2">
                      <Pencil size={13} /> Edit my note (sets you back to not ready)
                    </button>
                  )}
                </>
              ) : (
                <>
                  <textarea className="field" value={myDraft} onChange={(e) => setDrafts((d) => ({ ...d, [user.id]: e.target.value.slice(0, 220) }))} placeholder="e.g. rom-com, cozy mystery or an isekai" aria-label="Your mood note" />
                  {parsedMyMood.text && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {parsedMyMood.tags.map((tag) => <span key={tag} className="badge badge-brand">{describeMood({ text: '', tags: [tag] })}</span>)}
                      {(parsedMyMood.requiredTopics || []).map((topic) => <span key={topic} className="badge badge-plum">{moodTopicLabel(topic)}</span>)}
                      {(parsedMyMood.requiredGenres || []).map((genre) => <span key={genre} className="badge badge-brand">{genre}</span>)}
                      {parsedMyMood.unpopular && <span className="badge badge-amber">Not mainstream</span>}
                      {parsedMyMood.nonEnglish && <span className="badge badge-amber">Non-English</span>}
                      {parsedMyMood.maxRuntime && <span className="badge badge-amber">Max {formatRuntime(parsedMyMood.maxRuntime)}</span>}
                    </div>
                  )}
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    {isSolo ? (
                      <button type="button" onClick={startSolo} disabled={starting} className="btn btn-primary flex-1">
                        {starting ? <Spinner className="h-4 w-4" /> : <Play size={16} />} Start swiping
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => void saveMood(true)} disabled={savingMood} className="btn btn-primary flex-1">
                          {savingMood ? <Spinner className="h-4 w-4" /> : <Check size={16} />} I’m ready
                        </button>
                        <button type="button" onClick={() => void saveMood(false)} disabled={savingMood} className="btn btn-secondary">
                          <Save size={15} /> Save note
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
              {isSolo && myReady && (
                <button type="button" onClick={startSolo} disabled={starting} className="btn btn-primary mt-4 w-full">
                  {starting ? <Spinner className="h-4 w-4" /> : <Play size={16} />} Start swiping
                </button>
              )}
              {!isSolo && myReady && !partnerParticipant?.ready && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-3 text-[12px] text-muted">
                  <Spinner className="h-4 w-4 text-brand" /> Waiting for {partnerName} to mark ready. {scheduledFuture ? 'The room opens at the scheduled time.' : 'The room starts automatically.'}
                </div>
              )}
              {!isSolo && myReady && partnerParticipant?.ready && scheduledFuture && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-3 text-[12px] text-muted">
                  <CalendarDays size={15} className="shrink-0 text-brand" /> Both of you are ready. The room opens at the scheduled time, or the host can start early.
                </div>
              )}
            </section>
          )}

          {isSameDevice && partnerId && (
            <section className="panel p-5 sm:p-6">
              <h2 className="font-display mb-1 text-[1.45rem] font-medium tracking-[-0.02em] text-cream">Mood notes</h2>
              <p className="mb-4 text-[12.5px] leading-relaxed text-muted">Both notes are optional. Each one adds themes and a runtime limit to tonight’s model.</p>
              <div className="space-y-4">
                {session.memberIds.map((uid) => {
                  const isMe = uid === user.id;
                  const name = isMe ? firstName : partnerName;
                  const draftText = drafts[uid] ?? session.participants?.[uid]?.mood?.text ?? '';
                  const parsed = parseMoodText(draftText);
                  return (
                    <div key={uid}>
                      <label htmlFor={`mood-${uid}`} className="mb-2 flex items-center gap-2 text-[12px] font-bold text-cream">
                        <Avatar name={isMe ? profile?.displayName || 'You' : partnerProfile?.displayName || 'Partner'} size="sm" /> {name}’s mood
                      </label>
                      <textarea id={`mood-${uid}`} className="field !min-h-[76px]" value={draftText} onChange={(e) => setDrafts((d) => ({ ...d, [uid]: e.target.value.slice(0, 220) }))} placeholder={isMe ? 'What do you feel like tonight?' : `What does ${name} feel like tonight?`} />
                      {parsed.text && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {parsed.tags.map((tag) => <span key={tag} className="badge badge-brand">{describeMood({ text: '', tags: [tag] })}</span>)}
                          {(parsed.requiredTopics || []).map((topic) => <span key={topic} className="badge badge-plum">{moodTopicLabel(topic)}</span>)}
                          {(parsed.requiredGenres || []).map((genre) => <span key={genre} className="badge badge-brand">{genre}</span>)}
                          {parsed.unpopular && <span className="badge badge-amber">Not mainstream</span>}
                          {parsed.nonEnglish && <span className="badge badge-amber">Non-English</span>}
                          {parsed.maxRuntime && <span className="badge badge-amber">Max {formatRuntime(parsed.maxRuntime)}</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <button type="button" onClick={startSameDevice} disabled={starting} className="btn btn-primary btn-lg mt-5 w-full">
                {starting ? <Spinner className="h-4 w-4" /> : <Play size={16} />} Start swiping together
              </button>
            </section>
          )}

          {!isSolo && (
            <section className="panel p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="eyebrow mb-1.5">Tonight’s setup</p>
                  <h2 className="font-display text-[1.3rem] font-medium tracking-[-0.02em] text-cream">Viewing preferences</h2>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-plum/15 text-plum"><SlidersHorizontal size={16} /></span>
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[12px]">
                <PrefLine label="Max runtime" value={formatRuntime(session.filters.maxRuntime)} />
                <PrefLine label="Content" value={CONTENT_LEVELS.find((c) => c.value === session.filters.content)?.label || 'Anything'} />
                <PrefLine label="Services" value={session.filters.services.length ? session.filters.services.join(', ') : 'Any service'} />
                <PrefLine label="Rewatches" value={session.filters.allowRewatches ? 'Allowed' : 'Skipped'} />
                <PrefLine label="Lean toward" value={session.filters.preferredGenres.length ? session.filters.preferredGenres.join(', ') : 'Open'} />
                <PrefLine label="Excluded" value={session.filters.excludedGenres.length ? session.filters.excludedGenres.join(', ') : 'Nothing'} />
              </div>
              <button type="button" onClick={() => { setPrefsDraft({ ...defaultFilters(), ...session.filters }); setPrefsOpen(true); }} className="btn btn-secondary btn-sm mt-4">
                <Pencil size={13} /> Edit for both of us
              </button>
            </section>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-faint">
        <Link to="/" className="link">Back to home</Link>
        <div className="flex flex-wrap items-center gap-3">
          {isHost && (
            <button type="button" onClick={() => setDeleteOpen(true)} className="btn btn-danger btn-sm">
              <Trash2 size={13} /> Delete room
            </button>
          )}
          <span className="inline-flex items-center gap-1.5"><HeartHandshake size={13} /> {isSolo ? 'Solo session' : `${firstName}${partnerName ? ` & ${partnerName}` : ''} · ${session.mode === 'same_device' ? 'same device' : 'two devices'}`}</span>
        </div>
      </div>

      <DeleteRoomDialog
        session={session}
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => navigate('/', { replace: true })}
      />

      <Modal open={prefsOpen} onClose={() => setPrefsOpen(false)} title="Tonight’s viewing preferences" eyebrow="Shared by both of you" wide>
        <div className="space-y-5">
          <div>
            <label htmlFor="prefs-max-runtime" className="mb-2 flex items-center justify-between text-[12px]"><span className="font-bold uppercase tracking-[0.1em] text-muted">Maximum runtime</span><span className="font-bold text-brand">{formatRuntime(prefsDraft.maxRuntime)}</span></label>
            <input id="prefs-max-runtime" type="range" min={75} max={240} step={5} value={prefsDraft.maxRuntime} onChange={(e) => setPrefsDraft((p) => ({ ...p, maxRuntime: Number(e.target.value) }))} className="w-full" aria-valuetext={formatRuntime(prefsDraft.maxRuntime)} />
          </div>
          <div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">Content comfort</p>
            <div className="flex flex-wrap gap-2">
              {CONTENT_LEVELS.map((level) => (
                <button key={level.value} type="button" onClick={() => setPrefsDraft((p) => ({ ...p, content: level.value }))} aria-pressed={prefsDraft.content === level.value} className={`chip chip-sm ${prefsDraft.content === level.value ? 'chip-active' : ''}`}>{level.label}</button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
            <div><p className="text-[13px] font-bold text-cream">Rewatches allowed</p><p className="mt-0.5 text-[11.5px] text-faint">Off skips titles either of you has watched or rated.</p></div>
            <button type="button" role="switch" aria-checked={prefsDraft.allowRewatches} onClick={() => setPrefsDraft((p) => ({ ...p, allowRewatches: !p.allowRewatches }))} className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${prefsDraft.allowRewatches ? 'border-brand bg-brand' : 'border-white/40 bg-white/[0.12]'}`} aria-label="Rewatches allowed">
              <span aria-hidden="true" className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white transition-all ${prefsDraft.allowRewatches ? 'left-[22px]' : 'left-[3px]'}`} />
            </button>
          </div>
          {prefsDraft.services.length > 0 && (
            <div>
              <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">Streaming services</p>
              <div className="flex flex-wrap gap-2">
                {prefsDraft.services.map((s) => (
                  <button key={s} type="button" onClick={() => setPrefsDraft((p) => ({ ...p, services: p.services.filter((x) => x !== s) }))} className="chip chip-sm chip-active" aria-label={`Remove ${s}`}>{s} <X size={12} aria-hidden="true" /></button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-faint">Tap a service to remove it. To add a different service, start a new night.</p>
            </div>
          )}
          <div>
            <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">Exclude genres</p>
            <div className="flex flex-wrap gap-2">
              {GENRES.map((g) => {
                const active = prefsDraft.excludedGenres.includes(g);
                return <button key={g} type="button" aria-pressed={active} onClick={() => setPrefsDraft((p) => ({ ...p, excludedGenres: active ? p.excludedGenres.filter((x) => x !== g) : [...p.excludedGenres, g], preferredGenres: active ? p.preferredGenres : p.preferredGenres.filter((x) => x !== g) }))} className={`chip chip-sm ${active ? '!border-danger/50 !bg-danger/15 !text-red-200' : ''}`}>{g}</button>;
              })}
            </div>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setPrefsOpen(false)} className="btn btn-ghost">Cancel</button>
            <button type="button" onClick={savePrefs} className="btn btn-primary"><Save size={15} /> Save preferences</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function PrefLine({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-faint">{label}</p>
      <p className="mt-0.5 leading-snug text-cream/85">{value}</p>
    </div>
  );
}
