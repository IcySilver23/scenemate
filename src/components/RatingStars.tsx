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

const RATING_VALUES = Array.from({ length: 10 }, (_, index) => (index + 1) / 2);
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand';

function ratingLabel(value: number) {
  return `${value} star${value === 1 ? '' : 's'}`;
}

export function RatingStars({ value, onChange, size = 20, allowClear = false, className = '', readOnly = false }: RatingStarsProps) {
  const interactive = Boolean(onChange) && !readOnly;
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const tabbableIndex = Math.max(0, Math.min(RATING_VALUES.length - 1, Math.ceil(value * 2) - 1));
  const displayValue = Number.isInteger(value) ? String(value) : value.toFixed(1);

  function select(next: number) {
    if (!onChange) return;
    if (allowClear && next === value) onChange(0);
    else onChange(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!onChange) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') nextIndex = (index + 1) % RATING_VALUES.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') nextIndex = (index + RATING_VALUES.length - 1) % RATING_VALUES.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = RATING_VALUES.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    event.stopPropagation();
    select(RATING_VALUES[nextIndex]);
    buttonsRef.current[nextIndex]?.focus();
  }

  return (
    <div
      className={`inline-flex items-center ${interactive ? 'rating-stars-interactive' : ''} ${className}`}
      role={interactive ? 'radiogroup' : 'img'}
      aria-label={interactive ? `Rating: ${displayValue} out of 5 stars. Use arrow keys to change.` : `${displayValue} out of 5 stars`}
    >
      {Array.from({ length: 5 }).map((_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="rating-star relative inline-block shrink-0" style={{ width: size, height: size }}>
            <Star size={size} className="absolute inset-0 text-white/40" fill="currentColor" strokeWidth={0} aria-hidden="true" />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star size={size} className="text-amber" fill="currentColor" strokeWidth={0} aria-hidden="true" />
            </span>
            {interactive && (
              <>
                {[i + 0.5, i + 1].map((target, half) => {
                  const index = i * 2 + half;
                  const checked = Math.abs(value - target) < 0.001;
                  const label = ratingLabel(target);
                  return (
                    <button
                      key={target}
                      ref={(node) => { buttonsRef.current[index] = node; }}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      aria-label={label}
                      title={label}
                      tabIndex={index === tabbableIndex ? 0 : -1}
                      className={`absolute -inset-y-1 z-10 w-1/2 ${half === 0 ? 'left-0 rounded-l-full' : 'left-1/2 rounded-r-full'} ${FOCUS_RING}`}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        select(target);
                      }}
                      onKeyDown={(event) => handleKeyDown(event, index)}
                    />
                  );
                })}
              </>
            )}
          </span>
        );
      })}
    </div>
  );
}
