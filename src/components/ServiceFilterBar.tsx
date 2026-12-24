import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Tv } from 'lucide-react';

interface ServiceFilterBarProps {
  options: string[];
  selected: string[];
  loading?: boolean;
  live?: boolean;
  onToggle: (name: string) => void;
  onClear: () => void;
  regionLabel: string;
}

/** "On my services" chips backed by the TMDB region provider list (or demo samples). Collapsed by default. */
export function ServiceFilterBar({ options, selected, loading = false, live = true, onToggle, onClear, regionLabel }: ServiceFilterBarProps) {
  const [open, setOpen] = useState(false);
  if (loading && options.length === 0) {
    return <p className="text-[11.5px] text-faint">Loading streaming services for {regionLabel}…</p>;
  }
  if (options.length === 0) {
    return <p className="text-[11.5px] text-faint">No streaming service list is available for {regionLabel} right now.</p>;
  }
  const summary = selected.length === 0
    ? 'Choose your services'
    : selected.length <= 2
      ? selected.join(' + ')
      : `${selected.length} services selected`;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-controls="service-filter-panel"
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
            <Tv size={12} className="text-brand" /> On my services
          </span>
          <span className="truncate text-[11.5px] font-semibold text-faint">· {summary}</span>
          {open ? <ChevronUp size={14} className="shrink-0 text-faint" /> : <ChevronDown size={14} className="shrink-0 text-faint" />}
        </button>
        {selected.length > 0 && (
          <button type="button" onClick={onClear} className="shrink-0 text-[11px] font-semibold text-faint hover:text-cream">Clear</button>
        )}
      </div>
      {open && (
        <div id="service-filter-panel" className="mt-2">
          <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto pr-1 pb-1">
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
              ? `Only titles available on ${selected.join(' or ')} in ${regionLabel}. ${live ? 'Uses live TMDB availability.' : 'Uses sample regional availability.'}`
              : `Pick the services you have in ${regionLabel} to filter titles by ${live ? 'live TMDB' : 'sample regional'} availability.`}
          </p>
        </div>
      )}
    </div>
  );
}
