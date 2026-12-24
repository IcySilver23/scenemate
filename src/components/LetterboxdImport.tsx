import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, RotateCcw, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ErrorBanner, Modal, Spinner } from './Ui';
import type { Movie, TasteProfile } from '../types';
import { searchMovieCandidates } from '../lib/movieService';
import { createImportSearcher } from '../lib/importSearch';
import { formatShortDate } from '../lib/format';
import {
  buildImportedTaste, clearUndoSnapshot, evaluateFilmMatch, hasMissingLetterboxdReviews, loadUndoSnapshot, mergeCandidates, parseLetterboxdFiles, readLetterboxdZipFile,
  saveUndoSnapshot, shouldRetryWithoutYear,
  type FilmMatch, type ImportSummary, type LetterboxdFilm, type ParsedLetterboxd, type UndoSnapshot,
} from '../lib/letterboxd';

interface LetterboxdImportProps {
  taste: TasteProfile;
  onApply: (nextTaste: TasteProfile, previousTaste: TasteProfile) => Promise<void> | void;
  onRestore: (taste: TasteProfile) => Promise<void> | void;
  /** Save a 24-hour undo snapshot in this browser. Off for Onboarding (undo stays on the page). */
  persistUndo?: boolean;
  className?: string;
}

type Busy = '' | 'reading' | 'matching' | 'applying' | 'undo';

