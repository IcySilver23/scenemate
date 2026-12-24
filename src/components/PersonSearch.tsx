import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';

interface PersonSearchProps {
  id: string;
  label: string;
  hint?: string;
  people: string[];
  selected: string[];
  onChange: (next: string[]) => void;
}

export function PersonSearch({ id, label, hint, people, selected, onChange }: PersonSearchProps) {
  const listId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const chosen = new Set(selected.map((name) => name.toLowerCase()));
    return people
      .filter((name) => !chosen.has(name.toLowerCase()) && name.toLowerCase().includes(q))
      .sort((a, b) => Number(!a.toLowerCase().startsWith(q)) - Number(!b.toLowerCase().startsWith(q)))
      .slice(0, 8);
  }, [people, query, selected]);

  function addPerson(rawName: string) {
    const name = rawName.trim();
    if (!name) return;
    if (!selected.some((person) => person.toLowerCase() === name.toLowerCase())) {
      onChange([...selected, name]);
    }
    setQuery('');
    setActiveIndex(0);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      if (!matches.length) return;
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(matches.length - 1, index + 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      if (!matches.length) return;
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const pick = matches[activeIndex] || matches[0] || query.trim();
      if (pick) addPerson(pick);
      return;
    }
    if (event.key === 'Escape') {
      setQuery('');
      setOpen(false);
    }
  }

  const trimmedQuery = query.trim();

  return (
    <div>
      <label htmlFor={id} className="field-label">{label}</label>
      {hint && <p className="mb-2 text-[11px] text-faint">{hint}</p>}
      <div
        ref={wrapperRef}
        className="relative"
        onBlur={(event) => {
          if (!wrapperRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
        }}
      >
        <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
        <input
          id={id}
          className="field !py-2.5 !pl-10 !pr-10"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={`Search ${label.toLowerCase()}…`}
          autoComplete="off"
          role="combobox"
          aria-expanded={open && (matches.length > 0 || Boolean(trimmedQuery))}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={matches[activeIndex] ? `${listId}-${activeIndex}` : undefined}
        />
        {query && (
          <button
            type="button"
            onClick={() => { setQuery(''); setOpen(false); setActiveIndex(0); }}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-faint hover:text-cream"
            aria-label={`Clear ${label.toLowerCase()} search`}
          >
            <X size={14} />
          </button>
        )}
        {open && trimmedQuery && (
          <div id={listId} role="listbox" aria-label={`${label} suggestions`} className="mt-1.5 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#17171f] p-1 shadow-xl">
            {matches.length > 0 ? (
              <>
                {matches.map((name, index) => (
                  <button
                    key={name}
                    id={`${listId}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => addPerson(name)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold transition-colors ${index === activeIndex ? 'bg-brand/15 text-cream' : 'text-cream/80 hover:bg-white/[0.05]'}`}
                  >
                    <span className="truncate">{name}</span>
                    <span className="shrink-0 text-[10px] text-faint">Enter</span>
                  </button>
                ))}
                <p className="px-3 py-1.5 text-[10.5px] text-faint">Press Enter to add the highlighted name.</p>
              </>
            ) : (
              <p className="px-3 py-2 text-[11.5px] leading-relaxed text-muted">
                No catalog match. Press Enter to add “{trimmedQuery}”.
              </p>
            )}
          </div>
        )}
      </div>
      {selected.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {selected.map((name) => (
            <span key={name} className="chip chip-sm chip-active !cursor-default">
              {name}
              <button
                type="button"
                onClick={() => onChange(selected.filter((person) => person !== name))}
                className="ml-0.5 rounded-full p-0.5 hover:bg-white/10"
                aria-label={`Remove ${name}`}
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
