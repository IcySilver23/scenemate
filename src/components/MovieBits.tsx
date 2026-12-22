import { ExternalLink, Play, X } from 'lucide-react';
import type { Movie } from '../types';
import { Modal } from './Ui';
import { Backdrop } from './MoviePoster';

interface TrailerModalProps {
  movie: Movie | null;
  open: boolean;
  onClose: () => void;
}

export function TrailerModal({ movie, open, onClose }: TrailerModalProps) {
  if (!movie) return null;
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${movie.title} ${movie.year} official trailer`)}`;
  return (
    <Modal open={open} onClose={onClose} title={`${movie.title} — trailer`} eyebrow={`${movie.year} · Trailer`} wide>
      {movie.trailerKey ? (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-black" style={{ aspectRatio: '16 / 9' }}>
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${movie.trailerKey}?autoplay=1&rel=0&modestbranding=1`}
            title={`${movie.title} trailer`}
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl border border-white/10">
          <div className="relative aspect-video">
            <Backdrop movie={movie} className="absolute inset-0 h-full w-full object-cover opacity-55" size="w780" />
            <div className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/60 to-transparent" />
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/20 bg-black/45 text-cream backdrop-blur">
                <Play size={22} fill="currentColor" />
              </span>
              <h4 className="font-display mt-4 text-2xl font-medium text-cream">Watch the trailer on YouTube</h4>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
                This demo catalog does not store trailer keys. Open a YouTube search for the official trailer, or add a TMDB key for embedded playback.
              </p>
            </div>
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-faint">
          {movie.trailerKey ? 'Trailer video provided by TMDB.' : 'Opens YouTube in a new tab.'}
        </p>
        <a href={searchUrl} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm">
          <ExternalLink size={14} /> {movie.trailerKey ? 'Search YouTube' : 'Find trailer on YouTube'}
        </a>
      </div>
      {movie.trailerKey && (
        <button type="button" onClick={onClose} className="btn btn-ghost btn-sm mt-3 w-full text-faint md:hidden">
          <X size={14} /> Close trailer
        </button>
      )}
    </Modal>
  );
}