export function LetterboxdImport({ taste, onApply, onRestore, persistUndo = false, className = '' }: LetterboxdImportProps) {
  const { user, movieSource, region, rememberMovie, notify } = useApp();
  const userId = user?.id;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Busy>('');
  const [error, setError] = useState('');
  const [parsed, setParsed] = useState<ParsedLetterboxd | null>(null);
  const [matches, setMatches] = useState<FilmMatch[] | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [overwrite, setOverwrite] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failedFilms, setFailedFilms] = useState<LetterboxdFilm[]>([]);
  const [retryNote, setRetryNote] = useState('');
  const [applied, setApplied] = useState<ImportSummary | null>(null);
  const [undoSnap, setUndoSnap] = useState<UndoSnapshot | null>(() => (persistUndo ? loadUndoSnapshot(userId) : null));
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (persistUndo) setUndoSnap(loadUndoSnapshot(userId));
  }, [persistUndo, userId]);

  function resetImport() {
    setError('');
    setParsed(null);
    setMatches(null);
    setChoices({});
    setProgress(null);
    setFailedFilms([]);
    setRetryNote('');
    setApplied(null);
    setMode('merge');
    setOverwrite(false);
  }

  function closeModal() {
    if (busy === 'applying' || busy === 'undo') return;
    setOpen(false);
  }

  async function handleFile(file: File) {
    if (busy) return;
    resetImport();
    if (file.size > 60 * 1024 * 1024) {
      setError('This ZIP is larger than 60 MB. Export a smaller Letterboxd data file and try again.');
      return;
    }
    setBusy('reading');
    try {
      const files = await readLetterboxdZipFile(file);
      const data = parseLetterboxdFiles(files);
      if (!data.films.length) throw new Error('No films were found in this export.');
      if (!alive.current) return;
      setParsed(data);
      setBusy('matching');
      const total = data.films.length;
      setProgress({ done: 0, total });
      const results: (FilmMatch | undefined)[] = new Array(total);
      const failed: LetterboxdFilm[] = [];
      let index = 0;
      let done = 0;
      const searchFilm = createImportSearcher({
        search: (query, year) => searchMovieCandidates(query, movieSource, region, year),
        onRetry: ({ waitMs, message }) => {
          if (!alive.current) return;
          const seconds = Math.max(1, Math.ceil(waitMs / 1000));
          setRetryNote(`${message} Waiting about ${seconds} s before retrying.`);
        },
      });
      const runner = async () => {
        while (alive.current && index < total) {
          const i = index;
          index += 1;
          const film = data.films[i];
          let candidates: Movie[] = [];
          try {
            if (film.year) {
              candidates = await searchFilm(film.name, film.year);
              // TMDB can return unrelated titles for a year-filtered search (for example
              // apostrophes collapse to the same letters). Retry without the year
              // unless the year search already gave a confident match.
              if (shouldRetryWithoutYear(film, candidates)) {
                try {
                  const broad = await searchFilm(film.name);
                  candidates = mergeCandidates(candidates, broad);
                } catch {
                  // Keep the year results so the film can still match or show as a choice.
                }
              }
            } else {
              candidates = await searchFilm(film.name);
            }
          } catch {
            // The movie service still did not answer after retries. Keep the film out of
            // the "not found" list so a busy service does not look like missing movies.
            failed.push(film);
            done += 1;
            if (alive.current) setProgress({ done, total });
            continue;
          }
          results[i] = evaluateFilmMatch(film, candidates);
          done += 1;
          if (alive.current) setProgress({ done, total });
        }
      };
      await Promise.all(Array.from({ length: Math.min(5, total) }, () => runner()));
      if (!alive.current) return;
      setMatches(results.filter((item): item is FilmMatch => Boolean(item)));
      setFailedFilms([...failed]);
      setRetryNote('');
      setProgress({ done: total, total });
      setBusy('');
    } catch (e) {
      if (!alive.current) return;
      setBusy('');
      setError(e instanceof Error ? e.message : 'Could not read this ZIP file.');
    }
  }

  const selectedMovies = useMemo(() => {
    const out: Record<string, Movie> = {};
    for (const match of matches || []) {
      if (match.status === 'matched' && match.movie) {
        out[match.film.key] = match.movie;
      } else if (match.status === 'ambiguous') {
        const picked = match.candidates.find((m) => m.id === choices[match.film.key]);
        if (picked) out[match.film.key] = picked;
      }
    }
    return out;
  }, [matches, choices]);

  const preview = useMemo(() => {
    if (!parsed || !matches) return null;
    return buildImportedTaste(taste, parsed, selectedMovies, { mode, overwriteRatings: overwrite });
  }, [parsed, matches, selectedMovies, taste, mode, overwrite]);

  const ambiguous = useMemo(() => (matches || []).filter((m) => m.status === 'ambiguous'), [matches]);
  const unmatched = useMemo(() => (matches || []).filter((m) => m.status === 'unmatched'), [matches]);
  const chosenCount = useMemo(() => ambiguous.filter((m) => Boolean(choices[m.film.key])).length, [ambiguous, choices]);
  const canApply = Boolean(preview && preview.summary.matchedFilms > 0 && busy === '');

  async function handleApply() {
    if (!parsed || !preview || busy !== '') return;
    setBusy('applying');
    setError('');
    try {
      const previousTaste = taste;
      await onApply(preview.taste, previousTaste);
      Object.values(selectedMovies).forEach((movie) => rememberMovie(movie));
      const snapshot = persistUndo
        ? saveUndoSnapshot(userId, previousTaste)
        : { taste: previousTaste, importedAt: new Date().toISOString(), expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
      setUndoSnap(snapshot);
      setApplied(preview.summary);
      notify(`Letterboxd import applied: ${preview.summary.ratingsApplied} rating${preview.summary.ratingsApplied === 1 ? '' : 's'} added.`, 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not apply the import.');
    } finally {
      setBusy('');
    }
  }

  async function handleUndo() {
    if (!undoSnap || busy !== '') return;
    setBusy('undo');
    setError('');
    try {
      await onRestore(undoSnap.taste);
      if (persistUndo) clearUndoSnapshot(userId);
      setUndoSnap(null);
      setParsed(null);
      setMatches(null);
      setChoices({});
      setApplied(null);
      setProgress(null);
      notify('Letterboxd import undone. Your previous taste data is back.', 'success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not undo the import.');
    } finally {
      setBusy('');
    }
  }

  return (
    <div className={className}>
      <div className="panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow mb-1.5">Letterboxd</p>
            <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">Bring your film history with you</h2>
            <p className="mt-2 max-w-[520px] text-[12.5px] leading-relaxed text-muted">
              Upload your Letterboxd export ZIP. Ratings, watched films, watchlist, diary and reviews are read in your browser and matched to TMDB. Your file is never uploaded to a server.
            </p>
          </div>
          <button type="button" onClick={() => { setError(''); setOpen(true); }} className="btn btn-secondary btn-sm shrink-0">
            <Upload size={14} /> Import from Letterboxd
          </button>
        </div>
        {persistUndo && hasMissingLetterboxdReviews(taste) && (
          <div className="notice mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px]">
              Your last Letterboxd import was made before reviews were saved. Your review text is not stored yet. Import your Letterboxd export ZIP again to add it automatically.
            </span>
            <button type="button" onClick={() => { setError(''); setOpen(true); }} className="btn btn-secondary btn-sm shrink-0">
              <Upload size={13} /> Re-import reviews
            </button>
          </div>
        )}
        {undoSnap && undoSnap.expiresAt > Date.now() && (
          <div className="notice mt-4 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px]">
              Last Letterboxd import: {formatShortDate(undoSnap.importedAt)}. You can undo it for 24 hours.
            </span>
            <button type="button" onClick={() => void handleUndo()} disabled={busy !== ''} className="btn btn-secondary btn-sm">
              {busy === 'undo' ? <Spinner className="h-3.5 w-3.5" /> : <RotateCcw size={13} />} Undo import
            </button>
          </div>
        )}
        {persistUndo && error && !open && <div className="mt-3"><ErrorBanner message={error} /></div>}
      </div>

      <Modal open={open} onClose={closeModal} eyebrow="Letterboxd import" title="Import your films" wide>
        <div className="max-h-[68vh] overflow-y-auto pr-1">
          {error && <div className="mb-4"><ErrorBanner message={error} /></div>}

          {applied ? (
            <div className="py-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-mint/15 text-mint"><CheckCircle2 size={22} /></span>
              <h3 className="font-display mt-3 text-[1.6rem] font-medium tracking-[-0.02em] text-cream">Import complete</h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">Your taste profile now uses the imported films.</p>
              <dl className="mt-4 grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-3">
                <div className="panel-soft p-3"><dt className="text-faint">Ratings applied</dt><dd className="mt-1 text-lg font-bold text-cream">{applied.ratingsApplied}</dd></div>
                <div className="panel-soft p-3"><dt className="text-faint">Existing ratings kept</dt><dd className="mt-1 text-lg font-bold text-cream">{applied.ratingsKept}</dd></div>
                <div className="panel-soft p-3"><dt className="text-faint">Favorites suggested</dt><dd className="mt-1 text-lg font-bold text-cream">{applied.favoritesAdded}</dd></div>
                <div className="panel-soft p-3"><dt className="text-faint">Watched added</dt><dd className="mt-1 text-lg font-bold text-cream">{applied.watchedAdded}</dd></div>
                <div className="panel-soft p-3"><dt className="text-faint">Watchlist added</dt><dd className="mt-1 text-lg font-bold text-cream">{applied.watchlistAdded}</dd></div>
                <div className="panel-soft p-3"><dt className="text-faint">Diary entries / reviews saved</dt><dd className="mt-1 text-lg font-bold text-cream">{applied.diarySaved} / {applied.reviewsStored}</dd></div>
              </dl>
              <p className="mt-3 text-[11.5px] leading-relaxed text-faint">
                Matched {applied.matchedFilms} of {applied.filmsTotal} films. Unmatched or skipped films were ignored.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {undoSnap && (
                  <button type="button" onClick={() => void handleUndo()} disabled={busy !== ''} className="btn btn-secondary">
                    {busy === 'undo' ? <Spinner className="h-4 w-4" /> : <RotateCcw size={14} />} Undo import
                  </button>
                )}
                <button type="button" onClick={resetImport} disabled={busy !== ''} className="btn btn-ghost">Import another export</button>
              </div>
            </div>
          ) : busy === 'reading' || busy === 'matching' ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Spinner className="h-6 w-6 text-brand" />
              <p className="text-sm font-semibold text-cream">
                {busy === 'reading' ? 'Reading the export ZIP…' : `Matching films to TMDB… ${progress ? `${progress.done} of ${progress.total}` : ''}`}
              </p>
              <p className="max-w-[380px] text-[12px] leading-relaxed text-muted">
                {busy === 'reading' ? 'Everything stays in your browser.' : 'Each film is searched by title and year. Large exports can take a minute.'}
              </p>
              {busy === 'matching' && progress && (
                <div className="meter mt-1 !h-1.5 w-full max-w-[320px]">
                  <span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                </div>
              )}
              {retryNote && <p role="status" className="max-w-[360px] text-[11.5px] leading-relaxed text-amber">{retryNote}</p>}
            </div>
          ) : parsed && matches && preview ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Ratings', value: parsed.ratings.length },
                  { label: 'Watched', value: parsed.watchedKeys.length },
                  { label: 'On watchlist', value: parsed.watchlistKeys.length },
                  { label: 'Diary entries', value: parsed.diary.length },
                ].map((item) => (
                  <div key={item.label} className="panel-soft p-3">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-faint">{item.label}</p>
                    <p className="mt-1 font-display text-[1.5rem] font-medium leading-none text-cream">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="notice text-[12px] leading-relaxed">
                Found <strong className="text-cream">{matches.length}</strong> film{matches.length === 1 ? '' : 's'}:{' '}
                <strong className="text-mint">{matches.filter((m) => m.status === 'matched').length}</strong> matched,{' '}
                <strong className="text-amber">{ambiguous.length}</strong> need a choice
                {chosenCount > 0 ? ` (${chosenCount} picked)` : ''}, and{' '}
                <strong className="text-cream/70">{unmatched.length}</strong> not found.
                {failedFilms.length > 0 && <>{' '}Could not check <strong className="text-amber">{failedFilms.length}</strong>.</>}
                {' '}Reviews read: {parsed.reviewCount}. Imported reviews appear on your profile and movie pages; ratings come from ratings.csv.
              </div>

              {failedFilms.length > 0 && (
                <div role="alert" className="rounded-2xl border border-amber/25 bg-amber/10 p-3.5 text-[12px] leading-relaxed text-cream">
                  <p className="font-bold text-amber">{failedFilms.length} film{failedFilms.length === 1 ? '' : 's'} could not be checked</p>
                  <p className="mt-1 text-cream/75">The movie service was busy or did not answer for these films, so they are not included. Wait a moment, then choose your ZIP again to retry. Films that are already cached load faster.</p>
                  <details className="mt-2">
                    <summary className="cursor-pointer font-semibold text-amber">Show films not checked</summary>
                    <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pl-4 text-[11.5px] leading-relaxed text-cream/60">
                      {failedFilms.slice(0, 60).map((film) => (
                        <li key={film.key} className="list-disc">{film.name}{film.year ? ` (${film.year})` : ''}</li>
                      ))}
                      {failedFilms.length > 60 && <li className="list-none">…and {failedFilms.length - 60} more.</li>}
                    </ul>
                  </details>
                </div>
              )}

              {ambiguous.length > 0 && (
                <div className="panel-soft p-4">
                  <p className="text-[12.5px] font-bold text-cream">Pick the right match</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted">These titles are close or have a different year. Choose a film, or leave it as “Skip this film”.</p>
                  <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                    {ambiguous.map((match) => (
                      <div key={match.film.key} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0 text-[12px] font-semibold text-cream">
                          {match.film.name}{match.film.year ? ` (${match.film.year})` : ''}
                        </span>
                        <select
                          aria-label={`Match for ${match.film.name}`}
                          className="field !w-full !py-2 text-[12px] sm:!w-[270px]"
                          value={choices[match.film.key] || ''}
                          onChange={(e) => {
                            const value = e.target.value;
                            setChoices((prev) => ({ ...prev, [match.film.key]: value }));
                          }}
                        >
                          <option value="">Skip this film</option>
                          {match.candidates.map((movie) => (
                            <option key={movie.id} value={movie.id}>
                              {movie.title}{movie.year ? ` (${movie.year})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {unmatched.length > 0 && (
                <details className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-[12px]">
                  <summary className="cursor-pointer font-semibold text-muted">
                    {unmatched.length} film{unmatched.length === 1 ? '' : 's'} not found and will be skipped
                  </summary>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto pl-4 text-[11.5px] leading-relaxed text-faint">
                    {unmatched.slice(0, 60).map((match) => (
                      <li key={match.film.key} className="list-disc">{match.film.name}{match.film.year ? ` (${match.film.year})` : ''}</li>
                    ))}
                    {unmatched.length > 60 && <li className="list-none">…and {unmatched.length - 60} more.</li>}
                  </ul>
                </details>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setMode('merge')}
                  aria-pressed={mode === 'merge'}
                  className={`rounded-2xl border p-3 text-left transition-colors ${mode === 'merge' ? 'border-brand/50 bg-brand/[0.1]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`}
                >
                  <span className="block text-[12.5px] font-bold text-cream">Merge (default)</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-faint">Keep your current ratings, watched films and watchlist, and add the import.</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  aria-pressed={mode === 'replace'}
                  className={`rounded-2xl border p-3 text-left transition-colors ${mode === 'replace' ? 'border-plum/60 bg-plum/[0.12]' : 'border-white/[0.07] bg-white/[0.025] hover:border-white/15'}`}
                >
                  <span className="block text-[12.5px] font-bold text-cream">Replace</span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-faint">Clear your ratings, watched films and watchlist first. Profile preferences and swipes stay.</span>
                </button>
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-[12px] leading-relaxed text-muted">
                <input
                  type="checkbox"
                  checked={overwrite}
                  disabled={mode === 'replace'}
                  onChange={(e) => setOverwrite(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#ff5c8a]"
                />
                <span>
                  Overwrite my existing SceneMate ratings and reviews with Letterboxd ones.
                  <span className="block text-[11px] text-faint">
                    {mode === 'replace' ? 'Replace mode starts with no ratings or reviews.' : 'Off keeps your current rating and review when the same film exists in both.'}
                  </span>
                </span>
              </label>

              <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-[12px] leading-relaxed text-muted">
                <p className="font-semibold text-cream">Preview</p>
                <p className="mt-1">
                  {preview.summary.matchedFilms} of {preview.summary.filmsTotal} films matched. After import:{' '}
                  <strong className="text-cream">{preview.summary.ratingsApplied}</strong> rating{preview.summary.ratingsApplied === 1 ? '' : 's'} added
                  {preview.summary.ratingsKept > 0 ? `, ${preview.summary.ratingsKept} existing kept` : ''},{' '}
                  <strong className="text-cream">{preview.summary.favoritesAdded}</strong> favorite{preview.summary.favoritesAdded === 1 ? '' : 's'} suggested,{' '}
                  <strong className="text-cream">{preview.summary.watchedAdded}</strong> watched added,{' '}
                  <strong className="text-cream">{preview.summary.watchlistAdded}</strong> watchlist added,{' '}
                  <strong className="text-cream">{preview.summary.diarySaved}</strong> diary entr{preview.summary.diarySaved === 1 ? 'y' : 'ies'} saved, and{' '}
                  <strong className="text-cream">{preview.summary.reviewsStored}</strong> review{preview.summary.reviewsStored === 1 ? '' : 's'} saved
                  {preview.summary.reviewsKept > 0 ? ` (${preview.summary.reviewsKept} existing kept)` : ''}.
                </p>
                <p className="mt-1 text-[11px] text-faint">4.5–5 star ratings become favorites. Imported ratings feed recommendations immediately.</p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleApply()} disabled={!canApply} className="btn btn-primary">
                  {busy === 'applying' ? <Spinner className="h-4 w-4" /> : <CheckCircle2 size={15} />} Apply import
                </button>
                <button type="button" onClick={resetImport} disabled={busy !== ''} className="btn btn-secondary">Choose another ZIP</button>
                {preview.summary.matchedFilms === 0 && (
                  <span className="self-center text-[11.5px] text-faint">Pick at least one close match or upload another export.</span>
                )}
              </div>
            </div>
          ) : (
            <div>
              <label
                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/25 bg-white/[0.025] px-5 py-10 text-center transition-colors hover:border-brand/40 hover:bg-brand/[0.04] focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/60"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFile(file);
                }}
              >
                <input
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (file) void handleFile(file);
                  }}
                />
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand/15 text-brand"><Upload size={20} /></span>
                <span className="text-[13px] font-bold text-cream">Choose your Letterboxd export ZIP</span>
                <span className="text-[11.5px] text-faint">or drag and drop the ZIP file here</span>
              </label>
              <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3.5 text-[11.5px] leading-relaxed text-muted">
                <p className="font-bold text-cream">How to get the file</p>
                <p className="mt-1">In Letterboxd, open <strong>Settings → Data → Export your data</strong>. Leave the downloaded ZIP as it is and upload it here.</p>
                <p className="mt-1 text-faint">Ratings, watched films, watchlist, diary and reviews are read in your browser. Imported reviews are added to your profile and movie pages. The file is never uploaded.</p>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
