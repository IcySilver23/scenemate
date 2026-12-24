import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, Clock, Heart, Star } from 'lucide-react';
import type { Movie } from '../types';
import { MoviePoster } from './MoviePoster';
import { formatTitleRuntime } from '../lib/format';

interface MovieCardProps {
  movie: Movie;
  className?: string;
  badge?: ReactNode;
  showRating?: boolean;
  onClick?: () => void;
  compact?: boolean;
}

export function MovieCard({ movie, className = '', badge, showRating = true, onClick, compact = false }: MovieCardProps) {
  const inner = (
    <>
      <div className="relative">
        <MoviePoster movie={movie} className="!rounded-[1.1rem]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 rounded-b-[1.1rem] bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
        {showRating && movie.voteAverage > 0 && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-[11px] font-bold text-cream backdrop-blur">
            <Star size={11} className="text-amber" fill="currentColor" /> {movie.voteAverage.toFixed(1)}
          </span>
        )}
        {badge && <div className="absolute left-2 top-2">{badge}</div>}
        <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
          {movie.runtime > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-cream/90 backdrop-blur">
              <Clock size={10} /> {formatTitleRuntime(movie)}
            </span>
          )}
          {movie.kind === 'show' && (
            <span className="rounded-full bg-brand/85 px-2 py-0.5 text-[10px] font-bold text-[#19090f] backdrop-blur">TV</span>
          )}
        </div>
      </div>
      <div className={compact ? 'mt-2 px-0.5' : 'mt-2.5 px-0.5'}>
        <h3 className={`font-semibold leading-snug text-cream line-clamp-1 ${compact ? 'text-[0.82rem]' : 'text-[0.92rem]'}`}>{movie.title}</h3>
        <p className="mt-0.5 line-clamp-1 text-[0.72rem] text-faint">
          {movie.year}{movie.kind === 'show' ? ' · TV show' : ''}{movie.genres[0] ? ` · ${movie.genres[0]}` : ''}
        </p>
      </div>
    </>
  );

  const classes = `movie-card-hover group block text-left ${className}`;
  if (onClick) {
    return <button type="button" onClick={onClick} className={classes}>{inner}</button>;
  }
  return <Link to={`/movie/${movie.id}`} className={classes}>{inner}</Link>;
}

export function MovieRow({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-[1.55rem] font-medium leading-tight tracking-[-0.02em] text-cream">{title}</h2>
          {subtitle && <p className="mt-1 text-[0.82rem] text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="no-scrollbar -mx-4 flex snap-x gap-3.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:gap-4 sm:px-0">
        {children}
      </div>
    </section>
  );
}

export function RowItem({ children }: { children: ReactNode }) {
  return <div className="w-[136px] shrink-0 snap-start sm:w-[158px] lg:w-[172px]">{children}</div>;
}

export const statusBadge = {
  bookmark: <span className="badge badge-plum !p-1.5"><Bookmark size={12} /></span>,
  favorite: <span className="badge badge-brand !p-1.5"><Heart size={12} fill="currentColor" /></span>,
};
