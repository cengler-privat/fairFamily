import React, { useState } from 'react';
import { Repeat, Plus, Pencil, Trash2, Power, Loader2, History, X, Save } from 'lucide-react';
import { useData } from '../context/DataContext';
import { supabase } from '../lib/supabase';
import { formatCurrency, formatIntervalLabel, getErrorMessage } from '../lib/icons';
import type { RecurringRule, TransactionSource } from '../types/database';

export function RecurringPage() {
  const {
    childrenList,
    categories,
    sourcesList,
    getSourceLabel,
    paymentMethodsList,
    getPaymentMethod,
    recurringRules,
    transactions,
    refreshData,
    showToast,
    confirmAction,
  } = useData();

  const [title, setTitle] = useState('');
  const [childId, setChildId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [source, setSource] = useState<TransactionSource>('eltern');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [isInKind, setIsInKind] = useState(false);
  const [isGift, setIsGift] = useState(false);
  const [intervalPreset, setIntervalPreset] = useState<string>('1');
  const [customIntervalMonths, setCustomIntervalMonths] = useState<string>('2');
  const [ruleStartMonth, setRuleStartMonth] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Rückwirkend buchen Modal-State
  const [backfillRule, setBackfillRule] = useState<RecurringRule | null>(null);
  const [startMonth, setStartMonth] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [endMonth, setEndMonth] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [skipExisting, setSkipExisting] = useState(true);
  const [backfilling, setBackfilling] = useState(false);

  const selectedChildId = childId || childrenList[0]?.id || '';
  const selectedCategoryId = categoryId || categories[0]?.id || '';

  const resetForm = () => {
    setEditingRuleId(null);
    setTitle('');
    setAmount('');
    setChildId('');
    setCategoryId('');
    setSource(sourcesList[0]?.key || 'eltern');
    setPaymentMethod('');
    setIsInKind(false);
    setIsGift(false);
    setIntervalPreset('1');
    setCustomIntervalMonths('2');
    setRuleStartMonth(new Date().toISOString().slice(0, 7));
    setDayOfMonth('1');
  };

  const startEditRule = (rule: RecurringRule) => {
    setEditingRuleId(rule.id);
    setTitle(rule.title);
    setChildId(rule.child_id);
    setCategoryId(rule.category_id ?? '');
    setAmount(String(rule.amount));
    setSource(rule.source);
    setPaymentMethod(rule.payment_method ?? '');
    setIsInKind(rule.is_in_kind);
    setIsGift(rule.is_gift);
    const presetStr = String(rule.interval_months);
    if (['1', '3', '6', '12'].includes(presetStr)) {
      setIntervalPreset(presetStr);
    } else {
      setIntervalPreset('custom');
      setCustomIntervalMonths(presetStr);
    }
    setRuleStartMonth(rule.start_month || new Date().toISOString().slice(0, 7));
    setDayOfMonth(String(rule.day_of_month));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount.replace(',', '.'));
    const numDay = parseInt(dayOfMonth, 10);

    if (!selectedChildId || !title.trim() || !numAmount || numAmount <= 0) {
      showToast('Bitte alle Pflichtfelder gültig ausfüllen.', 'error');
      return;
    }

    setSaving(true);
    try {
      const intervalMonths =
        intervalPreset === 'custom'
          ? Math.max(1, parseInt(customIntervalMonths, 10) || 1)
          : Math.max(1, parseInt(intervalPreset, 10) || 1);

      const payload = {
        child_id: selectedChildId,
        category_id: selectedCategoryId || null,
        title: title.trim(),
        amount: numAmount,
        source,
        payment_method: paymentMethod || null,
        is_in_kind: isInKind,
        is_gift: isGift,
        interval_months: intervalMonths,
        start_month: ruleStartMonth || new Date().toISOString().slice(0, 7),
        day_of_month: Math.min(28, Math.max(1, numDay || 1)),
      };

      if (editingRuleId) {
        const { error } = await supabase
          .from('recurring_rules')
          .update(payload)
          .eq('id', editingRuleId);
        if (error) throw error;
        showToast('Dauerauftrag aktualisiert!', 'success');
      } else {
        const { error } = await supabase.from('recurring_rules').insert({
          ...payload,
          active: true,
        });
        if (error) throw error;
        showToast('Dauerauftrag angelegt!', 'success');
      }

      resetForm();
      await refreshData();
    } catch (err) {
      showToast(
        getErrorMessage(err, 'Speichern fehlgeschlagen'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (id: string, current: boolean) => {
    const { error } = await supabase
      .from('recurring_rules')
      .update({ active: !current })
      .eq('id', id);

    if (error) {
      showToast(error.message, 'error');
      return;
    }
    await refreshData();
  };

  const deleteRule = async (id: string) => {
    const ok = await confirmAction({
      title: 'Dauerauftrag löschen',
      message: 'Möchtest du diesen Dauerauftrag wirklich löschen? Bestehende Buchungen bleiben erhalten.',
      confirmLabel: 'Löschen',
      variant: 'danger',
    });
    if (!ok) return;
    const { error } = await supabase.from('recurring_rules').delete().eq('id', id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    showToast('Dauerauftrag gelöscht.', 'info');
    await refreshData();
  };

  const computeMonthRange = (from: string, to: string, stepMonths = 1): string[] => {
    if (!from || !to || from > to) return [];
    const [sy, sm] = from.split('-').map(Number);
    const [ey, em] = to.split('-').map(Number);
    if (!sy || !sm || !ey || !em) return [];

    const step = Math.max(1, stepMonths);
    const months: string[] = [];
    let y = sy;
    let m = sm;
    while (y < ey || (y === ey && m <= em)) {
      months.push(`${y}-${String(m).padStart(2, '0')}`);
      m += step;
      while (m > 12) {
        m -= 12;
        y += 1;
      }
      if (months.length > 240) break;
    }
    return months;
  };

  const monthsInRange = backfillRule
    ? computeMonthRange(startMonth, endMonth, backfillRule.interval_months)
    : [];
  const existingMonthsSet = new Set(
    backfillRule
      ? transactions
          .filter(
            (tx) =>
              tx.child_id === backfillRule.child_id &&
              tx.category_id === backfillRule.category_id &&
              Math.abs(tx.total_amount - backfillRule.amount) < 0.02
          )
          .map((tx) => tx.date.slice(0, 7))
      : []
  );

  const monthsToBook = skipExisting
    ? monthsInRange.filter((m) => !existingMonthsSet.has(m))
    : monthsInRange;

  const handleBackfill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backfillRule || monthsToBook.length === 0) {
      showToast('Keine neuen Monate zum Verbuchen im gewählten Zeitraum.', 'info');
      return;
    }

    setBackfilling(true);
    try {
      const dayStr = String(backfillRule.day_of_month).padStart(2, '0');
      const rows = monthsToBook.map((m) => ({
        child_id: backfillRule.child_id,
        category_id: backfillRule.category_id,
        date: `${m}-${dayStr}`,
        source: backfillRule.source,
        payment_method: backfillRule.payment_method ?? null,
        is_in_kind: Boolean(backfillRule.is_in_kind),
        is_gift: Boolean(backfillRule.is_gift),
        quantity: 1,
        unit_price: backfillRule.amount,
        note: backfillRule.title,
        is_recurring_instance: true,
        ai_extracted: false,
      }));

      const { error } = await supabase.from('transactions').insert(rows);
      if (error) throw error;

      showToast(
        `${rows.length} Monatsbuchung${rows.length > 1 ? 'en' : ''} rückwirkend angelegt!`,
        'success'
      );
      setBackfillRule(null);
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Rückwirkendes Buchen fehlgeschlagen'), 'error');
    } finally {
      setBackfilling(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Neuen Dauerauftrag anlegen */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
            <Repeat className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
              {editingRuleId ? 'Dauerauftrag bearbeiten' : 'Daueraufträge'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Monatliche, quartalsweise, jährliche oder individuelle Intervalle – werden beim App-Start automatisch verbucht.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddRule} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="Titel (z. B. Taschengeld)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />

          <select
            value={selectedChildId}
            onChange={(e) => setChildId(e.target.value)}
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            {childrenList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={selectedCategoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <input
            type="number"
            step="0.01"
            min="0.01"
            placeholder="Betrag (€)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold"
          />

          <select
            value={source}
            onChange={(e) => setSource(e.target.value as TransactionSource)}
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            {sourcesList.map((src) => (
              <option key={src.key} value={src.key}>
                {src.label}
              </option>
            ))}
          </select>

          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            <option value="">Zahlungsmittel (optional)</option>
            {paymentMethodsList.map((pm) => (
              <option key={pm.key} value={pm.key}>
                {pm.label}
              </option>
            ))}
          </select>

          <select
            value={intervalPreset}
            onChange={(e) => setIntervalPreset(e.target.value)}
            className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            title="Intervall"
          >
            <option value="1">Monatlich</option>
            <option value="3">Vierteljährlich (alle 3 Mon.)</option>
            <option value="6">Halbjährlich (alle 6 Mon.)</option>
            <option value="12">Jährlich (alle 12 Mon.)</option>
            <option value="custom">Abweichend (Monate)...</option>
          </select>

          {intervalPreset === 'custom' && (
            <input
              type="number"
              min="1"
              max="60"
              value={customIntervalMonths}
              onChange={(e) => setCustomIntervalMonths(e.target.value)}
              placeholder="Alle X Monate"
              title="Alle wieviel Monate ausführen"
              className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          )}

          {intervalPreset !== '1' && (
            <input
              type="month"
              value={ruleStartMonth}
              onChange={(e) => setRuleStartMonth(e.target.value)}
              title="Startmonat für den Rhythmus"
              className="px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            />
          )}

          <div className="flex items-center gap-2">
            <input
              type="number"
              min="1"
              max="28"
              value={dayOfMonth}
              onChange={(e) => setDayOfMonth(e.target.value)}
              title="Tag im Monat (1–28)"
              className="w-24 px-3 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-center"
            />
            <button
              type="submit"
              disabled={saving || childrenList.length === 0}
              className="flex-1 py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : editingRuleId ? (
                <Save className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>{editingRuleId ? 'Speichern' : 'Hinzufügen'}</span>
            </button>
            {editingRuleId && (
              <button
                type="button"
                onClick={resetForm}
                className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                title="Bearbeitung abbrechen"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isInKind}
                onChange={(e) => setIsInKind(e.target.checked)}
                className="w-4 h-4 rounded accent-amber-500"
              />
              <span>Sachwert</span>
            </label>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isGift}
                onChange={(e) => setIsGift(e.target.checked)}
                className="w-4 h-4 rounded accent-pink-500"
              />
              <span>Geschenk</span>
            </label>
          </div>
        </form>
      </section>

      {/* Liste */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
          Aktive & pausierte Regeln ({recurringRules.length})
        </h2>

        {recurringRules.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            Noch keine Daueraufträge hinterlegt.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recurringRules.map((rule) => {
              const child = childrenList.find((c) => c.id === rule.child_id);
              const cat = categories.find((c) => c.id === rule.category_id);
              return (
                <div
                  key={rule.id}
                  className={`py-3.5 flex items-center justify-between gap-3 ${
                    !rule.active ? 'opacity-50' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {rule.title}
                      </span>
                      {child && (
                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded-full text-white"
                          style={{ backgroundColor: child.color_hex }}
                        >
                          {child.name}
                        </span>
                      )}
                      {rule.is_in_kind && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
                          Sachwert
                        </span>
                      )}
                      {rule.is_gift && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-pink-100 dark:bg-pink-900/50 text-pink-800 dark:text-pink-300">
                          Geschenk
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatIntervalLabel(rule.interval_months)} am {rule.day_of_month}. ·{' '}
                      {cat?.name ?? 'Kategorie'} · {getSourceLabel(rule.source)}
                      {rule.payment_method && getPaymentMethod(rule.payment_method)
                        ? ` · ${getPaymentMethod(rule.payment_method)!.label}`
                        : ''}
                      {rule.last_executed_month
                        ? ` · Zuletzt: ${rule.last_executed_month}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-white mr-1">
                      {formatCurrency(rule.amount)}
                    </span>

                    <button
                      onClick={() => startEditRule(rule)}
                      className="p-2 rounded-xl text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
                      title="Bearbeiten"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => setBackfillRule(rule)}
                      className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
                      title="Rückwirkend für Zeitraum buchen"
                    >
                      <History className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => toggleActive(rule.id, rule.active)}
                      className={`p-2 rounded-xl transition-colors ${
                        rule.active
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                      title={rule.active ? 'Pausieren' : 'Aktivieren'}
                    >
                      <Power className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => deleteRule(rule.id)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      title="Löschen"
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

      {/* Modal: Rückwirkend für Zeitraum buchen */}
      {backfillRule && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] sm:pb-7">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Rückwirkend buchen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBackfillRule(null)}
                className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBackfill} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {backfillRule.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {childrenList.find((c) => c.id === backfillRule.child_id)?.name} ·{' '}
                  {formatCurrency(backfillRule.amount)} · {formatIntervalLabel(backfillRule.interval_months)} (am {backfillRule.day_of_month}.)
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Von Monat
                  </label>
                  <input
                    type="month"
                    value={startMonth}
                    onChange={(e) => setStartMonth(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                    Bis Monat
                  </label>
                  <input
                    type="month"
                    value={endMonth}
                    onChange={(e) => setEndMonth(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipExisting}
                  onChange={(e) => setSkipExisting(e.target.checked)}
                  className="w-4 h-4 rounded accent-blue-600"
                />
                <span>Bereits gebuchte Monate überspringen</span>
              </label>

              <div className="p-3.5 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-sm font-semibold text-blue-900 dark:text-blue-200">
                {monthsToBook.length} Buchung{monthsToBook.length !== 1 ? 'en' : ''} × {formatCurrency(backfillRule.amount)} ={' '}
                <span className="font-extrabold">
                  {formatCurrency(monthsToBook.length * backfillRule.amount)}
                </span>
              </div>

              <button
                type="submit"
                disabled={backfilling || monthsToBook.length === 0}
                className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {backfilling && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{monthsToBook.length} Buchungen jetzt anlegen</span>
              </button>
              <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isInKind}
                onChange={(e) => setIsInKind(e.target.checked)}
                className="w-4 h-4 rounded accent-amber-500"
              />
              <span>Sachwert</span>
            </label>
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={isGift}
                onChange={(e) => setIsGift(e.target.checked)}
                className="w-4 h-4 rounded accent-pink-500"
              />
              <span>Geschenk</span>
            </label>
          </div>
        </form>
          </div>
        </div>
      )}
    </div>
  );
}
