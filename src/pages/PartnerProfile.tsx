import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Ban, Eye, Film, Heart, Sparkles, Star, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Avatar, EmptyState, ErrorBanner, SectionHeader, Spinner } from '../components/Ui';
import { MovieCard, MovieRow, RowItem } from '../components/MovieCard';
import { MoviePoster } from '../components/MoviePoster';
import { RatingStars } from '../components/RatingStars';
import { useResolveMovies } from '../hooks/useResolveMovies';
import type { AffinityLevel } from '../types';
import {
  DECADES, EMOTIONS, LANGUAGE_LABELS, LENGTH_OPTIONS, PACING_OPTIONS, REGIONS, THEMES,
} from '../lib/constants';
import { formatLongDate, formatShortDate } from '../lib/format';

const AFFINITY_LABELS: Record<AffinityLevel, string> = { love: 'Love them', ok: 'Fine with them', avoid: 'Avoid them' };

export function PartnerProfilePage() {
  const { profile, partner, couple } = useApp();

  const taste = partner?.taste;
  const favoriteIds = useMemo(() => [...(taste?.favoriteMovies ?? [])].reverse(), [taste?.favoriteMovies]);
  const inProgressIds = useMemo(() => [...(taste?.inProgress ?? [])].reverse(), [taste?.inProgress]);
  const dislikedIds = useMemo(() => [...(taste?.dislikedMovies ?? [])].reverse(), [taste?.dislikedMovies]);
  const recentRatedIds = useMemo(
    () => Object.entries(taste?.rated ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id),
    [taste?.rated],
  );
  const reviewEntries = useMemo(
    () => Object.entries(taste?.reviews ?? {})
      .map(([movieId, review]) => ({ movieId, review }))
      .sort((a, b) => new Date(b.review.updatedAt).getTime() - new Date(a.review.updatedAt).getTime()),
    [taste?.reviews],
  );
  const resolveIds = useMemo(
    () => [...new Set([...favoriteIds, ...inProgressIds, ...dislikedIds, ...recentRatedIds, ...reviewEntries.map((entry) => entry.movieId)])],
    [favoriteIds, inProgressIds, dislikedIds, recentRatedIds, reviewEntries],
  );
  const { engineCatalog, busy: resolving, failed, retry } = useResolveMovies(resolveIds);

  if (!partner || !taste) {
    return (
      <div className="page-wrap pb-12 pt-6 md:pt-10">
        <div className="panel mx-auto max-w-[620px] p-6 sm:p-8">
          <EmptyState
            icon={Users}
            title="No partner connected yet"
            text="Connect with your partner first. Their profile appears here after you join with an invite code."
            action={<Link to="/couple" className="btn btn-primary">Open couple profile</Link>}
          />
        </div>
      </div>
    );
  }

  const ratedEntries = Object.entries(taste.rated);
  const avgRating = ratedEntries.length ? ratedEntries.reduce((sum, [, r]) => sum + r, 0) / ratedEntries.length : null;
  const distribution = [5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5].map((stars) => ({ stars, count: ratedEntries.filter(([, r]) => Math.abs(r - stars) < 0.001).length }));
  const maxDist = Math.max(1, ...distribution.map((d) => d.count));

  const favoriteMovies = favoriteIds.map((id) => engineCatalog[id]).filter(Boolean);
  const inProgressShows = inProgressIds.map((id) => engineCatalog[id]).filter(Boolean);
  const dislikedMovies = dislikedIds.map((id) => engineCatalog[id]).filter(Boolean);
  const topRated = recentRatedIds
    .map((id) => ({ movie: engineCatalog[id], rating: taste.rated[id] }))
    .filter((x) => x.movie)
    .slice(0, 5);

  const genreThemes = THEMES.filter((t) => taste.favoriteThemes.includes(t.id));
  const emotionItems = EMOTIONS.filter((e) => taste.emotions.includes(e.id));
  const people = [...new Set([...taste.favoriteDirectors, ...taste.favoriteActors, ...taste.favoritePeople])];
  const languages = taste.languages.map((code) => LANGUAGE_LABELS[code] || code.toUpperCase());
  const decades = taste.decades.length
    ? [...taste.decades].sort((a, b) => a - b).map((d) => DECADES.find((x) => x.value === d)?.label || `${d}s`)
    : [];
  const stats = [
    { label: 'Titles rated', value: String(ratedEntries.length), icon: Star },
    { label: 'Average rating', value: avgRating !== null ? `${avgRating.toFixed(1)} ★` : '—', icon: Sparkles },
    { label: 'Watched', value: String(taste.watched.length), icon: Eye },
    { label: 'Swipes logged', value: String(taste.swipeHistory.length), icon: Film },
  ];

  return (
    <div className="page-wrap pb-12 pt-6 md:pt-10">
      <Link to="/couple" className="mb-4 inline-flex min-h-9 items-center gap-1.5 px-1 text-[12px] font-bold text-muted hover:text-cream">
        <ArrowLeft size={14} /> Back to couple profile
      </Link>

      <section className="relative overflow-hidden rounded-[1.8rem] border border-white/[0.07] bg-[#111118] p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-brand/15 blur-[90px]" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-64 w-64 rounded-full bg-plum/15 blur-[90px]" />
        <div className="relative flex min-w-0 flex-col gap-5 sm:flex-row sm:items-center">
          <div className="shrink-0 self-start rounded-full p-[3px] sm:self-center" style={{ background: 'linear-gradient(135deg, rgba(255,138,168,.85), rgba(154,117,255,.85))' }}>
            <div className="rounded-full bg-[#111118] p-1"><Avatar name={partner.displayName} size="xl" /></div>
          </div>
          <div className="min-w-0">
            <p className="eyebrow mb-1.5">Partner profile</p>
            <h1 className="font-display text-balance text-[2rem] font-medium leading-none tracking-[-0.03em] text-cream sm:text-[2.5rem]">{partner.displayName}</h1>
            <p className="mt-2 text-[12.5px] text-muted">
              {partner.createdAt ? `Joined ${formatLongDate(partner.createdAt)}` : 'Your partner'}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <span className="badge !bg-white/[0.06] !px-2.5 !py-1 !text-[10.5px] text-cream/75">
                Region: {REGIONS.find((r) => r.code === partner.region)?.label || partner.region || 'Not set'}
              </span>
              {profile && couple && (
                <span className="badge badge-mint !px-2.5 !py-1 !text-[10.5px]">
                  <Heart size={10} fill="currentColor" /> Connected with {profile.displayName}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.07] sm:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-[#111118] px-4 py-4">
            <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint"><Icon size={12} className="text-brand" /> {label}</p>
            <p className="mt-1.5 font-display text-[2rem] font-medium leading-none tracking-[-0.03em] text-cream">{value}</p>
          </div>
        ))}
      </div>

      {failed.length > 0 && <div className="mt-5"><ErrorBanner message={`${failed.length} title${failed.length === 1 ? '' : 's'} could not be loaded from the catalog.`} onRetry={retry} /></div>}

      <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
        <div className="min-w-0 space-y-9">
          <section>
            <SectionHeader
              eyebrow="Their taste"
              title="What they love"
              subtitle="These are the preferences and ratings your partner has shared with your couple profile."
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="panel p-5">
                <p className="eyebrow mb-2.5">Genres & storytelling</p>
                <div className="flex flex-wrap gap-1.5">
                  {taste.favoriteGenres.map((g) => <span key={g} className="chip chip-sm chip-active !cursor-default">{g}</span>)}
                  {genreThemes.map((t) => <span key={t.id} className="chip chip-sm !cursor-default border-plum/30 bg-plum/10 text-plum" title={t.description}>{t.label}</span>)}
                </div>
                {!taste.favoriteGenres.length && !genreThemes.length && <p className="text-[12.5px] leading-relaxed text-faint">No favorite genres or storytelling styles picked yet.</p>}
                {emotionItems.length > 0 && (
                  <>
                    <p className="eyebrow mb-2 mt-4">Moods they seek</p>
                    <div className="flex flex-wrap gap-1.5">{emotionItems.map((e) => <span key={e.id} className="chip chip-sm !cursor-default">{e.label}</span>)}</div>
                  </>
                )}
                {people.length > 0 && (
                  <>
                    <p className="eyebrow mb-2 mt-4">People they follow</p>
                    <div className="flex flex-wrap gap-1.5">{people.slice(0, 14).map((p) => <span key={p} className="chip chip-sm !cursor-default">{p}</span>)}</div>
                  </>
                )}
              </div>

              <div className="panel p-5">
                <p className="eyebrow mb-3">How they watch</p>
                <dl className="space-y-2.5 text-[12px]">
                  <div className="flex justify-between gap-3"><dt className="text-faint">Pacing</dt><dd className="text-right font-semibold text-cream/85">{PACING_OPTIONS.find((p) => p.value === taste.pacing)?.label || 'No preference'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-faint">Typical length</dt><dd className="text-right font-semibold text-cream/85">{LENGTH_OPTIONS.find((l) => l.value === taste.lengthPref)?.label || 'Any length'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="shrink-0 text-faint">Decades</dt><dd className="text-right font-semibold text-cream/85">{decades.length ? decades.join(', ') : 'Open to all'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="shrink-0 text-faint">Languages</dt><dd className="text-right font-semibold text-cream/85">{languages.length ? languages.slice(0, 5).join(', ') + (languages.length > 5 ? ` +${languages.length - 5}` : '') : 'Open to all'}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-faint">Animation</dt><dd className="text-right font-semibold text-cream/85">{AFFINITY_LABELS[taste.animation]}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-faint">Anime</dt><dd className="text-right font-semibold text-cream/85">{AFFINITY_LABELS[taste.anime]}</dd></div>
                </dl>
                <div className="mt-4 space-y-3.5 border-t border-white/[0.07] pt-4">
                  <div>
                    <div className="flex items-center justify-between text-[11px]"><span className="font-semibold text-cream/75">Horror tolerance</span><span className="text-faint">{taste.horrorTolerance <= 1 ? 'Low' : taste.horrorTolerance === 2 ? 'Moderate' : 'High'}</span></div>
                    <div className="meter mt-1.5"><span style={{ width: `${(taste.horrorTolerance / 4) * 100}%` }} /></div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px]"><span className="font-semibold text-cream/75">Experimental appetite</span><span className="text-faint">{taste.experimental <= 1 ? 'Low' : taste.experimental === 2 ? 'Moderate' : 'High'}</span></div>
                    <div className="meter mt-1.5"><span style={{ width: `${(taste.experimental / 4) * 100}%` }} /></div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px]"><span className="font-semibold text-cream/75">Indie vs. mainstream</span><span className="text-faint">{taste.indieAffinity < 35 ? 'Mainstream' : taste.indieAffinity > 65 ? 'Indie' : 'A mix'}</span></div>
                    <div className="meter mt-1.5"><span style={{ width: `${taste.indieAffinity}%` }} /></div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {reviewEntries.length > 0 && (
            <section>
              <SectionHeader
                eyebrow="Reviews"
                title={`Reviews by ${partner.displayName.split(' ')[0]}`}
                subtitle="What they wrote about the titles they watched."
              />
              <div className="space-y-3">
                {reviewEntries.map(({ movieId, review }) => {
                  const movie = engineCatalog[movieId];
                  const rating = taste.rated[movieId];
                  return (
                    <article key={movieId} className="panel flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
                      {movie ? (
                        <Link to={`/movie/${movie.id}`} className="group flex min-w-0 flex-1 gap-4">
                          <div className="w-[54px] shrink-0 self-start overflow-hidden rounded-lg border border-white/10 shadow-lg transition-transform group-hover:scale-[1.03]"><MoviePoster movie={movie} size="w342" /></div>
                          <div className="min-w-0">
                            <h3 className="font-display text-[1.2rem] font-medium leading-tight tracking-[-0.015em] text-cream group-hover:text-brand-soft">{movie.title}</h3>
                            <p className="mt-1 text-[11.5px] font-semibold text-faint">{movie.year}{rating ? ` · ${rating} ★` : ''}{review.updatedAt ? ` · ${formatShortDate(review.updatedAt)}` : ''}</p>
                            <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-cream/85">{review.text}</p>
                          </div>
                        </Link>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <div className="skeleton h-5 w-1/2" />
                          <p className="mt-2 whitespace-pre-line text-[13px] leading-relaxed text-cream/85">{review.text}</p>
                        </div>
                      )}
                      {rating ? <div className="shrink-0"><RatingStars value={rating} size={15} readOnly /></div> : null}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            {favoriteMovies.length > 0 ? (
              <MovieRow title="Favorite titles" subtitle={`Titles ${partner.displayName.split(' ')[0]} loves most.`}>
                {favoriteMovies.map((m) => <RowItem key={m.id}><MovieCard movie={m} badge={<span className="badge badge-brand !p-1.5"><Heart size={11} fill="currentColor" /></span>} /></RowItem>)}
              </MovieRow>
            ) : (
              <div>
                <SectionHeader eyebrow="Favorites" title="Favorite titles" subtitle={`Titles ${partner.displayName.split(' ')[0]} rates 4–5 stars or saves as a favorite appear here.`} />
                <div className="panel">
                  <EmptyState icon={Heart} title="No favorite titles yet" text={`${partner.displayName.split(' ')[0]} has not added any favorite titles yet.`} />
                </div>
              </div>
            )}
            {resolving && favoriteMovies.length === 0 && favoriteIds.length > 0 && <p className="mt-3 flex items-center gap-2 text-[12px] text-faint"><Spinner className="h-3.5 w-3.5 text-brand" /> Loading favorites…</p>}
          </section>

          {inProgressShows.length > 0 && (
            <section>
              <MovieRow title="In progress" subtitle={`Shows ${partner.displayName.split(' ')[0]} has started.`}>
                {inProgressShows.map((m) => <RowItem key={m.id}><MovieCard movie={m} badge={<span className="badge badge-mint !px-2 !py-1 !text-[10px]">In progress</span>} /></RowItem>)}
              </MovieRow>
            </section>
          )}

          {dislikedIds.length > 0 && (
            <section>
              <SectionHeader eyebrow="Avoid" title="Titles they would rather skip" subtitle={`Titles ${partner.displayName.split(' ')[0]} dislikes are excluded from couple picks.`} />
              <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
                {dislikedIds.slice(0, 12).map((id) => {
                  const movie = engineCatalog[id];
                  if (!movie) return failed.includes(id) ? null : <div key={id}><div className="skeleton aspect-[2/3] !rounded-2xl" /></div>;
                  return <MovieCard key={id} movie={movie} badge={<span className="badge !bg-black/65 !p-1.5 !text-red-200 backdrop-blur"><Ban size={11} /></span>} />;
                })}
              </div>
              {dislikedMovies.length === 0 && resolving && <p className="mt-3 flex items-center gap-2 text-[12px] text-faint"><Spinner className="h-3.5 w-3.5 text-brand" /> Loading…</p>}
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <section className="panel p-5">
            <p className="eyebrow mb-1.5">Their ratings</p>
            <h2 className="font-display text-[1.45rem] font-medium leading-tight tracking-[-0.02em] text-cream">How they rate</h2>
            {ratedEntries.length === 0 ? (
              <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted">No ratings yet.</p>
            ) : (
              <>
                <div className="mt-4 space-y-2">
                  {distribution.map(({ stars, count }) => {
                    const row = (
                      <>
                        <span className="flex w-8 shrink-0 items-center gap-1 font-semibold text-cream/70">{stars} <Star size={10} className="text-amber" fill="currentColor" /></span>
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-gradient-to-r from-brand to-plum" style={{ width: `${(count / maxDist) * 100}%` }} /></div>
                        <span className="w-4 shrink-0 text-right text-faint">{count}</span>
                      </>
                    );
                    return count > 0 ? (
                      <Link key={stars} to={`/ratings/${stars}?who=partner`} title={`See all of ${partner.displayName.split(' ')[0]}'s ${stars}-star ratings`} className="-mx-1 flex items-center gap-2.5 rounded-lg px-1 py-0.5 text-[11px] transition-colors hover:bg-white/[0.05]">
                        {row}
                      </Link>
                    ) : (
                      <div key={stars} className="-mx-1 flex items-center gap-2.5 px-1 py-0.5 text-[11px] opacity-55">{row}</div>
                    );
                  })}
                </div>
                {topRated.length > 0 && (
                  <div className="mt-5 border-t border-white/[0.07] pt-4">
                    <p className="mb-2.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-faint">Top ratings</p>
                    <div className="space-y-2.5">
                      {topRated.map(({ movie, rating }) => movie && (
                        <Link key={movie.id} to={`/movie/${movie.id}`} className="group flex items-center gap-3">
                          <div className="w-9 shrink-0 overflow-hidden rounded-md border border-white/10"><MoviePoster movie={movie} size="w342" /></div>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-1 text-[12px] font-semibold text-cream group-hover:text-brand-soft">{movie.title}</p>
                            <RatingStars value={rating} size={11} readOnly className="mt-0.5" />
                          </div>
                          <span className="text-[11px] font-bold text-amber">{rating}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          <Link to="/couple" className="btn btn-secondary btn-sm w-full"><Users size={14} /> Back to couple profile</Link>
        </aside>
      </div>
    </div>
  );
}
