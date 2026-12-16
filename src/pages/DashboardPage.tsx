import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  Search,
  Receipt,
  Pencil,
  Trash2,
  Sparkles,
  Repeat,
  Calendar,
  Gift,
  Package,
  X,
  SlidersHorizontal,
  ChevronDown,
  RotateCcw,
  Check,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { deleteReceiptFiles } from '../lib/ai';
import {
  CategoryIcon,
  formatCurrency,
  formatDateDE,
} from '../lib/icons';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { QuickBookingModal, type QuickBookingPrefill } from '../components/QuickBookingModal';
import type { CategoryBucket, Transaction } from '../types/database';

type BucketFilter = 'all' | CategoryBucket;
type TimeframeFilter = 'all' | 'this_month' | 'last_3_months' | 'this_year' | `year:${string}`;

export function DashboardPage() {
  const {
    childrenList,
    bucketsList,
    categories,
    sourcesList,
    getSourceLabel,
    paymentMethodsList,
    getPaymentMethod,
    transactions,
    loading,
    refreshData,
    showToast,
    confirmAction,
  } = useData();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const tooltipContentStyle = {
    borderRadius: '12px',
    border: isDark ? '1px solid rgba(148, 163, 184, 0.25)' : '1px solid #e2e8f0',
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    color: isDark ? '#f8fafc' : '#0f172a',
    boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
  };

  const tooltipLabelStyle = {
    color: isDark ? '#f8fafc' : '#0f172a',
    fontWeight: 700,
    marginBottom: '4px',
  };

  const [bucketFilter, setBucketFilter] = useState<BucketFilter>('all');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement>(null);
  const [excludedSources, setExcludedSources] = useState<string[]>([]);
  const [excludedChildIds, setExcludedChildIds] = useState<string[]>([]);
  const [showCash, setShowCash] = useState(true);
  const [showInKind, setShowInKind] = useState(true);
  const [onlyGifts, setOnlyGifts] = useState(false);
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewReceiptPath, setPreviewReceiptPath] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [balancePrefill, setBalancePrefill] = useState<QuickBookingPrefill | null>(null);

  useEffect(() => {
    if (!categoryDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        categoryDropdownRef.current &&
        !categoryDropdownRef.current.contains(e.target as Node)
      ) {
        setCategoryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [categoryDropdownOpen]);

  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  const activeExtraFilterCount =
    (bucketFilter !== 'all' ? 1 : 0) +
    (excludedSources.length > 0 ? 1 : 0) +
    (!showCash || !showInKind ? 1 : 0) +
    (onlyGifts ? 1 : 0) +
    (paymentMethodFilter !== 'all' ? 1 : 0);

  const hasAnyFilter =
    timeframe !== 'all' ||
    selectedCategoryIds.length > 0 ||
    excludedChildIds.length > 0 ||
    activeExtraFilterCount > 0 ||
    searchQuery.trim() !== '';

  const resetAllFilters = () => {
    setTimeframe('all');
    setSelectedCategoryIds([]);
    setBucketFilter('all');
    setExcludedSources([]);
    setExcludedChildIds([]);
    setShowCash(true);
    setShowInKind(true);
    setOnlyGifts(false);
    setPaymentMethodFilter('all');
    setSearchQuery('');
  };

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const childMap = useMemo(
    () => new Map(childrenList.map((c) => [c.id, c])),
    [childrenList]
  );

  const toggleSource = (srcKey: string) => {
    setExcludedSources((prev) => {
      if (prev.includes(srcKey)) {
        return prev.filter((k) => k !== srcKey);
      }
      // Mindestens eine Quelle aktiv lassen
      const remaining = sourcesList.filter((s) => s.key !== srcKey && !prev.includes(s.key));
      if (remaining.length === 0) return prev;
      return [...prev, srcKey];
    });
  };

  const toggleChild = (childId: string) => {
    setExcludedChildIds((prev) => {
      if (prev.includes(childId)) {
        return prev.filter((id) => id !== childId);
      }
      // Mindestens ein Kind aktiv lassen
      const remaining = childrenList.filter((c) => c.id !== childId && !prev.includes(c.id));
      if (remaining.length === 0) return prev;
      return [...prev, childId];
    });
  };

  const visibleChildren = useMemo(
    () => childrenList.filter((c) => !excludedChildIds.includes(c.id)),
    [childrenList, excludedChildIds]
  );

  const pastYears = useMemo(() => {
    const currentYear = String(new Date().getFullYear());
    const years = new Set<string>();
    for (const tx of transactions) {
      const y = tx.date.slice(0, 4);
      if (y && y !== currentYear) years.add(y);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currentYear = String(now.getFullYear());
    const threeMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 2, 1)
      .toISOString()
      .slice(0, 10);

    return transactions.filter((tx) => {
      if (excludedSources.includes(tx.source)) return false;
      if (excludedChildIds.includes(tx.child_id)) return false;
      if (!showCash && !tx.is_in_kind) return false;
      if (!showInKind && tx.is_in_kind) return false;
      if (onlyGifts && !tx.is_gift) return false;
      if (paymentMethodFilter !== 'all' && tx.payment_method !== paymentMethodFilter) {
        return false;
      }

      if (bucketFilter !== 'all') {
        const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
        if (!cat || cat.bucket !== bucketFilter) return false;
      }

      if (
        selectedCategoryIds.length > 0 &&
        (!tx.category_id || !selectedCategoryIds.includes(tx.category_id))
      ) {
        return false;
      }

      if (timeframe === 'this_month' && !tx.date.startsWith(currentMonth)) {
        return false;
      }
      if (timeframe === 'this_year' && !tx.date.startsWith(currentYear)) {
        return false;
      }
      if (timeframe === 'last_3_months' && tx.date < threeMonthsAgo) {
        return false;
      }
      if (timeframe.startsWith('year:') && !tx.date.startsWith(timeframe.slice(5))) {
        return false;
      }

      return true;
    });
  }, [
    transactions,
    excludedSources,
    excludedChildIds,
    showCash,
    showInKind,
    onlyGifts,
    paymentMethodFilter,
    bucketFilter,
    selectedCategoryIds,
    timeframe,
    categoryMap,
  ]);

  const historyTransactions = useMemo(() => {
    if (!searchQuery.trim()) return filteredTransactions;
    const q = searchQuery.toLowerCase();
    return filteredTransactions.filter((tx) => {
      const childName = childMap.get(tx.child_id)?.name.toLowerCase() ?? '';
      const catName =
        (tx.category_id ? categoryMap.get(tx.category_id)?.name : '')?.toLowerCase() ?? '';
      const note = tx.note?.toLowerCase() ?? '';
      return childName.includes(q) || catName.includes(q) || note.includes(q);
    });
  }, [filteredTransactions, searchQuery, categoryMap, childMap]);

  // Saldo pro Kind
  const totalsByChild = useMemo(() => {
    const totals = new Map<string, number>();
    for (const c of childrenList) totals.set(c.id, 0);
    for (const tx of filteredTransactions) {
      totals.set(tx.child_id, (totals.get(tx.child_id) ?? 0) + tx.total_amount);
    }
    return totals;
  }, [childrenList, filteredTransactions]);

  const balanceSummary = useMemo(() => {
    if (childrenList.length < 2) return null;
    const [c1, c2] = childrenList;
    const t1 = totalsByChild.get(c1.id) ?? 0;
    const t2 = totalsByChild.get(c2.id) ?? 0;
    const diff = Math.abs(t1 - t2);
    if (diff < 0.01) {
      return {
        text: 'Perfekt ausgeglichen (0,00 € Differenz)',
        aheadChild: null,
        behindChild: null,
        diff: 0,
      };
    }
    const ahead = t1 > t2 ? c1 : c2;
    const behind = t1 > t2 ? c2 : c1;
    return {
      text: `${ahead.name} hat aktuell ${formatCurrency(diff, 0)} mehr erhalten`,
      aheadChild: ahead,
      behindChild: behind,
      diff,
    };
  }, [childrenList, totalsByChild]);

  // Gruppiertes Balkendiagramm nach Kategorie
  const categoryChartData = useMemo(() => {
    if (childrenList.length === 0) return [];
    const grouped = new Map<string, Record<string, string | number>>();

    for (const tx of filteredTransactions) {
      const catName =
        (tx.category_id ? categoryMap.get(tx.category_id)?.name : null) || 'Sonstiges';
      if (!grouped.has(catName)) {
        const init: Record<string, string | number> = { category: catName };
        for (const c of childrenList) init[c.name] = 0;
        grouped.set(catName, init);
      }
      const entry = grouped.get(catName)!;
      const child = childMap.get(tx.child_id);
      if (child) {
        entry[child.name] = Number(
          ((Number(entry[child.name]) || 0) + tx.total_amount).toFixed(2)
        );
      }
    }

    return Array.from(grouped.values());
  }, [filteredTransactions, childrenList, categoryMap, childMap]);

  // Kumuliertes Liniendiagramm über die Zeit (monatlich)
  const cumulativeChartData = useMemo(() => {
    if (childrenList.length === 0 || filteredTransactions.length === 0) return [];

    const monthlyMap = new Map<string, Map<string, number>>();
    for (const tx of filteredTransactions) {
      const month = tx.date.slice(0, 7);
      if (!monthlyMap.has(month)) monthlyMap.set(month, new Map());
      const m = monthlyMap.get(month)!;
      m.set(tx.child_id, (m.get(tx.child_id) ?? 0) + tx.total_amount);
    }

    const sortedMonths = Array.from(monthlyMap.keys()).sort();
    const runningTotals = new Map<string, number>();
    for (const c of childrenList) runningTotals.set(c.id, 0);

    return sortedMonths.map((month) => {
      const monthData = monthlyMap.get(month)!;
      const point: Record<string, string | number> = {
        month: `${month.slice(5, 7)}.${month.slice(0, 4)}`,
      };
      for (const c of childrenList) {
        const nextTotal = (runningTotals.get(c.id) ?? 0) + (monthData.get(c.id) ?? 0);
        runningTotals.set(c.id, nextTotal);
        point[c.name] = Number(nextTotal.toFixed(2));
      }
      return point;
    });
  }, [filteredTransactions, childrenList]);

  const handleDeleteTransaction = async (id: string) => {
    const ok = await confirmAction({
      title: 'Buchung löschen',
      message: 'Möchtest du diese Buchung wirklich unwiderruflich löschen?',
      confirmLabel: 'Löschen',
      variant: 'danger',
    });
    if (!ok) return;

    const targetTx = transactions.find((t) => t.id === id);
    const { error } = await supabase.from('transactions').delete().eq('id', id);
    if (error) {
      showToast(`Löschen fehlgeschlagen: ${error.message}`, 'error');
      return;
    }

    // Beleg aus Storage nur löschen, wenn keine andere Buchung darauf verweist
    if (targetTx?.receipt_path) {
      const stillReferenced = transactions.some(
        (t) => t.id !== id && t.receipt_path === targetTx.receipt_path
      );
      if (!stillReferenced) {
        await deleteReceiptFiles([targetTx.receipt_path]);
      }
    }

    showToast('Buchung gelöscht.', 'info');
    await refreshData();
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-36 rounded-3xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-64 rounded-3xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Saldo- & Ausgleichskarte */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-xs">
        {childrenList.length === 0 ? (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-sm">
            Bitte lege unter <strong>Einstellungen</strong> eure Kinder an, um zu starten.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              {childrenList.map((child) => {
                const sum = totalsByChild.get(child.id) ?? 0;
                const active = !excludedChildIds.includes(child.id);
                return (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => toggleChild(child.id)}
                    className={`text-left p-4 rounded-2xl border-2 flex items-center justify-between transition-all ${
                      active
                        ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-300 dark:border-slate-600 shadow-2xs'
                        : 'bg-slate-100/50 dark:bg-slate-900/50 border-slate-200/60 dark:border-slate-800/60 opacity-45 grayscale'
                    }`}
                    title={active ? `${child.name} ausblenden` : `${child.name} einblenden`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="w-3.5 h-10 rounded-full shrink-0"
                        style={{ backgroundColor: child.color_hex }}
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                          {child.name}
                        </p>
                        <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                          {formatCurrency(sum, 0)}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {balanceSummary && (
              <div
                className={`px-4 py-3 rounded-2xl text-sm font-semibold flex flex-wrap items-center justify-between gap-2 ${
                  balanceSummary.diff < 0.01
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800'
                }`}
              >
                <span>{balanceSummary.text}</span>
                {balanceSummary.behindChild && balanceSummary.diff >= 0.01 && (
                  <button
                    type="button"
                    onClick={() =>
                      setBalancePrefill({
                        childId: balanceSummary.behindChild!.id,
                        amount: balanceSummary.diff.toFixed(2),
                        note: 'Ausgleichszahlung',
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-2xs"
                  >
                    Differenz ausgleichen
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* Filterleiste */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Zeitraum direkt sichtbar */}
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value as TimeframeFilter)}
                className="text-xs sm:text-sm font-semibold bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
                aria-label="Zeitraum"
              >
                <option value="all">Gesamter Zeitraum</option>
                <option value="this_month">Dieser Monat</option>
                <option value="last_3_months">Letzte 3 Monate</option>
                <option value="this_year">Dieses Jahr ({new Date().getFullYear()})</option>
                {pastYears.map((y) => (
                  <option key={y} value={`year:${y}`}>
                    Jahr {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Kategorien Mehrfachauswahl-Dropdown */}
            <div className="relative" ref={categoryDropdownRef}>
              <button
                type="button"
                onClick={() => setCategoryDropdownOpen((prev) => !prev)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
                  selectedCategoryIds.length > 0
                    ? 'bg-blue-600 text-white border-transparent shadow-xs'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'
                }`}
              >
                <span>
                  {selectedCategoryIds.length === 0
                    ? 'Kategorien (Alle)'
                    : `Kategorien (${selectedCategoryIds.length})`}
                </span>
                <ChevronDown className="w-4 h-4 opacity-75" />
              </button>

              {categoryDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 max-h-72 overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-2 z-30 space-y-1">
                  <div className="flex items-center justify-between px-2 py-1 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
                    <span>Mehrfachauswahl</span>
                    {selectedCategoryIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategoryIds([])}
                        className="text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                      >
                        Alle zeigen
                      </button>
                    )}
                  </div>
                  {categories.map((cat) => {
                    const checked = selectedCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => toggleCategory(cat.id)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                          checked
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <CategoryIcon name={cat.icon} className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{cat.name}</span>
                        </span>
                        {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Weitere Filter Toggle */}
            <button
              type="button"
              onClick={() => setShowMoreFilters((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
                showMoreFilters || activeExtraFilterCount > 0
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Weitere Filter</span>
              {activeExtraFilterCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[11px] bg-blue-600 text-white">
                  {activeExtraFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Alle Filter zurücksetzen (immer zugänglich) */}
          <button
            type="button"
            onClick={resetAllFilters}
            disabled={!hasAnyFilter}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              hasAnyFilter
                ? 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                : 'bg-transparent text-slate-400 dark:text-slate-600 border-slate-200/60 dark:border-slate-800/60 opacity-50 cursor-not-allowed'
            }`}
            title="Alle Filter zurücksetzen"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Zurücksetzen</span>
          </button>
        </div>

        {/* Zugeklappter Bereich: Buckets, Geldquellen, Typ/Geschenk, Zahlungsmittel */}
        {showMoreFilters && (
          <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-3 shadow-xs">
            {/* Buckets */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'Alle Buckets' },
                ...bucketsList.map((b) => ({ id: b.key, label: b.label })),
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setBucketFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    bucketFilter === tab.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Quellen, Geld/Sachwert/Geschenk & Zahlungsmittel */}
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
              {sourcesList.map((src) => {
                const active = !excludedSources.includes(src.key);
                return (
                  <button
                    key={src.key}
                    type="button"
                    onClick={() => toggleSource(src.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {src.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  if (showCash && !showInKind) return;
                  setShowCash((prev) => !prev);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  showCash
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                Geld
              </button>

              <button
                type="button"
                onClick={() => {
                  if (showInKind && !showCash) return;
                  setShowInKind((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  showInKind
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Sachwert</span>
              </button>

              <button
                type="button"
                onClick={() => setOnlyGifts((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  onlyGifts
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span>Nur Geschenke</span>
              </button>

              <select
                value={paymentMethodFilter}
                onChange={(e) => setPaymentMethodFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none"
                aria-label="Nach Zahlungsmittel filtern"
              >
                <option value="all">Alle Zahlungsmittel</option>
                {paymentMethodsList.map((pm) => (
                  <option key={pm.key} value={pm.key}>
                    {pm.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </section>

      {/* Charts */}
      {filteredTransactions.length > 0 && childrenList.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Balkendiagramm nach Kategorie */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Vergleich nach Kategorie
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val))}
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  />
                  <Legend />
                  {visibleChildren.map((child) => (
                    <Bar
                      key={child.id}
                      dataKey={child.name}
                      fill={child.color_hex}
                      radius={[6, 6, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Kumuliertes Liniendiagramm */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Kumulierter Verlauf über Zeit
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={cumulativeChartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val))}
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  />
                  <Legend />
                  {visibleChildren.map((child) => (
                    <Line
                      key={child.id}
                      type="monotone"
                      dataKey={child.name}
                      stroke={child.color_hex}
                      strokeWidth={3}
                      dot={{ r: 4 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* Buchungshistorie */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Buchungshistorie
            </h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {historyTransactions.length}
            </span>
          </div>
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Suchen (Notiz, Kind, Kategorie)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-9 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors"
                aria-label="Suche löschen"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {historyTransactions.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
            Keine Buchungen für den aktuellen Filter gefunden.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {historyTransactions.map((tx) => {
              const child = childMap.get(tx.child_id);
              const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
              return (
                <div
                  key={tx.id}
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <CategoryIcon name={cat?.icon ?? 'Tag'} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {cat?.name ?? 'Kategorie'}
                        </span>
                        {child && (
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-full text-white"
                            style={{ backgroundColor: child.color_hex }}
                          >
                            {child.name}
                          </span>
                        )}
                        {tx.is_in_kind && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300"
                            title="Sachwert"
                          >
                            <Package className="w-3 h-3" /> Sachwert
                          </span>
                        )}
                        {tx.is_gift && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-pink-50 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300"
                            title="Geschenk"
                          >
                            <Gift className="w-3 h-3" /> Geschenk
                          </span>
                        )}
                        {tx.ai_extracted && (
                          <span
                            className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400"
                            title="Per KI erkannt"
                          >
                            <Sparkles className="w-3 h-3" /> KI
                          </span>
                        )}
                        {tx.is_recurring_instance && (
                          <span
                            className="inline-flex items-center justify-center p-1 rounded-md bg-emerald-800 dark:bg-emerald-900 text-emerald-50"
                            title="Dauerauftrag"
                            aria-label="Dauerauftrag"
                          >
                            <Repeat className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap break-words">
                        <span>
                          {formatDateDE(tx.date)} · {getSourceLabel(tx.source)}
                        </span>
                        {tx.payment_method && getPaymentMethod(tx.payment_method) && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium">
                            <CategoryIcon
                              name={getPaymentMethod(tx.payment_method)!.icon}
                              className="w-3 h-3"
                            />
                            <span>{getPaymentMethod(tx.payment_method)!.label}</span>
                          </span>
                        )}
                        {tx.note && (
                          <span className="break-words text-slate-600 dark:text-slate-300">
                            · {tx.note}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                      {formatCurrency(tx.total_amount)}
                    </span>

                    {tx.receipt_path && (
                      <button
                        onClick={() => setPreviewReceiptPath(tx.receipt_path)}
                        className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                        title="Beleg ansehen"
                        aria-label="Beleg ansehen"
                      >
                        <Receipt className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      onClick={() => setEditingTx(tx)}
                      className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                      title="Bearbeiten"
                      aria-label="Buchung bearbeiten"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => handleDeleteTransaction(tx.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Löschen"
                      aria-label="Buchung löschen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ReceiptPreviewModal
        path={previewReceiptPath}
        onClose={() => setPreviewReceiptPath(null)}
      />

      <QuickBookingModal
        open={Boolean(editingTx) || Boolean(balancePrefill)}
        onClose={() => {
          setEditingTx(null);
          setBalancePrefill(null);
        }}
        editingTransaction={editingTx}
        prefill={balancePrefill}
      />
    </div>
  );
}
