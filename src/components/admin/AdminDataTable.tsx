import { useId, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Filter,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { useAdminOptional } from './AdminContext';
import { exportToCsv, formatNumber } from './adminUtils';

export interface TableColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number | boolean | null | undefined;
  exportValue?: (row: T) => string | number | boolean | null | undefined;
  render: (row: T) => ReactNode;
  align?: 'left' | 'right' | 'center';
  isRowHeader?: boolean;
  numeric?: boolean;
  className?: string;
}

export interface TableFilterConfig<T> {
  key: string;
  label: string;
  options: { value: string; label: string }[];
  predicate: (row: T, selectedValue: string) => boolean;
}

export interface BulkAction<T> {
  label: string;
  icon?: ReactNode;
  variant?: 'default' | 'danger' | 'primary' | 'amber';
  disabled?: boolean;
  onClick: (selectedRows: T[], clearSelection: () => void) => void | Promise<void>;
}

export interface AdminDataTableProps<T> {
  caption: string;
  data: T[];
  columns: TableColumn<T>[];
  getRowId: (row: T) => string;
  loading?: boolean;
  searchPlaceholder?: string;
  searchAccessor?: (row: T) => string;
  filters?: TableFilterConfig<T>[];
  dateAccessor?: (row: T) => string | null | undefined;
  dateFilterLabel?: string;
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
  defaultPageSize?: 10 | 25 | 50 | 100;
  enableSelection?: boolean;
  bulkActions?: BulkAction<T>[];
  csvFilename?: string;
  toolbarExtra?: ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  compact?: boolean;
}

const PAGE_SIZES = [10, 25, 50, 100] as const;

