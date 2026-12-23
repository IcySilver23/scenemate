import { useRef, type KeyboardEvent } from 'react';
import { Star } from 'lucide-react';

interface RatingStarsProps {
  value: number;
  onChange?: (value: number) => void;
  size?: number;
  allowClear?: boolean;
  className?: string;
  readOnly?: boolean;
}

export function RatingStars({ value, onChange, size = 20, allowClear = false, className = '', readOnly = false }: RatingStarsProps) {
  const interactive = Boolean(onChange) && !readOnly;
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const rounded = Math.max(0, Math.min(5, Math.round(value)));
  const tabbableIndex = rounded > 0 ? rounded - 1 : 0;

  function select(next: number) {
    if (!onChange) return;
    if (allowClear && next === value) onChange(0);
    else onChange(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!onChange) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') nextIndex = (index + 1) % 5;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') nextIndex = (index + 4) % 5;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = 4;
    if (nextIndex === null) return;
    event.preventDefault();
    event.stopPropagation();
    select(nextIndex + 1);
    buttonsRef.current[nextIndex]?.focus();
  }

  return (
    <div
      className={`inline-flex items-center ${className}`}
      role={interactive ? 'radiogroup' : 'img'}
      aria-label={interactive ? `Rating: ${value} out of 5 stars. Use arrow keys to change.` : `${value} out of 5 stars`}
    >
      {Array.from({ length: 5 }).map((_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-block shrink-0" style={{ width: size, height: size }}>
            <Star size={size} className="absolute inset-0 text-white/40" fill="currentColor" strokeWidth={0} aria-hidden="true" />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star size={size} className="text-amber" fill="currentColor" strokeWidth={0} aria-hidden="true" />
            </span>
            {interactive && (
              <button
                ref={(node) => { buttonsRef.current[i] = node; }}
                type="button"
                role="radio"
                aria-checked={value === i + 1}
                aria-label={`${i + 1} star${i === 0 ? '' : 's'}`}
                tabIndex={i === tabbableIndex ? 0 : -1}
                className="absolute -inset-1 z-10 rounded-full"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  select(i + 1);
                }}
                onKeyDown={(event) => handleKeyDown(event, i)}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
