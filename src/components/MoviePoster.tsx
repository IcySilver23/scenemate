import { useState } from 'react';
import { Film } from 'lucide-react';
import type { Movie } from '../types';
import { imageSrcSet, imageUrl, posterUrl } from '../lib/movieService';

interface MoviePosterProps {
  movie: Movie;
  className?: string;
  size?: 'w342' | 'w500' | 'w780';
  eager?: boolean;
  sizes?: string;
}

const DEFAULT_POSTER_SIZES = '(min-width: 640px) 180px, 140px';

export function MoviePoster({ movie, className = '', size = 'w500', eager = false, sizes = DEFAULT_POSTER_SIZES }: MoviePosterProps) {
  const [failed, setFailed] = useState(false);
  const src = posterUrl(movie, size);
  const srcSet = imageSrcSet(movie.posterPath, ['w342', 'w500', 'w780']);
  return (
    <div className={`poster-shell ${className}`}>
      {src && !failed ? (
        <img
          src={src}
          srcSet={srcSet}
          sizes={srcSet ? sizes : undefined}
          alt={`${movie.title} poster`}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={eager ? 'high' : undefined}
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

export function Backdrop({
  movie,
  className = '',
  size = 'w1280',
  eager = false,
}: {
  movie: Movie;
  className?: string;
  size?: 'w780' | 'w1280' | 'original';
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const src = movie.backdropPath ? imageUrl(movie.backdropPath, size === 'original' ? 'w1280' : size) : '';
  const srcSet = imageSrcSet(movie.backdropPath, ['w780', 'w1280']);
  if (!src || failed) {
    return <div className={`h-full w-full ${className}`} style={{ background: 'radial-gradient(circle at 30% 20%, #2a2238, #0d0d12 70%)' }} />;
  }
  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? '100vw' : undefined}
      alt=""
      aria-hidden="true"
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : undefined}
      onError={() => setFailed(true)}
    />
  );
}
