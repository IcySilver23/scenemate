import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight, CalendarDays, Check, ChevronDown, Clock, Film, Globe2, HeartHandshake, SlidersHorizontal, Smartphone, Sparkles, Tv, UserRound, Users, Wand2, RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  CONTENT_LEVELS, DEFAULT_WEIGHTS, GENRES, LANGUAGES, MEDIA_KIND_OPTIONS, REGIONS, WEIGHT_LABELS, defaultFilters, kindLabel,
} from '../lib/constants';
import { formatRuntime, moodCueLabels, parseMoodText, moodTopicLabel } from '../lib/moodParser';
import { browserTimeZone, formatScheduledDate } from '../lib/schedule';
import { getLiveCandidates, getMovieById, getSeedMovies, getTvmazeShowCandidates } from '../lib/movieService';
import { useServiceOptions } from '../hooks/useMyServices';
import type { ContentLevel, EngineWeights, MediaKind, NightFilters, Provider, SessionMode } from '../types';
import { ErrorBanner, Spinner } from '../components/Ui';
import { MoviePoster } from '../components/MoviePoster';

const MODE_INFO: { id: SessionMode; title: string; text: string; icon: typeof Users }[] = [
  { id: 'couple', title: 'Two devices', text: 'Each of you swipes privately on your own phone or laptop, in sync.', icon: Users },
  { id: 'same_device', title: 'Same device', text: 'Pass one phone back and forth. Great for a night on the couch.', icon: Smartphone },
  { id: 'solo', title: 'Solo night', text: 'Just you tonight. SceneMate finds something for you to watch.', icon: UserRound },
];

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-4 text-left" aria-pressed={checked}>
      <span>
        <span className="block text-[13px] font-bold text-cream">{label}</span>
        {hint && <span className="mt-0.5 block text-[11.5px] leading-snug text-faint">{hint}</span>}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${checked ? 'border-brand bg-brand' : 'border-white/40 bg-white/[0.12]'}`}>
        <span className={`absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-[3px]'}`} />
      </span>
    </button>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-[12px] font-bold uppercase tracking-[0.1em] text-muted">{label}</span>
        {hint && <span className="text-right text-[11px] text-faint">{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function NightSetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profile, partner, region, setRegion, movieSource, createSession, updateSession, notify, backendMode } = useApp();

  const hasPartner = Boolean(partner);
  const initialSurprise = searchParams.get('surprise') === '1';
  const pinnedShowId = searchParams.get('show') || '';
  const pinnedRuntime = Number(searchParams.get('runtime')) || 0;
  const [mode, setMode] = useState<SessionMode>(partner ? (initialSurprise ? 'solo' : 'couple') : 'solo');
  const [filters, setFilters] = useState<NightFilters>(() => {
    const base = defaultFilters(pinnedShowId ? 'show' : 'movie');
    const maxRuntime = pinnedShowId && pinnedRuntime > 0 ? Math.min(240, Math.max(base.maxRuntime, pinnedRuntime)) : base.maxRuntime;
    return { ...base, maxRuntime, exploration: initialSurprise ? 0.48 : undefined };
  });
  const kind: MediaKind = filters.kind === 'show' ? 'show' : 'movie';
  const noun = kindLabel(kind);
  const nounPlural = kindLabel(kind, true);
  const [moodText, setMoodText] = useState('');
  const [scheduledLocal, setScheduledLocal] = useState('');
  const [surprise, setSurprise] = useState(initialSurprise);
  const { options: services, loading: providersLoading } = useServiceOptions(region, movieSource);
  const [showWeights, setShowWeights] = useState(false);
  const [weightsTouched, setWeightsTouched] = useState(false);
  const [weightsPct, setWeightsPct] = useState<EngineWeights>(() => {
    const base = (mode === 'solo' ? { session: 30, userA: 38, userB: 0, couple: 0, mood: 18, discovery: 14 } : Object.fromEntries(Object.entries(DEFAULT_WEIGHTS).map(([k, v]) => [k, Math.round(v * 100)]))) as unknown as EngineWeights;
    return { ...base };
  });
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [error, setError] = useState('');

  const parsedMood = useMemo(() => parseMoodText(moodText), [moodText]);
  const effectiveExcluded = useMemo(() => [...new Set([...filters.excludedGenres, ...(parseMoodText(moodText).excludedGenres || [])])], [filters.excludedGenres, moodText]);
  const effectiveMaxRuntime = Math.min(filters.maxRuntime, parsedMood.maxRuntime ?? Infinity);
  const effectiveLanguage = parsedMood.nonEnglish ? 'other' : filters.language;

  // Filter out selected services that do not exist in the newly chosen region.
  useEffect(() => {
    if (services.length) setFilters((prev) => ({ ...prev, services: prev.services.filter((s) => services.includes(s)) }));
  }, [services]);

  function changeKind(next: MediaKind) {
    setFilters((prev) => ({
      ...prev,
      kind: next,
      maxRuntime: next === 'show' ? 90 : 180,
    }));
  }

  function setModeSafe(next: SessionMode) {
    if (next === 'same_device' && !partner) {
      setError('Connect your partner first to use Same device. Choose Two devices to send a room link, or start a solo night.');
      return;
    }
    setError('');
    setMode(next);
    if (!weightsTouched) {
      setWeightsPct(next === 'solo'
        ? { session: 30, userA: 38, userB: 0, couple: 0, mood: 18, discovery: 14 }
        : { session: 30, userA: 20, userB: 20, couple: 15, mood: 10, discovery: 5 });
    }
  }

  function patch(changes: Partial<NightFilters>) {
    setFilters((prev) => ({ ...prev, ...changes }));
  }

  function toggleService(name: string) {
    patch({ services: filters.services.includes(name) ? filters.services.filter((s) => s !== name) : [...filters.services, name] });
  }

  function togglePreferred(genre: string) {
    patch({
      preferredGenres: filters.preferredGenres.includes(genre) ? filters.preferredGenres.filter((g) => g !== genre) : [...filters.preferredGenres, genre],
      excludedGenres: filters.excludedGenres.filter((g) => g !== genre),
    });
  }

  function toggleExcluded(genre: string) {
    patch({
      excludedGenres: filters.excludedGenres.includes(genre) ? filters.excludedGenres.filter((g) => g !== genre) : [...filters.excludedGenres, genre],
      preferredGenres: filters.preferredGenres.filter((g) => g !== genre),
    });
  }

  function resetWeights() {
    setWeightsTouched(false);
    setWeightsPct(mode === 'solo'
      ? { session: 30, userA: 38, userB: 0, couple: 0, mood: 18, discovery: 14 }
      : { session: 30, userA: 20, userB: 20, couple: 15, mood: 10, discovery: 5 });
  }

  const weightsTotal = Object.values(weightsPct).reduce((a, b) => a + b, 0);
  const weightKeys = mode === 'solo' ? (['session', 'userA', 'mood', 'discovery'] as (keyof EngineWeights)[]) : (Object.keys(WEIGHT_LABELS) as (keyof EngineWeights)[]);

  async function handleStart() {
    setError('');
    if (kind === 'movie' && effectiveMaxRuntime < 60) {
      setError('That runtime limit is very short. Give us at least 60 minutes so we can find a film.');
      return;
    }
    if (mode === 'same_device' && !partner) {
      setError('Connect your partner first to use Same device. Choose Two devices to send a room link, or start a solo night.');
      return;
    }
    let scheduledFor: string | undefined;
    if (mode !== 'solo' && scheduledLocal) {
      const when = new Date(scheduledLocal);
      if (Number.isNaN(when.getTime())) {
        setError('Pick a valid date and time for the scheduled night.');
        return;
      }
      if (when.getTime() <= Date.now() + 60_000) {
        setError('Pick a date and time at least a minute in the future.');
        return;
      }
      scheduledFor = when.toISOString();
    }
    setBusy(true);
    setBusyLabel(movieSource === 'live' ? `Curating tonight’s ${nounPlural} from TMDB…` : 'Setting up your room…');
    try {
      const effectiveFilters: NightFilters = {
        ...filters,
        maxRuntime: effectiveMaxRuntime,
        excludedGenres: effectiveExcluded,
        language: effectiveLanguage,
        exploration: surprise ? 0.48 : filters.exploration,
      };
      let catalog;
      if (movieSource === 'live') {
        catalog = await getLiveCandidates(effectiveFilters, region, surprise, parsedMood);
        if (!catalog.length) {
          throw new Error(`No ${nounPlural} matched these filters. Try a longer runtime, fewer excluded genres or another streaming service.`);
        }
        if (pinnedShowId && kind === 'show' && !catalog.some((movie) => movie.id === pinnedShowId)) {
          try {
            const pinned = await getMovieById(pinnedShowId, movieSource, region);
            catalog = [pinned, ...catalog];
          } catch { /* Keep the normal candidate pool when the pinned show cannot load. */ }
        }
        if (catalog.length < 8) {
          notify(`Only a few ${nounPlural} match these filters, so picks may be less varied. Loosen a filter if you want more choice.`, 'info');
        }
      } else if (kind === 'show') {
        setBusyLabel('Curating tonight’s shows from TVMaze…');
        try {
          catalog = await getTvmazeShowCandidates(effectiveFilters, region, surprise, pinnedShowId, parsedMood);
        } catch {
          // Offline fallback: keep the bundled picks usable when the full TVMaze index cannot load.
          catalog = undefined;
          notify('The full TVMaze show catalog could not load. Using the bundled show picks.', 'info');
        }
        if (catalog && !catalog.length) {
          throw new Error(`No ${nounPlural} matched these filters. Try a longer episode length, fewer excluded genres or another streaming service.`);
        }
        if (catalog && catalog.length < 8) {
          notify(`Only a few ${nounPlural} match these filters, so picks may be less varied. Loosen a filter if you want more choice.`, 'info');
        }
      }
      setBusyLabel('Creating your room…');
      const customWeights = weightsTouched
        ? { ...Object.fromEntries(Object.entries(weightsPct).map(([k, v]) => [k, v / 100])) } as Partial<EngineWeights>
        : undefined;
      let session = await createSession({
        mode,
        filters: effectiveFilters,
        mood: parsedMood,
        catalog,
        weights: customWeights,
        surprise,
        scheduledFor,
      });
      if (mode === 'solo') {
        session = await updateSession(session.id, { status: 'swiping' });
        navigate(`/night/${session.id}/swipe`, { replace: false });
      } else {
        navigate(`/night/${session.id}/lobby`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not start the ${kind} night.`);
    } finally {
      setBusy(false);
    }
  }

  if (!profile) return null;
  const firstName = profile.displayName.split(' ')[0];
  const partnerName = partner?.displayName.split(' ')[0];

  return (
    <div className="mx-auto w-full max-w-[1140px] px-4 pb-36 pt-6 sm:px-6 sm:pt-9 lg:pb-16">
      <div className="mb-7 max-w-[680px]">
        <p className="eyebrow mb-2">{kind === 'show' ? 'Show night setup' : 'Movie night setup'}</p>
        <h1 className="font-display text-balance text-[2.2rem] font-medium leading-[1.03] tracking-[-0.03em] text-cream sm:text-[2.8rem]">Set the scene for tonight.</h1>
        <p className="mt-3 text-[0.94rem] leading-relaxed text-muted">Tell us who is watching, how much time you have and what kind of night it is. You can leave anything blank — the engine fills the gaps as you swipe.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* Kind */}
          <section className="panel p-5">
            <h2 className="font-display mb-1 text-[1.35rem] font-medium tracking-[-0.02em] text-cream">What are we picking?</h2>
            <p className="mb-4 text-[12.5px] leading-relaxed text-muted">Pick a movie for tonight, or a show to binge. Swiping, rating and history work the same way for both.</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {MEDIA_KIND_OPTIONS.map((info) => {
                const active = kind === info.id;
                const Icon = info.id === 'show' ? Tv : Film;
                return (
                  <button
                    key={info.id}
                    type="button"
                    onClick={() => changeKind(info.id)}
                    className={`relative rounded-2xl border p-3.5 text-left transition-colors ${active ? 'border-brand/60 bg-brand/[0.09]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`}
                    aria-pressed={active}
                  >
                    <span className={`mb-3 flex h-8 w-8 items-center justify-center rounded-full ${active ? 'bg-brand text-[#19090f]' : 'bg-white/[0.06] text-muted'}`}><Icon size={16} /></span>
                    <span className="block text-[13px] font-bold text-cream">{info.label}</span>
                    <span className="mt-1 block text-[11.5px] leading-snug text-faint">{info.hint}</span>
                    {active && <span className="absolute right-3 top-3 flex h-4 w-4 items-center justify-center rounded-full bg-brand text-[#19090f]"><Check size={10} strokeWidth={3.5} /></span>}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Mode */}
          <section className="panel p-5">
            <h2 className="font-display mb-1 text-[1.35rem] font-medium tracking-[-0.02em] text-cream">Who is watching?</h2>
            <p className="mb-4 text-[12.5px] leading-relaxed text-muted">
              {partner ? `You are connected with ${partner.displayName}.` : 'You do not have a partner connected yet. Choose Two devices to create a room and invite them with a link, or start a solo night.'}
            </p>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {MODE_INFO.map((info) => {
                const Icon = info.icon;
                const disabled = info.id === 'same_device' && !partner;
                const active = mode === info.id;
                return (
                  <button
                    key={info.id}
                    type="button"
                    onClick={() => setModeSafe(info.id)}
                    className={`relative rounded-2xl border p-3.5 text-left transition-colors ${active ? 'border-brand/60 bg-brand/[0.09]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'} ${disabled ? 'opacity-45' : ''}`}
                    aria-pressed={active}
                  >
                    <span className={`mb-3 flex h-8 w-8 items-center justify-center rounded-full ${active ? 'bg-brand text-[#19090f]' : 'bg-white/[0.06] text-muted'}`}><Icon size={16} /></span>
                    <span className="block text-[13px] font-bold text-cream">{info.title}</span>
                    <span className="mt-1 block text-[11.5px] leading-snug text-faint">{info.text}</span>
                    {active && <span className="absolute right-3 top-3 flex h-4 w-4 items-center justify-center rounded-full bg-brand text-[#19090f]"><Check size={10} strokeWidth={3.5} /></span>}
                  </button>
                );
              })}
            </div>
            {!partner && (
              <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                <HeartHandshake size={14} className="text-brand" /> Choose Two devices to create a room, then share the link. Your partner can create an account and join you. <Link to="/couple" className="link">Connect with a code</Link> instead.
              </p>
            )}
          </section>

          {/* Schedule */}
          {mode !== 'solo' && (
            <section className="panel p-5">
              <div className="mb-1 flex items-center gap-2">
                <h2 className="font-display text-[1.35rem] font-medium tracking-[-0.02em] text-cream">Schedule for later</h2>
                <span className="badge badge-plum">Optional</span>
              </div>
              <p className="mb-3.5 text-[12.5px] leading-relaxed text-muted">Pick a local date and time, or leave this empty to open the room now. Each of you will see the night in your own time zone.</p>
              <label htmlFor="night-schedule" className="field-label">Date and time</label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="night-schedule"
                  type="datetime-local"
                  className="field max-w-[270px]"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  aria-label="Scheduled date and time"
                />
                {scheduledLocal && (
                  <button type="button" onClick={() => setScheduledLocal('')} className="btn btn-ghost btn-sm">Clear</button>
                )}
              </div>
              {scheduledLocal && !Number.isNaN(new Date(scheduledLocal).getTime()) && (
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-faint">
                  <CalendarDays size={12} /> Your time: {formatScheduledDate(new Date(scheduledLocal).toISOString(), browserTimeZone())}
                </p>
              )}
            </section>
          )}

          {/* Mood */}
          <section className="panel p-5">
            <div className="mb-1 flex items-center gap-2">
              <h2 className="font-display text-[1.35rem] font-medium tracking-[-0.02em] text-cream">Tonight’s mood</h2>
              <span className="badge badge-plum">Optional</span>
            </div>
            <p className="mb-3.5 text-[12.5px] leading-relaxed text-muted">Describe what you feel like in your own words. We turn it into themes, topics (like Christmas, rom-com or isekai), genre requests, a language request, a runtime cap and genre limits for this night only.</p>
            <textarea
              className="field"
              value={moodText}
              onChange={(e) => setMoodText(e.target.value.slice(0, 260))}
              placeholder="e.g. christmas movies that aren’t popular but just as good, or an isekai"
              aria-label="Describe tonight's mood"
            />
            {parsedMood.text && (
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                {parsedMood.tags.map((tag) => <span key={tag} className="badge badge-brand !px-2.5 !py-1.5 !text-[11px]">{moodCueLabels({ text: '', tags: [tag] })[0]}</span>)}
                {(parsedMood.requiredTopics || []).map((topic) => <span key={topic} className="badge badge-plum !px-2.5 !py-1.5 !text-[11px]">{moodTopicLabel(topic)}</span>)}
                {(parsedMood.requiredGenres || []).map((genre) => <span key={genre} className="badge badge-brand !px-2.5 !py-1.5 !text-[11px]">{genre}</span>)}
                {parsedMood.unpopular && <span className="badge badge-amber !px-2.5 !py-1.5 !text-[11px]">Not mainstream</span>}
                {parsedMood.nonEnglish && <span className="badge badge-amber !px-2.5 !py-1.5 !text-[11px]">Non-English</span>}
                {parsedMood.maxRuntime && <span className="badge badge-amber !px-2.5 !py-1.5 !text-[11px]"><Clock size={11} /> Max {formatRuntime(parsedMood.maxRuntime)}</span>}
                {(parsedMood.excludedGenres || []).map((g) => <span key={g} className="badge !bg-danger/15 !px-2.5 !py-1.5 !text-[11px] !text-red-200">No {g}</span>)}
                {moodCueLabels(parsedMood).length === 0 && !parsedMood.maxRuntime && !(parsedMood.excludedGenres || []).length && <span className="text-[11.5px] text-faint">We could not read a clear mood cue yet. Try “christmas movies”, “an isekai”, “funny”, “slow burn” or “under 100 minutes”.</span>}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {["christmas movies that aren't popular but just as good", 'an isekai', 'a rom-com', 'cozy mystery', 'teen horror', 'animated family', 'documentary crime', 'non-English picks'].map((example) => (
                <button key={example} type="button" onClick={() => setMoodText(example)} className="chip chip-sm !border-dashed">{example}</button>
              ))}
            </div>
            <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
              <Toggle
                checked={surprise}
                onChange={(v) => { setSurprise(v); patch({ exploration: v ? 0.48 : undefined }); }}
                label="Surprise me mode"
                hint="Shakes up the queue with more discovery and unexpected picks. Filters still apply."
              />
            </div>
          </section>

          {/* Time & content */}
          <section className="panel p-5">
            <h2 className="font-display mb-4 text-[1.35rem] font-medium tracking-[-0.02em] text-cream">Time and comfort</h2>
            <div className="space-y-6">
              <Field
                label={kind === 'show' ? 'Max episode length' : 'Maximum runtime'}
                hint={parsedMood.maxRuntime && parsedMood.maxRuntime < filters.maxRuntime ? `${formatRuntime(effectiveMaxRuntime)} tonight (from your mood note)` : formatRuntime(filters.maxRuntime)}
              >
                <input
                  type="range"
                  min={kind === 'show' ? 20 : 75}
                  max={240}
                  step={5}
                  value={filters.maxRuntime}
                  onChange={(e) => patch({ maxRuntime: Number(e.target.value) })}
                  className="w-full"
                  aria-label={kind === 'show' ? 'Max episode length' : 'Maximum runtime'}
                  aria-valuetext={formatRuntime(effectiveMaxRuntime)}
                />
                <div className="mt-1 flex justify-between text-[10px] text-faint">
                  {(kind === 'show' ? [20, 30, 45, 60, 90, 120, 240] : [75, 90, 120, 150, 180, 240]).map((mark) => <span key={mark}>{mark}m</span>)}
                </div>
              </Field>

              <Field label="Content comfort">
                <div className="grid gap-2 sm:grid-cols-3">
                  {CONTENT_LEVELS.map((level) => {
                    const active = filters.content === level.value;
                    return (
                      <button key={level.value} type="button" onClick={() => patch({ content: level.value as ContentLevel })} className={`rounded-2xl border p-3 text-left transition-colors ${active ? 'border-plum/60 bg-plum/[0.12]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`} aria-pressed={active}>
                        <span className="block text-[12.5px] font-bold text-cream">{level.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-faint">{level.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Released from">
                  <input type="number" className="field" min={1920} max={filters.yearTo} value={filters.yearFrom} onChange={(e) => patch({ yearFrom: Math.max(1920, Math.min(filters.yearTo, Number(e.target.value) || 1920)) })} aria-label="Earliest release year" />
                </Field>
                <Field label="Released up to">
                  <input type="number" className="field" min={filters.yearFrom} max={new Date().getFullYear() + 3} value={filters.yearTo} onChange={(e) => patch({ yearTo: Math.min(new Date().getFullYear() + 3, Math.max(filters.yearFrom, Number(e.target.value) || new Date().getFullYear())) })} aria-label="Latest release year" />
                </Field>
              </div>

              <div>
                <div className="mb-2.5 flex items-center justify-between gap-3">
                  <span className="text-[12px] font-bold uppercase tracking-[0.1em] text-muted">Streaming region</span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-faint"><Globe2 size={12} /> Availability changes by country</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {REGIONS.map((r) => (
                    <button key={r.code} type="button" onClick={() => void setRegion(r.code)} className={`chip chip-sm ${region === r.code ? 'chip-active' : ''}`} aria-pressed={region === r.code}>{r.label}</button>
                  ))}
                </div>
                {movieSource === 'demo' && <p className="mt-2 text-[11px] leading-relaxed text-faint">Demo mode uses representative sample providers per region. Live TMDB data gives exact regional availability.</p>}
              </div>

              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5">
                <Toggle checked={filters.allowRewatches} onChange={(v) => patch({ allowRewatches: v })} label="Rewatches are allowed" hint={`Off means we skip ${nounPlural} either of you has already watched or rated.`} />
              </div>
            </div>
          </section>

          {/* Services */}
          <section className="panel p-5">
            <div className="mb-1 flex items-center gap-2">
              <h2 className="font-display text-[1.35rem] font-medium tracking-[-0.02em] text-cream">Streaming services</h2>
              <span className="badge badge-plum">Optional</span>
            </div>
            <p className="mb-3.5 text-[12.5px] leading-relaxed text-muted">Pick only the services you actually have in {REGIONS.find((r) => r.code === region)?.label || region}. Leave empty to search every service. This is a hard filter.</p>
            {providersLoading ? (
              <div className="flex items-center gap-2 py-3 text-[12px] text-faint"><Spinner className="h-4 w-4" /> Loading services for your region…</div>
            ) : services.length === 0 ? (
              <div className="notice">No streaming list is available right now. Leave this empty and the engine will not filter by service.</div>
            ) : (
              <>
                <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto pr-1">
                  {services.map((name) => {
                    const active = filters.services.includes(name);
                    return (
                      <button key={name} type="button" onClick={() => toggleService(name)} className={`chip chip-sm ${active ? 'chip-active' : ''}`} aria-pressed={active}>
                        {active && <Check size={12} />} {name}
                      </button>
                    );
                  })}
                </div>
                {filters.services.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px] text-muted">
                    <span>Only {nounPlural} on <strong className="text-cream">{filters.services.join(' or ')}</strong>.</span>
                    <button type="button" onClick={() => patch({ services: [] })} className="link">Clear</button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Genres */}
          <section className="panel p-5">
            <h2 className="font-display mb-1 text-[1.35rem] font-medium tracking-[-0.02em] text-cream">Genres for tonight</h2>
            <p className="mb-4 text-[12.5px] leading-relaxed text-muted">Lean toward a few genres, or rule some out completely. Roulette is fine too — swipes will steer the queue.</p>
            <div className="space-y-5">
              <Field label="Lean toward" hint={`${filters.preferredGenres.length} selected · soft preference`}>
                <div className="flex flex-wrap gap-2">
                  {GENRES.map((genre) => {
                    const active = filters.preferredGenres.includes(genre);
                    return (
                      <button key={genre} type="button" onClick={() => togglePreferred(genre)} className={`chip chip-sm ${active ? 'chip-active' : ''}`} aria-pressed={active}>{active && <Check size={12} />} {genre}</button>
                    );
                  })}
                </div>
              </Field>
              <Field label="Exclude completely" hint={`${effectiveExcluded.length} excluded · hard filter`}>
                <div className="flex flex-wrap gap-2">
                  {GENRES.map((genre) => {
                    const active = effectiveExcluded.includes(genre);
                    const fromMood = !filters.excludedGenres.includes(genre) && (parsedMood.excludedGenres || []).includes(genre);
                    return (
                      <button key={genre} type="button" onClick={() => toggleExcluded(genre)} disabled={fromMood} className={`chip chip-sm ${active ? '!border-danger/50 !bg-danger/15 !text-red-200' : ''} ${fromMood ? 'opacity-70' : ''}`} aria-pressed={active} title={fromMood ? 'Excluded by your mood note' : undefined}>
                        {active && <Check size={12} />} {genre}
                      </button>
                    );
                  })}
                </div>
              </Field>
              <div>
                <div className="mb-2.5 text-[12px] font-bold uppercase tracking-[0.1em] text-muted">Language</div>
                <div className="flex flex-wrap gap-2">
                  {[{ code: 'any', label: 'Any language' }, ...LANGUAGES].map((lang) => {
                    const active = effectiveLanguage === lang.code;
                    return (
                      <button key={lang.code} type="button" onClick={() => patch({ language: lang.code })} className={`chip chip-sm ${active ? 'chip-active' : ''}`} aria-pressed={active}>{lang.label}</button>
                    );
                  })}
                </div>
                {parsedMood.nonEnglish && <p className="mt-2 text-[11px] text-amber">Non-English only tonight (from your mood note).</p>}
              </div>
            </div>
          </section>

          {/* Engine tuning */}
          <section className="panel overflow-hidden">
            <button type="button" onClick={() => setShowWeights((v) => !v)} className="flex w-full items-center justify-between gap-4 p-5 text-left" aria-expanded={showWeights}>
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-plum/15 text-plum"><SlidersHorizontal size={17} /></span>
                <span>
                  <span className="block font-display text-[1.3rem] font-medium tracking-[-0.02em] text-cream">Tune the recommendation engine</span>
                  <span className="mt-0.5 block text-[12px] text-muted">Default weights: 30% tonight’s swipes · 20% + 20% each taste · 15% shared history · 10% mood · 5% discovery</span>
                </span>
              </span>
              <ChevronDown size={18} className={`shrink-0 text-faint transition-transform ${showWeights ? 'rotate-180' : ''}`} />
            </button>
            {showWeights && (
              <div className="border-t border-white/[0.06] p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[12px] leading-relaxed text-muted">Weights are normalised automatically, so only their ratio matters. {weightsTouched ? 'Custom weights apply to this night only.' : 'Using recommended defaults.'}</p>
                  <button type="button" onClick={resetWeights} className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-muted hover:text-cream"><RotateCcw size={12} /> Reset</button>
                </div>
                <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  {weightKeys.map((key) => (
                    <div key={key}>
                      <div className="mb-1.5 flex items-center justify-between text-[12px]">
                        <span className="font-bold text-cream">{key === 'userA' ? `${firstName}’s taste` : key === 'userB' ? `${partnerName || 'Partner'}’s taste` : WEIGHT_LABELS[key]}</span>
                        <span className="font-bold text-brand">{weightsTotal > 0 ? Math.round((weightsPct[key] / weightsTotal) * 100) : 0}% <span className="font-medium text-faint">({weightsPct[key]})</span></span>
                      </div>
                      <input
                        type="range" min={0} max={50} step={5} value={weightsPct[key]}
                        onChange={(e) => { setWeightsTouched(true); setWeightsPct((prev) => ({ ...prev, [key]: Number(e.target.value) })); }}
                        className="w-full" aria-label={`${WEIGHT_LABELS[key]} weight`}
                        aria-valuetext={`${weightsPct[key]} percent`}
                      />
                    </div>
                  ))}
                </div>
                {mode === 'solo' && <p className="mt-4 text-[11.5px] leading-relaxed text-faint">Solo nights do not use the second partner or shared-history weights. Their handles are hidden until you plan a night for two.</p>}
              </div>
            )}
          </section>
        </div>

        {/* Summary sidebar */}
        <aside className="hidden lg:sticky lg:top-6 lg:block">
          <div className="panel overflow-hidden">
            <div className="relative h-[168px] overflow-hidden bg-surface-2">
              {(() => {
                const movie = getSeedMovies().find((m) => m.backdropPath);
                return movie ? (
                  <>
                    <img src={`https://image.tmdb.org/t/p/w780${movie.backdropPath}`} alt="" className="h-full w-full object-cover opacity-55" loading="lazy" decoding="async" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#14141b] via-[#14141b]/50 to-transparent" />
                  </>
                ) : null;
              })()}
              <div className="absolute inset-x-4 bottom-4">
                <p className="eyebrow mb-1">Your night</p>
                <p className="font-display text-[1.7rem] font-medium leading-none tracking-[-0.025em] text-cream">{mode === 'solo' ? 'Solo night' : partner ? `${firstName} & ${partnerName}` : kind === 'show' ? 'Show night' : 'Movie night'}</p>
              </div>
            </div>
            <div className="space-y-3 p-5 text-[12.5px]">
              <SummaryRow icon={<Film size={14} />} label="Picking" value={kind === 'show' ? 'Shows' : 'Movies'} />
              <SummaryRow icon={<Film size={14} />} label="Mode" value={MODE_INFO.find((m) => m.id === mode)?.title || ''} />
              <SummaryRow icon={<Clock size={14} />} label={kind === 'show' ? 'Episode cap' : 'Runtime cap'} value={formatRuntime(effectiveMaxRuntime)} />
              {mode !== 'solo' && scheduledLocal && !Number.isNaN(new Date(scheduledLocal).getTime()) && (
                <SummaryRow icon={<CalendarDays size={14} />} label="Scheduled" value={formatScheduledDate(new Date(scheduledLocal).toISOString(), browserTimeZone())} />
              )}
              <SummaryRow icon={<Sparkles size={14} />} label="Mood" value={moodCueLabels(parsedMood).length ? moodCueLabels(parsedMood).slice(0, 4).join(' · ') : 'Open'} />
              <SummaryRow icon={<Wand2 size={14} />} label="Discovery" value={surprise ? 'Surprise me' : weightsTouched ? 'Custom weights' : 'Balanced'} />
              <SummaryRow icon={<Globe2 size={14} />} label="Services" value={filters.services.length ? filters.services.join(', ') : 'Any service'} />
              <SummaryRow icon={<HeartHandshake size={14} />} label="Excluded" value={effectiveExcluded.length ? effectiveExcluded.join(', ') : 'Nothing'} />
              <SummaryRow icon={<Check size={14} />} label="Rewatches" value={filters.allowRewatches ? 'Allowed' : 'Skipped'} />
            </div>
            <div className="border-t border-white/[0.06] p-5 pt-4">
              {error && <div className="mb-3"><ErrorBanner message={error} /></div>}
              <button type="button" onClick={handleStart} disabled={busy} className="btn btn-primary btn-lg btn-block">
                {busy ? <Spinner className="h-4 w-4" /> : mode === 'solo' ? <Sparkles size={17} /> : <Users size={17} />}
                {busy ? 'Preparing…' : mode === 'solo' ? 'Start solo night' : kind === 'show' ? 'Create show night room' : 'Create movie night room'}
              </button>
              {busy && <p className="mt-2.5 text-center text-[11px] text-muted">{busyLabel}</p>}
              {!busy && <p className="mt-2.5 text-center text-[11px] leading-relaxed text-faint">{mode === 'solo' ? 'You will go straight to swiping.' : 'You will get a room code and partner link on the next screen.'}</p>}
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile start bar */}
      <div className="glass safe-bottom fixed inset-x-0 bottom-0 z-40 px-4 pt-3 lg:hidden">
        <div className="mx-auto flex max-w-[680px] items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] font-bold text-cream">{MODE_INFO.find((m) => m.id === mode)?.title} · {formatRuntime(effectiveMaxRuntime)}</p>
            <p className="truncate text-[11px] text-faint">{moodCueLabels(parsedMood).length ? moodCueLabels(parsedMood).slice(0, 3).join(' · ') : filters.services.length ? filters.services.join(', ') : 'Any service'}</p>
          </div>
          <button type="button" onClick={handleStart} disabled={busy} className="btn btn-primary shrink-0">
            {busy ? <Spinner className="h-4 w-4" /> : <Sparkles size={16} />} {busy ? 'Preparing…' : mode === 'solo' ? 'Start night' : 'Create room'}
          </button>
        </div>
        {error && <p className="mx-auto mt-2 max-w-[680px] pb-1 text-center text-[11.5px] leading-snug text-red-300">{error}</p>}
      </div>
    </div>
  );
}

function SummaryRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="inline-flex shrink-0 items-center gap-2 text-faint">{icon}<span>{label}</span></span>
      <span className="text-right font-semibold leading-snug text-cream/90">{value}</span>
    </div>
  );
}
