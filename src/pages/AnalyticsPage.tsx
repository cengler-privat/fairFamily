import { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  BarChart3,
  Calendar,
  ArrowUpDown,
  RotateCcw,
  Package,
  Gift,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { CategoryIcon, formatCurrency } from '../lib/icons';

type TimeframeFilter = 'all' | 'this_month' | 'last_3_months' | 'this_year' | `year:${string}`;
type SortKey = 'category' | 'total' | 'diff' | `child:${string}`;

const PIE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4'];

export function AnalyticsPage() {
  const {
    childrenList,
    bucketsList,
    getBucketLabel,
    categories,
    sourcesList,
    getSourceLabel,
    paymentMethodsList,
    getPaymentMethod,
    transactions,
    loading,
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

  const [timeframe, setTimeframe] = useState<TimeframeFilter>('all');
  const [bucketFilter, setBucketFilter] = useState<string>('all');
  const [showCash, setShowCash] = useState(true);
  const [showInKind, setShowInKind] = useState(true);
  const [onlyGifts, setOnlyGifts] = useState(false);
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortAsc, setSortAsc] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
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

      if (timeframe === 'this_month' && !tx.date.startsWith(currentMonth)) return false;
      if (timeframe === 'this_year' && !tx.date.startsWith(currentYear)) return false;
      if (timeframe === 'last_3_months' && tx.date < threeMonthsAgo) return false;
      if (timeframe.startsWith('year:') && !tx.date.startsWith(timeframe.slice(5))) {
        return false;
      }

      return true;
    });
  }, [
    transactions,
    showCash,
    showInKind,
    onlyGifts,
    paymentMethodFilter,
    bucketFilter,
    timeframe,
    categoryMap,
  ]);

  const hasAnyFilter =
    timeframe !== 'all' ||
    bucketFilter !== 'all' ||
    !showCash ||
    !showInKind ||
    onlyGifts ||
    paymentMethodFilter !== 'all';

  const resetFilters = () => {
    setTimeframe('all');
    setBucketFilter('all');
    setShowCash(true);
    setShowInKind(true);
    setOnlyGifts(false);
    setPaymentMethodFilter('all');
  };

  // 1. Tabellen-Daten: Kategorie x Kind
  const matrixRows = useMemo(() => {
    const map = new Map<
      string,
      {
        categoryId: string;
        name: string;
        icon: string;
        bucket: string;
        byChild: Record<string, number>;
        total: number;
        diff: number;
        aheadColor: string | null;
        aheadName: string | null;
      }
    >();

    for (const tx of filteredTransactions) {
      const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
      const key = cat?.id ?? '__none__';
      if (!map.has(key)) {
        const byChild: Record<string, number> = {};
        for (const c of childrenList) byChild[c.id] = 0;
        map.set(key, {
          categoryId: key,
          name: cat?.name ?? 'Ohne Kategorie',
          icon: cat?.icon ?? 'Tag',
          bucket: cat?.bucket ?? 'alltag',
          byChild,
          total: 0,
          diff: 0,
          aheadColor: null,
          aheadName: null,
        });
      }
      const row = map.get(key)!;
      row.byChild[tx.child_id] = (row.byChild[tx.child_id] ?? 0) + tx.total_amount;
      row.total += tx.total_amount;
    }

    const list = Array.from(map.values()).map((r) => {
      if (childrenList.length >= 2) {
        const a = r.byChild[childrenList[0].id] ?? 0;
        const b = r.byChild[childrenList[1].id] ?? 0;
        r.diff = Math.abs(a - b);
        if (r.diff >= 0.01) {
          const ahead = a > b ? childrenList[0] : childrenList[1];
          r.aheadColor = ahead.color_hex;
          r.aheadName = ahead.name;
        }
      }
      return r;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'category') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortKey === 'total') {
        cmp = a.total - b.total;
      } else if (sortKey === 'diff') {
        cmp = a.diff - b.diff;
      } else if (sortKey.startsWith('child:')) {
        const cid = sortKey.slice(6);
        cmp = (a.byChild[cid] ?? 0) - (b.byChild[cid] ?? 0);
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [filteredTransactions, categoryMap, childrenList, sortKey, sortAsc]);

  const matrixTotals = useMemo(() => {
    const byChild: Record<string, number> = {};
    for (const c of childrenList) byChild[c.id] = 0;
    let total = 0;
    for (const r of matrixRows) {
      for (const c of childrenList) {
        byChild[c.id] += r.byChild[c.id] ?? 0;
      }
      total += r.total;
    }
    const a = childrenList[0] ? byChild[childrenList[0].id] ?? 0 : 0;
    const b = childrenList[1] ? byChild[childrenList[1].id] ?? 0 : 0;
    const diff = childrenList.length >= 2 ? Math.abs(a - b) : 0;
    const ahead =
      childrenList.length >= 2 && diff >= 0.01
        ? a > b
          ? childrenList[0]
          : childrenList[1]
        : null;
    return {
      byChild,
      total,
      diff,
      aheadColor: ahead?.color_hex ?? null,
      aheadName: ahead?.name ?? null,
    };
  }, [matrixRows, childrenList]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'category');
    }
  };

  // 2. Bucket-Vergleich pro Kind
  const bucketChartData = useMemo(() => {
    const grouped = new Map<string, Record<string, string | number>>();
    for (const b of bucketsList) {
      const entry: Record<string, string | number> = { bucket: b.label };
      for (const c of childrenList) entry[c.name] = 0;
      grouped.set(b.key, entry);
    }

    for (const tx of filteredTransactions) {
      const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
      const bKey = cat?.bucket ?? 'alltag';
      if (!grouped.has(bKey)) {
        const entry: Record<string, string | number> = { bucket: getBucketLabel(bKey) };
        for (const c of childrenList) entry[c.name] = 0;
        grouped.set(bKey, entry);
      }
      const entry = grouped.get(bKey)!;
      const child = childrenList.find((c) => c.id === tx.child_id);
      if (child) {
        entry[child.name] = Number(((Number(entry[child.name]) || 0) + tx.total_amount).toFixed(2));
      }
    }

    return Array.from(grouped.values()).filter((row) =>
      childrenList.some((c) => Number(row[c.name]) > 0)
    );
  }, [filteredTransactions, bucketsList, childrenList, categoryMap, getBucketLabel]);

  // 3. Jahres- oder Monatsvergleich (wenn einzelnes Jahr gewählt -> Monate, sonst Jahre)
  const periodChartData = useMemo(() => {
    const byMonth =
      timeframe === 'this_year' ||
      timeframe === 'this_month' ||
      timeframe === 'last_3_months' ||
      timeframe.startsWith('year:');

    const grouped = new Map<string, Record<string, string | number>>();
    for (const tx of filteredTransactions) {
      const key = byMonth ? tx.date.slice(0, 7) : tx.date.slice(0, 4);
      if (!grouped.has(key)) {
        const entry: Record<string, string | number> = {
          period: byMonth ? `${key.slice(5, 7)}.${key.slice(0, 4)}` : key,
          _sort: key,
        };
        for (const c of childrenList) entry[c.name] = 0;
        grouped.set(key, entry);
      }
      const entry = grouped.get(key)!;
      const child = childrenList.find((c) => c.id === tx.child_id);
      if (child) {
        entry[child.name] = Number(((Number(entry[child.name]) || 0) + tx.total_amount).toFixed(2));
      }
    }

    return Array.from(grouped.values()).sort((a, b) =>
      String(a._sort).localeCompare(String(b._sort))
    );
  }, [filteredTransactions, childrenList, timeframe]);

  // 4. Geldquellen-Verteilung
  const sourceChartData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of filteredTransactions) {
      totals.set(tx.source, (totals.get(tx.source) ?? 0) + tx.total_amount);
    }
    return Array.from(totals.entries())
      .map(([key, value]) => ({
        name: sourcesList.find((s) => s.key === key)?.label ?? getSourceLabel(key),
        value: Number(value.toFixed(2)),
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions, sourcesList, getSourceLabel]);

  // 5. Zahlungsmittel-Verteilung
  const paymentMethodChartData = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of filteredTransactions) {
      const k = tx.payment_method || '__none__';
      totals.set(k, (totals.get(k) ?? 0) + tx.total_amount);
    }
    return Array.from(totals.entries())
      .map(([key, value]) => ({
        name:
          key === '__none__'
            ? 'Ohne Angabe'
            : paymentMethodsList.find((p) => p.key === key)?.label ??
              getPaymentMethod(key)?.label ??
              key,
        value: Number(value.toFixed(2)),
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions, paymentMethodsList, getPaymentMethod]);

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 rounded-3xl bg-slate-200 dark:bg-slate-800" />
        <div className="h-72 rounded-3xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Filter */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Auswertung & Fairness-Matrix
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {filteredTransactions.length} Buchungen · Gesamt{' '}
                {formatCurrency(matrixTotals.total)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            disabled={!hasAnyFilter}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              hasAnyFilter
                ? 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                : 'text-slate-400 dark:text-slate-600 border-slate-200/60 dark:border-slate-800/60 opacity-50 cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Zurücksetzen</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as TimeframeFilter)}
              className="text-xs font-semibold bg-transparent text-slate-700 dark:text-slate-200 focus:outline-none"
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

          <select
            value={bucketFilter}
            onChange={(e) => setBucketFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="all">Alle Buckets</option>
            {bucketsList.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>

          <select
            value={paymentMethodFilter}
            onChange={(e) => setPaymentMethodFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="all">Alle Zahlungsmittel</option>
            {paymentMethodsList.map((pm) => (
              <option key={pm.key} value={pm.key}>
                {pm.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              if (showCash && !showInKind) return;
              setShowCash((p) => !p);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              showCash
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
            }`}
          >
            Geld
          </button>

          <button
            type="button"
            onClick={() => {
              if (showInKind && !showCash) return;
              setShowInKind((p) => !p);
            }}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              showInKind
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Sachwert</span>
          </button>

          <button
            type="button"
            onClick={() => setOnlyGifts((p) => !p)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              onlyGifts
                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-transparent'
                : 'bg-slate-50 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
            }`}
          >
            <Gift className="w-3.5 h-3.5" />
            <span>Nur Geschenke</span>
          </button>
        </div>
      </section>

      {/* 1. Tabellarische Ansicht: Kategorie x Kind */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs overflow-hidden">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
          Kategorie-Vergleich nach Kind
        </h2>

        {matrixRows.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            Keine Daten für den aktuellen Filter.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-5 px-5">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('category')}
                      className="inline-flex items-center gap-1 font-bold hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Kategorie</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  {childrenList.map((child) => (
                    <th key={child.id} className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort(`child:${child.id}`)}
                        className="inline-flex items-center justify-end gap-1.5 font-bold hover:text-slate-900 dark:hover:text-white"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: child.color_hex }}
                        />
                        <span>{child.name}</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                  ))}
                  {childrenList.length >= 2 && (
                    <th className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('diff')}
                        className="inline-flex items-center justify-end gap-1 font-bold hover:text-slate-900 dark:hover:text-white"
                      >
                        <span>Differenz</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                  )}
                  <th className="py-3 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('total')}
                      className="inline-flex items-center justify-end gap-1 font-bold hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Gesamt</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {matrixRows.map((row) => (
                  <tr
                    key={row.categoryId}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                          <CategoryIcon name={row.icon} className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {row.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {getBucketLabel(row.bucket)}
                          </p>
                        </div>
                      </div>
                    </td>
                    {childrenList.map((child) => (
                      <td
                        key={child.id}
                        className="py-3 px-3 text-right font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
                      >
                        {formatCurrency(row.byChild[child.id] ?? 0)}
                      </td>
                    ))}
                    {childrenList.length >= 2 && (
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <span
                          style={
                            row.aheadColor
                              ? { backgroundColor: row.aheadColor, color: '#ffffff' }
                              : undefined
                          }
                          title={
                            row.aheadName
                              ? `${row.aheadName}: +${formatCurrency(row.diff)}`
                              : 'Ausgeglichen'
                          }
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                            !row.aheadColor
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : ''
                          }`}
                        >
                          {formatCurrency(row.diff)}
                        </span>
                      </td>
                    )}
                    <td className="py-3 pl-3 text-right font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                      {formatCurrency(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>

              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 font-extrabold text-slate-900 dark:text-white">
                  <td className="py-3.5 pr-4">Summe</td>
                  {childrenList.map((child) => (
                    <td key={child.id} className="py-3.5 px-3 text-right whitespace-nowrap">
                      {formatCurrency(matrixTotals.byChild[child.id] ?? 0)}
                    </td>
                  ))}
                  {childrenList.length >= 2 && (
                    <td className="py-3.5 px-3 text-right whitespace-nowrap">
                      <span
                        style={
                          matrixTotals.aheadColor
                            ? { backgroundColor: matrixTotals.aheadColor, color: '#ffffff' }
                            : undefined
                        }
                        title={
                          matrixTotals.aheadName
                            ? `${matrixTotals.aheadName}: +${formatCurrency(matrixTotals.diff)}`
                            : 'Ausgeglichen'
                        }
                        className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
                          !matrixTotals.aheadColor
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                            : ''
                        }`}
                      >
                        {formatCurrency(matrixTotals.diff)}
                      </span>
                    </td>
                  )}
                  <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                    {formatCurrency(matrixTotals.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* 2. Erweiterte Charts */}
      {filteredTransactions.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Bucket-Anteil pro Kind */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Vergleich nach Bucket
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bucketChartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val))}
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  />
                  <Legend />
                  {childrenList.map((child) => (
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

          {/* Jahres- / Monatsvergleich */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              {timeframe === 'all' ? 'Jahresvergleich' : 'Monatsvergleich'}
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={periodChartData}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val))}
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  />
                  <Legend />
                  {childrenList.map((child) => (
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

          {/* Geldquellen-Verteilung */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Verteilung nach Geldquelle
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={sourceChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={3}
                  >
                    {sourceChartData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val))}
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    itemStyle={{ color: isDark ? '#f8fafc' : '#0f172a', fontWeight: 600 }}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Zahlungsmittel-Verteilung */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
              Verteilung nach Zahlungsmittel
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentMethodChartData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="name" type="category" width={100} tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) => formatCurrency(Number(val))}
                    contentStyle={tooltipContentStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  />
                  <Bar dataKey="value" name="Betrag" fill="#3B82F6" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
