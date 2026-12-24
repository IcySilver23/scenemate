import { Check, Tv } from 'lucide-react';

interface ServiceFilterBarProps {
  options: string[];
  selected: string[];
  loading?: boolean;
  onToggle: (name: string) => void;
  onClear: () => void;
  regionLabel: string;
}

/** "On my services" chips backed by the live TMDB region provider list. */
export function ServiceFilterBar({ options, selected, loading = false, onToggle, onClear, regionLabel }: ServiceFilterBarProps) {
  if (loading && options.length === 0) {
    return <p className="text-[11.5px] text-faint">Loading streaming services for {regionLabel}…</p>;
  }
  if (options.length === 0) {
    return <p className="text-[11.5px] text-faint">No streaming service list is available for {regionLabel} right now.</p>;
  }
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
          <Tv size={12} className="text-brand" /> On my services
        </span>
        {selected.length > 0 && (
          <button type="button" onClick={onClear} className="text-[11px] font-semibold text-faint hover:text-cream">Clear</button>
        )}
      </div>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {options.map((name) => {
          const active = selected.includes(name);
          return (
            <button
              key={name}
              type="button"
              onClick={() => onToggle(name)}
              className={`chip chip-sm shrink-0 ${active ? 'chip-active' : ''}`}
              aria-pressed={active}
            >
              {active && <Check size={12} />} {name}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
        {selected.length
          ? `Only titles available on ${selected.join(' or ')} in ${regionLabel}. Uses live TMDB availability.`
          : `Pick the services you have in ${regionLabel} to filter titles by live TMDB availability.`}
      </p>
    </div>
  );
}
