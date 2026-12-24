import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, ChevronLeft, ChevronRight, Clock, Heart, Star } from 'lucide-react';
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
  priority?: boolean;
}

export function MovieCard({ movie, className = '', badge, showRating = true, onClick, compact = false, priority = false }: MovieCardProps) {
  const inner = (
    <>
      <div className={`relative ${priority ? 'rounded-[1.2rem] bg-gradient-to-br from-amber via-amber/80 to-amber/35 p-[3px] shadow-[0_0_24px_rgba(245,193,108,0.25)]' : ''}`}>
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
    return <button type="button" onClick={onClick} className={classes} data-priority={priority ? 'true' : undefined}>{inner}</button>;
  }
  return <Link to={`/movie/${movie.id}`} className={classes} data-priority={priority ? 'true' : undefined}>{inner}</Link>;
}

export function MovieRow({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointerId: number; startX: number; startLeft: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const [scrollState, setScrollState] = useState({ overflow: false, left: false, right: false });

  function updateScrollState() {
    const el = scrollerRef.current;
    if (!el) return;
    const max = Math.max(0, el.scrollWidth - el.clientWidth);
    const next = { overflow: max > 2, left: el.scrollLeft > 2, right: el.scrollLeft < max - 2 };
    setScrollState((prev) => (prev.overflow === next.overflow && prev.left === next.left && prev.right === next.right ? prev : next));
  }

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollState();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateScrollState);
    observer?.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [children]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    function onWheel(event: WheelEvent) {
      const node = scrollerRef.current;
      if (!node || event.ctrlKey) return;
      const max = node.scrollWidth - node.clientWidth;
      if (max <= 0) return;
      // Let trackpads and horizontal wheels use native horizontal scrolling.
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      if (event.deltaY === 0) return;
      const atStart = node.scrollLeft <= 0 && event.deltaY < 0;
      const atEnd = node.scrollLeft >= max - 1 && event.deltaY > 0;
      if (atStart || atEnd) return;
      event.preventDefault();
      node.scrollLeft += event.deltaY;
    }
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  function scrollByPage(direction: -1 | 1) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(240, Math.floor(el.clientWidth * 0.8)), behavior: 'smooth' });
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startLeft: el.scrollLeft, moved: false };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || !el || drag.pointerId !== event.pointerId) return;
    const delta = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(delta) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      el.setPointerCapture?.(event.pointerId);
      document.body.style.userSelect = 'none';
    }
    el.scrollLeft = drag.startLeft - delta;
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const el = scrollerRef.current;
    if (!drag || !el || drag.pointerId !== event.pointerId) return;
    if (el.hasPointerCapture?.(event.pointerId)) el.releasePointerCapture(event.pointerId);
    document.body.style.userSelect = '';
    dragRef.current = null;
    if (drag.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    }
  }

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-[1.55rem] font-medium leading-tight tracking-[-0.02em] text-cream">{title}</h2>
          {subtitle && <p className="mt-1 text-[0.82rem] text-muted">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action}
          {scrollState.overflow && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollByPage(-1)}
                disabled={!scrollState.left}
                aria-label={`Scroll ${title} left`}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-muted transition-colors hover:text-cream disabled:opacity-35"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => scrollByPage(1)}
                disabled={!scrollState.right}
                aria-label={`Scroll ${title} right`}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-muted transition-colors hover:text-cream disabled:opacity-35"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      </div>
      <div
        ref={scrollerRef}
        onScroll={updateScrollState}
        onDragStart={(event) => event.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onClickCapture={(event) => {
          if (!suppressClickRef.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClickRef.current = false;
        }}
        className="no-scrollbar -mx-4 flex snap-x gap-3.5 overflow-x-auto overscroll-x-contain px-4 pb-2 sm:mx-0 sm:gap-4 sm:px-0"
      >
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
