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
  return (
    <div className={`inline-flex items-center ${className}`} role={interactive ? 'radiogroup' : 'img'} aria-label={`${value} out of 5 stars`}>
      {Array.from({ length: 5 }).map((_, i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <span key={i} className="relative inline-block shrink-0" style={{ width: size, height: size }}>
            <Star size={size} className="absolute inset-0 text-white/15" fill="currentColor" strokeWidth={0} />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
              <Star size={size} className="text-amber" fill="currentColor" strokeWidth={0} />
            </span>
            {interactive && (
              <button
                type="button"
                role="radio"
                aria-checked={value === i + 1}
                aria-label={`${i + 1} star${i === 0 ? '' : 's'}`}
                className="absolute -inset-1 z-10 rounded-full"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (allowClear && value === i + 1) onChange?.(0);
                  else onChange?.(i + 1);
                }}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}
