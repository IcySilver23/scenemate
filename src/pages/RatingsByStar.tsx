import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Star, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EmptyState, ErrorBanner, Spinner } from '../components/Ui';
import { MovieCard } from '../components/MovieCard';
import { useResolveMovies } from '../hooks/useResolveMovies';

export function RatingsByStarPage() {
  const { stars: starsParam = '' } = useParams();
  const [searchParams] = useSearchParams();
  const { profile, partner, couple } = useApp();
  const who = searchParams.get('who') === 'partner' ? 'partner' : 'me';

  const stars = Number(starsParam);
  const validStars = Number.isFinite(stars) && stars > 0 && stars <= 5;
  const taste = who === 'partner' ? partner?.taste : profile?.taste;
  const personName = who === 'partner' ? partner?.displayName : profile?.displayName;
  const firstName = personName?.split(' ')[0] || 'You';

  const ratedIds = useMemo(
    () => (taste
      ? Object.entries(taste.rated)
        .filter(([, r]) => Math.abs(r - stars) < 0.001)
        .map(([id]) => id)
      : []),
    [taste, stars],
  );
  const { engineCatalog, busy, failed, retry } = useResolveMovies(validStars ? ratedIds : []);
  const movies = ratedIds.map((id) => engineCatalog[id]).filter(Boolean);

  if (who === 'partner' && (!partner || !couple || !taste)) {
    return (
      <div className="page-wrap pb-12 pt-6 md:pt-10">
        <div className="panel mx-auto max-w-[620px] p-6 sm:p-8">
          <EmptyState
            icon={Users}
            title="No partner connected yet"
            text="Connect with your partner first. Their ratings appear here after you join with an invite code."
            action={<Link to="/couple" className="btn btn-primary">Open couple profile</Link>}
          />
        </div>
      </div>
    );
  }

  const backTo = who === 'partner' ? '/couple/partner' : '/profile';
  const starsLabel = Number.isInteger(stars) ? String(stars) : stars.toFixed(1);
  const title = who === 'partner'
    ? `${firstName}’s ${starsLabel}-star ratings`
    : `Your ${starsLabel}-star ratings`;

  return (
    <div className="page-wrap pb-12 pt-6 md:pt-10">
      <Link to={backTo} className="mb-4 inline-flex min-h-9 items-center gap-1.5 px-1 text-[12px] font-bold text-muted hover:text-cream">
        <ArrowLeft size={14} /> {who === 'partner' ? 'Back to partner profile' : 'Back to profile'}
      </Link>

      <section className="relative overflow-hidden rounded-[1.8rem] border border-white/[0.07] bg-[#111118] p-6 sm:p-8">
        <p className="eyebrow mb-1.5">Ratings</p>
        <h1 className="flex flex-wrap items-center gap-2 font-display text-[1.8rem] font-medium leading-tight tracking-[-0.03em] text-cream sm:text-[2.2rem]">
          {title}
          <span className="inline-flex items-center gap-1 text-amber"><Star size={22} fill="currentColor" /></span>
        </h1>
        <p className="mt-2 text-[12.5px] text-muted">
          {ratedIds.length} title{ratedIds.length === 1 ? '' : 's'} rated {starsLabel} star{starsLabel === '1' ? '' : 's'}.
        </p>
      </section>

      {failed.length > 0 && <div className="mt-5"><ErrorBanner message={`${failed.length} title${failed.length === 1 ? '' : 's'} could not be loaded from the catalog.`} onRetry={retry} /></div>}

      <div className="mt-6">
        {!validStars ? (
          <div className="panel"><EmptyState icon={Star} title="Rating not found" text="Pick a star rating from a profile to see those titles." action={<Link to={backTo} className="btn btn-primary">Go back</Link>} /></div>
        ) : ratedIds.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={Star}
              title={`No ${starsLabel}-star ratings yet`}
              text={who === 'partner' ? `${firstName} has not rated any titles ${starsLabel} star${starsLabel === '1' ? '' : 's'}.` : `You have not rated any titles ${starsLabel} star${starsLabel === '1' ? '' : 's'} yet.`}
            />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
            {ratedIds.map((id) => {
              const movie = engineCatalog[id];
              if (!movie) return failed.includes(id) ? null : <div key={id}><div className="skeleton aspect-[2/3] !rounded-2xl" /></div>;
              return <MovieCard key={id} movie={movie} />;
            })}
          </div>
        )}
        {busy && movies.length === 0 && ratedIds.length > 0 && (
          <p className="mt-4 flex items-center gap-2 text-[12px] text-faint"><Spinner className="h-3.5 w-3.5 text-brand" /> Loading titles…</p>
        )}
      </div>
    </div>
  );
}
