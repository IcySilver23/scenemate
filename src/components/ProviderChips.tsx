import type { Provider } from '../types';
import { providerLogoUrl } from '../lib/movieService';
import { providerColor } from '../lib/format';

interface ProviderChipsProps {
  providers: Provider[];
  max?: number;
  compact?: boolean;
  className?: string;
  emptyLabel?: string;
}

export function ProviderChips({ providers, max = 3, compact = false, className = '', emptyLabel = 'Not listed' }: ProviderChipsProps) {
  const shown = providers.slice(0, max);
  const rest = providers.length - shown.length;
  if (!providers.length) {
    return <span className={`text-xs text-faint ${className}`}>{emptyLabel}</span>;
  }
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {shown.map((p) => {
        const logo = providerLogoUrl(p);
        return (
          <span
            key={p.name}
            className={`inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.055] font-semibold text-cream/85 ${compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'}`}
          >
            {logo ? (
              <img src={logo} alt="" className="h-4 w-4 rounded-[4px] object-cover" loading="lazy" />
            ) : (
              <span className="h-2 w-2 rounded-full" style={{ background: providerColor(p.name) }} />
            )}
            {p.name}
          </span>
        );
      })}
      {rest > 0 && <span className="text-[11px] font-semibold text-faint">+{rest}</span>}
    </div>
  );
}
