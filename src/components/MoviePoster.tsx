import { useState } from 'react';
import { Film } from 'lucide-react';
import type { Movie } from '../types';
import { posterUrl } from '../lib/movieService';

interface MoviePosterProps {
  movie: Movie;
  className?: string;
  size?: 'w342' | 'w500' | 'w780';
  eager?: boolean;
}

export function MoviePoster({ movie, className = '', size = 'w500', eager = false }: MoviePosterProps) {
  const [failed, setFailed] = useState(false);
  const src = posterUrl(movie, size);
  return (
    <div className={`poster-shell ${className}`}>
      {src && !failed ? (
        <img
          src={src}
          alt={`${movie.title} poster`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="poster-fallback">
          <Film size={24} />
          <span className="font-display text-sm font-semibold leading-tight text-cream/80">{movie.title}</span>
        </div>
      )}
    </div>
  );
}

export function Backdrop({ movie, className = '', size = 'w1280' }: { movie: Movie; className?: string; size?: 'w780' | 'w1280' | 'original' }) {
  const [failed, setFailed] = useState(false);
  const src = movie.backdropPath ? `${(import.meta.env.VITE_TMDB_IMAGE_BASE as string | undefined) || 'https://image.tmdb.org/t/p'}/${size}${movie.backdropPath.startsWith('/') ? movie.backdropPath : `/${movie.backdropPath}`}` : '';
  if (!src || failed) {
    return <div className={`h-full w-full ${className}`} style={{ background: 'radial-gradient(circle at 30% 20%, #2a2238, #0d0d12 70%)' }} />;
  }
  return <img src={src} alt="" aria-hidden="true" className={className} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}
