import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Briefcase,
  Calendar,
  Compass,
  FileText,
  GraduationCap,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

interface SearchResult {
  entity_type: string;
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  category: string | null;
  url_path: string;
  cover_image_url: string | null;
  published_or_start_at: string | null;
  score: number;
}

const ENTITY_META: Record<string, { label: string; icon: typeof Compass }> = {
  service: { label: 'Service', icon: Compass },
  academy_program: { label: 'TSL Academy', icon: GraduationCap },
  event: { label: 'Event', icon: Calendar },
  news_article: { label: 'Insight', icon: FileText },
  career: { label: 'Career', icon: Briefcase },
};

const SUGGESTED_QUERIES = ['IFRS S1', 'Scope 1 & 2', 'Limited Assurance', 'Accra Workshop', 'ESG Analyst'];

export function SearchModal() {
  const { searchOpen, searchInitialQuery, closeSearch } = useCms();
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const headingId = useId();
  const inputId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  useModalDialog(dialogRef, searchOpen, closeSearch, { lightDismiss: true });

  useEffect(() => {
    if (searchOpen) {
      setQuery(searchInitialQuery);
      setActiveIndex(-1);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [searchOpen, searchInitialQuery]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [results]);

  useEffect(() => {
    if (activeIndex >= 0) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      const chosen = results[activeIndex];
      closeSearch();
      navigate(chosen.url_path);
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (!searchOpen || trimmed.length < 2) {
      setResults([]);
      setHasSearched(false);
      setError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        if (!isSupabaseConfigured) {
          setResults([]);
          setHasSearched(true);
          return;
        }
        const { data, error: rpcError } = await supabase.rpc('search_tsl_content', {
          query_text: trimmed,
          max_results: 12,
        });
        if (cancelled) return;
        if (rpcError) {
          setError('Search could not be completed right now. Please try again.');
          setResults([]);
        } else {
          const normalized = (data ?? []).map((item) => ({
            ...item,
            url_path: item.url_path.startsWith('/news/')
              ? item.url_path.replace('/news/', '/insights/')
              : item.url_path,
          }));
          setResults(normalized);
        }
        setHasSearched(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, searchOpen]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      className="w-full max-w-2xl p-0"
      {...getClosedByProps('any')}
    >
      <div className="flex max-h-[85dvh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 id={headingId} className="text-base font-bold text-slate-900">
            Search TSL Sustainability &amp; TSL Academy
          </h2>
          <button
            type="button"
            onClick={closeSearch}
            aria-label="Close search dialog"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <search className="border-b border-slate-200 bg-slate-50 px-5 py-4">
          <form onSubmit={(e) => e.preventDefault()} className="relative">
            <label htmlFor={inputId} className="visually-hidden">
              Search services, academy programs, events, insights, and careers
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-500"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id={inputId}
              name="q"
              type="search"
              role="combobox"
              aria-expanded={results.length > 0}
              aria-controls={results.length > 0 ? listboxId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={
                activeIndex >= 0 && results[activeIndex]
                  ? `${listboxId}-opt-${activeIndex}`
                  : undefined
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search IFRS S1/S2, Scope 1 & 2, workshops, careers…"
              enterKeyHint="search"
              autoComplete="off"
              className="w-full rounded-xl border border-slate-300 bg-white py-3 pr-10 pl-11 text-base text-slate-900 placeholder:text-slate-500 focus:border-[#0C6460]"
            />
            {loading ? (
              <Loader2
                className="absolute top-1/2 right-3.5 h-5 w-5 -translate-y-1/2 text-[#0C6460] motion-safe:animate-spin"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : null}
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Quick topics:</span>
            {SUGGESTED_QUERIES.map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => setQuery(topic)}
                className="inline-flex min-h-11 items-center rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#0C6460]"
              >
                {topic}
              </button>
            ))}
          </div>
        </search>

        <div className="flex-1 overflow-y-auto p-5" aria-live="polite">
          {error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </p>
          ) : null}

          {!hasSearched && !loading ? (
            <p className="py-6 text-center text-sm text-slate-600">
              Enter at least 2 characters to search published advisory services, TSL Academy
              programs, workshops, technical memos, and open roles.
            </p>
          ) : null}

          {hasSearched && !loading && results.length === 0 && !error ? (
            <div className="py-8 text-center">
              <p className="text-sm font-semibold text-slate-900">
                No published entries matched “{query.trim()}”.
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Try broader terms such as IFRS, ESG, assurance, workshop, or Accra.
              </p>
            </div>
          ) : null}

          {results.length > 0 ? (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Search results"
              className="divide-y divide-slate-100"
            >
              {results.map((item, idx) => {
                const meta = ENTITY_META[item.entity_type] ?? {
                  label: item.entity_type,
                  icon: Compass,
                };
                const Icon = meta.icon;
                const isActive = activeIndex === idx;
                return (
                  <li
                    key={`${item.entity_type}-${item.id}`}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isActive}
                  >
                    <Link
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      to={item.url_path}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={closeSearch}
                      className={`group flex min-h-11 items-start gap-3.5 rounded-xl px-3 py-3.5 transition-colors ${
                        isActive ? 'bg-[#EFFDFC] ring-1 ring-[#0C6460]/30' : 'hover:bg-[#EFFDFC]'
                      }`}
                    >
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0C6460]/10 text-[#0C6460]">
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                            {meta.label}
                          </span>
                          {item.category ? (
                            <span className="text-xs text-slate-500">{item.category}</span>
                          ) : null}
                        </div>
                        <p
                          className={`mt-1 truncate text-sm font-semibold ${
                            isActive ? 'text-[#0C6460]' : 'text-slate-900 group-hover:text-[#0C6460]'
                          }`}
                        >
                          {item.title}
                        </p>
                        {item.summary ? (
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {item.summary}
                          </p>
                        ) : null}
                      </div>
                      <ArrowUpRight
                        className={`mt-1 h-4 w-4 shrink-0 transition-colors ${
                          isActive ? 'text-[#0C6460]' : 'text-slate-400 group-hover:text-[#0C6460]'
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