export function AdminDataTable<T>({
  caption,
  data,
  columns,
  getRowId,
  loading = false,
  searchPlaceholder = 'Search records…',
  searchAccessor,
  filters = [],
  dateAccessor,
  dateFilterLabel = 'Date Range',
  defaultSortKey,
  defaultSortDir = 'desc',
  defaultPageSize = 25,
  enableSelection = true,
  bulkActions = [],
  csvFilename,
  toolbarExtra,
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try adjusting your search criteria, date range, or active filters.',
  compact,
}: AdminDataTableProps<T>) {
  const adminCtx = useAdminOptional();
  const isCompact = compact ?? adminCtx?.density === 'compact';

  const captionId = useId();
  const searchInputId = useId();
  const pageSizeId = useId();
  const dateFromId = useId();
  const dateToId = useId();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterValues, setFilterValues] = useState<Record<string, string>>({});
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey ?? null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  const [page, setPage] = useState<number>(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [busyBulkLabel, setBusyBulkLabel] = useState<string | null>(null);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (searchQuery.trim()) count += 1;
    if (dateFrom) count += 1;
    if (dateTo) count += 1;
    for (const val of Object.values(filterValues)) {
      if (val && val !== 'all') count += 1;
    }
    return count;
  }, [searchQuery, dateFrom, dateTo, filterValues]);

  const filteredData = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toMs = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    return data.filter((row) => {
      if (q) {
        const haystack = searchAccessor
          ? searchAccessor(row).toLowerCase()
          : JSON.stringify(row).toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      for (const filter of filters) {
        const selected = filterValues[filter.key];
        if (selected && selected !== 'all' && !filter.predicate(row, selected)) {
          return false;
        }
      }

      if (dateAccessor && (fromMs !== null || toMs !== null)) {
        const raw = dateAccessor(row);
        if (!raw) return false;
        const rowMs = new Date(raw).getTime();
        if (Number.isNaN(rowMs)) return false;
        if (fromMs !== null && rowMs < fromMs) return false;
        if (toMs !== null && rowMs > toMs) return false;
      }

      return true;
    });
  }, [data, searchQuery, searchAccessor, filters, filterValues, dateAccessor, dateFrom, dateTo]);

  const sortedData = useMemo(() => {
    if (!sortKey) return filteredData;
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return filteredData;

    const copy = [...filteredData];
    copy.sort((a, b) => {
      const aVal = col.sortValue
        ? col.sortValue(a)
        : ((a as Record<string, unknown>)[col.key] as string | number | boolean | null | undefined);
      const bVal = col.sortValue
        ? col.sortValue(b)
        : ((b as Record<string, unknown>)[col.key] as string | number | boolean | null | undefined);

      if (aVal === bVal) return 0;
      if (aVal === null || aVal === undefined || aVal === '') return 1;
      if (bVal === null || bVal === undefined || bVal === '') return -1;

      let cmp = 0;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        cmp = aVal - bVal;
      } else if (typeof aVal === 'boolean' && typeof bVal === 'boolean') {
        cmp = Number(aVal) - Number(bVal);
      } else {
        cmp = String(aVal).localeCompare(String(bVal), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filteredData, sortKey, sortDir, columns]);

  const totalItems = sortedData.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalItems);
  const pageRows = sortedData.slice(startIdx, endIdx);

  const selectedRows = useMemo(
    () => sortedData.filter((row) => selectedIds.has(getRowId(row))),
    [sortedData, selectedIds, getRowId]
  );

  const allPageSelected =
    pageRows.length > 0 && pageRows.every((row) => selectedIds.has(getRowId(row)));
  const allFilteredSelected =
    sortedData.length > 0 && selectedRows.length === sortedData.length;

  const toggleSort = (key: string) => {
    setPage(1);
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const toggleSelectAllOnPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageRows.forEach((row) => next.delete(getRowId(row)));
      } else {
        pageRows.forEach((row) => next.add(getRowId(row)));
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(sortedData.map((row) => getRowId(row))));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearFilters = () => {
    setSearchQuery('');
    setFilterValues({});
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const exportRowsToCsv = (sourceRows: T[], suffix = '') => {
    const exportCols = columns.filter((col) => col.key !== 'actions');
    const headers = exportCols.map((col) => col.label);
    const matrix = sourceRows.map((row) =>
      exportCols.map((col) => {
        if (col.exportValue) return col.exportValue(row);
        if (col.sortValue) return col.sortValue(row);
        const raw = (row as Record<string, unknown>)[col.key];
        if (Array.isArray(raw)) return raw.join('; ');
        if (raw && typeof raw === 'object') return JSON.stringify(raw);
        return raw as string | number | boolean | null | undefined;
      })
    );
    const baseName =
      csvFilename?.replace(/\.csv$/i, '') ||
      `${caption.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}`;
    exportToCsv(`${baseName}${suffix}.csv`, headers, matrix);
  };

  const runBulkAction = async (action: BulkAction<T>) => {
    if (busyBulkLabel || action.disabled) return;
    setBusyBulkLabel(action.label);
    try {
      await action.onClick(selectedRows, clearSelection);
    } finally {
      setBusyBulkLabel(null);
    }
  };

  const cellPad = isCompact ? 'px-3 py-2' : 'px-4 py-3';

  return (
    <div className="space-y-3">
      {/* Search, Advanced Filters & Export Toolbar */}
      <search className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          {/* Instant Search */}
          <div className="flex-1 min-w-[220px]">
            <label htmlFor={searchInputId} className="block text-xs font-semibold text-slate-600 mb-1">
              Search
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                id={searchInputId}
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={searchPlaceholder}
                autoComplete="off"
                className="w-full min-h-[44px] pl-9 pr-11 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  aria-label="Clear search query"
                  className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 text-slate-500 hover:text-slate-800 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Multi-Field Dropdown Filters */}
          {filters.map((filter) => {
            const selectId = `${captionId}-filter-${filter.key}`;
            return (
              <div key={filter.key} className="min-w-[155px]">
                <label htmlFor={selectId} className="block text-xs font-semibold text-slate-600 mb-1">
                  {filter.label}
                </label>
                <select
                  id={selectId}
                  value={filterValues[filter.key] ?? 'all'}
                  onChange={(e) => {
                    setFilterValues((prev) => ({ ...prev, [filter.key]: e.target.value }));
                    setPage(1);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="all">All {filter.label}</option>
                  {filter.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}

          {/* Optional Date Range Filter */}
          {dateAccessor && (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor={dateFromId} className="block text-xs font-semibold text-slate-600 mb-1">
                  {dateFilterLabel} From
                </label>
                <input
                  id={dateFromId}
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setDateFrom(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
              <div>
                <label htmlFor={dateToId} className="block text-xs font-semibold text-slate-600 mb-1">
                  To
                </label>
                <input
                  id={dateToId}
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setDateTo(e.target.value);
                    setPage(1);
                  }}
                  className="min-h-[44px] px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                />
              </div>
            </div>
          )}

          {/* Toolbar Actions */}
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Filter className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Reset ({activeFilterCount})
              </button>
            )}
            <button
              type="button"
              onClick={() => exportRowsToCsv(sortedData)}
              disabled={sortedData.length === 0}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              Export Filtered CSV
            </button>
            {toolbarExtra}
          </div>
        </div>
      </search>

      {/* Sticky Elevated Bulk Action Bar */}
      {enableSelection && selectedRows.length > 0 && (
        <div
          role="region"
          aria-label="Bulk selection actions"
          className="sticky top-[4.25rem] z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[#0C6460]/40 bg-[#024526] text-white shadow-md"
        >
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold tabular-nums">
              <CheckSquare className="w-4 h-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {formatNumber(selectedRows.length)} of {formatNumber(sortedData.length)} selected
              </span>
            </span>
            {!allFilteredSelected && sortedData.length > pageRows.length && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="inline-flex items-center underline underline-offset-2 text-emerald-100 hover:text-white font-medium min-h-[44px] px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                Select all {formatNumber(sortedData.length)} matching
              </button>
            )}
            <button
              type="button"
              onClick={clearSelection}
              className="inline-flex items-center text-emerald-100/90 hover:text-white font-medium min-h-[44px] px-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              Clear selection
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {bulkActions.map((action) => {
              const isBusy = busyBulkLabel === action.label;
              const cls =
                action.variant === 'danger'
                  ? 'bg-red-700 hover:bg-red-800 text-white border border-red-600'
                  : action.variant === 'amber'
                    ? 'bg-[#B45309] hover:bg-[#92400E] text-white border border-amber-700'
                    : action.variant === 'primary'
                      ? 'bg-[#0C6460] hover:bg-[#094F4C] text-white border border-emerald-400/30'
                      : 'bg-white text-slate-900 hover:bg-slate-100 border border-white/80';
              return (
                <button
                  key={action.label}
                  type="button"
                  disabled={Boolean(busyBulkLabel) || action.disabled}
                  onClick={() => void runBulkAction(action)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${cls}`}
                >
                  {isBusy ? (
                    <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    action.icon
                  )}
                  <span>{isBusy ? `${action.label}…` : action.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              disabled={Boolean(busyBulkLabel)}
              onClick={() => exportRowsToCsv(selectedRows, '-selected')}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/25 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Export Selected CSV
            </button>
          </div>
        </div>
      )}

      {/* Container-Query Responsive Semantic Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        data-stack-mobile="true"
        className="table-wrapper shadow-xs"
      >
        <table className="text-sm text-left">
          <caption id={captionId} className="visually-hidden">
            {caption}
          </caption>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              {enableSelection && (
                <th scope="col" className="w-11 px-3 py-3 border-b border-slate-200">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectAllOnPage}
                    aria-label={`Select all rows on page ${safePage}`}
                    className="w-4 h-4 rounded border-slate-400 accent-[#0C6460] cursor-pointer"
                  />
                </th>
              )}
              {columns.map((col) => {
                const isSorted = sortKey === col.key;
                const ariaSort: 'ascending' | 'descending' | 'none' = isSorted
                  ? sortDir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none';
                const alignCls =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left';

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={col.sortable ? ariaSort : undefined}
                    className={`px-4 py-3 border-b border-slate-200 whitespace-nowrap ${alignCls} ${col.className ?? ''}`}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1.5 min-h-[32px] font-semibold uppercase tracking-wide text-slate-700 hover:text-[#0C6460] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] rounded px-1 -mx-1 ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        {isSorted ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <ArrowDown className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 bg-white">
            {loading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx}>
                  {enableSelection && (
                    <td className="px-3 py-3.5">
                      <div className="w-4 h-4 rounded bg-slate-200 motion-safe:animate-pulse" />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3.5">
                      <div className="h-4 bg-slate-100 rounded w-3/4 motion-safe:animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (enableSelection ? 1 : 0)}
                  className="px-6 py-12 text-center"
                >
                  <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
                  <p className="text-xs text-slate-600 mt-1">{emptyDescription}</p>
                </td>
              </tr>
            ) : (
              pageRows.map((row) => {
                const rowId = getRowId(row);
                const isSelected = selectedIds.has(rowId);

                return (
                  <tr
                    key={rowId}
                    className={`hover:bg-slate-50/90 transition-colors ${isSelected ? 'bg-[#EFFDFC]/80' : ''}`}
                  >
                    {enableSelection && (
                      <td data-label="Select" className="px-3 py-3 align-middle">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleRowSelection(rowId)}
                          aria-label={`Select row ${rowId}`}
                          className="w-4 h-4 rounded border-slate-400 accent-[#0C6460] cursor-pointer"
                        />
                      </td>
                    )}
                    {columns.map((col) => {
                      const alignCls =
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left';
                      const numCls = col.numeric ? 'tabular-nums' : '';

                      if (col.isRowHeader) {
                        return (
                          <th
                            key={col.key}
                            scope="row"
                            className={`${cellPad} font-medium text-slate-900 align-middle ${alignCls} ${numCls} ${col.className ?? ''}`}
                          >
                            {col.render(row)}
                          </th>
                        );
                      }

                      return (
                        <td
                          key={col.key}
                          data-label={col.label}
                          className={`${cellPad} text-slate-700 align-middle ${alignCls} ${numCls} ${col.className ?? ''}`}
                        >
                          {col.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination & Selectable Page Size Footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
          <span>
            {totalItems === 0
              ? 'Showing 0 of 0'
              : `Showing ${formatNumber(startIdx + 1)}–${formatNumber(endIdx)} of ${formatNumber(totalItems)}`}
          </span>

          <div className="flex items-center gap-2">
            <label htmlFor={pageSizeId} className="font-medium text-slate-600">
              Rows per page
            </label>
            <select
              id={pageSizeId}
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        </div>

        <nav aria-label={`${caption} pagination`} className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage(1)}
            aria-label="First page"
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <ChevronsLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <span className="px-3 text-xs font-semibold text-slate-700 tabular-nums">
            Page {formatNumber(safePage)} of {formatNumber(totalPages)}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Next page"
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <ChevronRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage(totalPages)}
            aria-label="Last page"
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <ChevronsRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  );
}
