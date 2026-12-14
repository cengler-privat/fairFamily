import React, { useState } from 'react';
import {
  Users,
  Tag,
  Download,
  Plus,
  Trash2,
  Save,
  Loader2,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { supabase } from '../lib/supabase';
import { AVAILABLE_ICONS, BUCKET_LABELS, CategoryIcon, SOURCE_LABELS, getErrorMessage } from '../lib/icons';
import type { CategoryBucket, UnitType } from '../types/database';

const PRESET_COLORS = ['#3B82F6', '#EC4899', '#10B981', '#F59E0B', '#8B5CF6'];

export function SettingsPage() {
  const { childrenList, categories, transactions, refreshData, showToast, confirmAction } =
    useData();

  // Neues Kind
  const [newChildName, setNewChildName] = useState('');
  const [newChildBirthDate, setNewChildBirthDate] = useState('');
  const [newChildColor, setNewChildColor] = useState(PRESET_COLORS[0]);
  const [savingChild, setSavingChild] = useState(false);

  // Neue Kategorie
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Tag');
  const [newCatBucket, setNewCatBucket] = useState<CategoryBucket>('alltag');
  const [newCatUnitType, setNewCatUnitType] = useState<UnitType>('eur');
  const [newCatUnitRate, setNewCatUnitRate] = useState('1.00');
  const [savingCat, setSavingCat] = useState(false);

  // Inline Pauschalsatz-Edits
  const [rateEdits, setRateEdits] = useState<Record<string, string>>({});

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChildName.trim()) return;
    setSavingChild(true);
    try {
      const { error } = await supabase.from('children').insert({
        name: newChildName.trim(),
        birth_date: newChildBirthDate || null,
        color_hex: newChildColor,
      });
      if (error) throw error;
      setNewChildName('');
      setNewChildBirthDate('');
      showToast('Kind hinzugefügt!', 'success');
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Fehler beim Speichern'), 'error');
    } finally {
      setSavingChild(false);
    }
  };

  const handleUpdateChild = async (id: string, name: string, color_hex: string) => {
    const { error } = await supabase
      .from('children')
      .update({ name, color_hex })
      .eq('id', id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    showToast('Kind aktualisiert.', 'success');
    await refreshData();
  };

  const handleDeleteChild = async (id: string, name: string) => {
    const ok = await confirmAction({
      title: 'Kind löschen',
      message: `Möchtest du "${name}" und alle zugehörigen Buchungen wirklich unwiderruflich löschen?`,
      confirmLabel: 'Endgültig löschen',
      variant: 'danger',
    });
    if (!ok) return;
    const { error } = await supabase.from('children').delete().eq('id', id);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    showToast('Kind gelöscht.', 'info');
    await refreshData();
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setSavingCat(true);
    try {
      const { error } = await supabase.from('categories').insert({
        name: newCatName.trim(),
        icon: newCatIcon,
        bucket: newCatBucket,
        unit_type: newCatUnitType,
        unit_rate: parseFloat(newCatUnitRate.replace(',', '.')) || 1,
      });
      if (error) throw error;
      setNewCatName('');
      showToast('Kategorie erstellt!', 'success');
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Fehler beim Speichern'), 'error');
    } finally {
      setSavingCat(false);
    }
  };

  const handleSaveRate = async (catId: string) => {
    const val = parseFloat((rateEdits[catId] ?? '').replace(',', '.'));
    if (isNaN(val) || val <= 0) return;

    const { error } = await supabase
      .from('categories')
      .update({ unit_rate: val })
      .eq('id', catId);

    if (error) {
      showToast(error.message, 'error');
      return;
    }
    showToast('Pauschalsatz gespeichert!', 'success');
    await refreshData();
  };

  const handleExportCsv = () => {
    const childMap = new Map(childrenList.map((c) => [c.id, c.name]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const header = [
      'Datum',
      'Kind',
      'Kategorie',
      'Quelle',
      'Menge',
      'Einzelpreis',
      'Gesamtbetrag',
      'Notiz',
    ].join(';');

    const lines = transactions.map((tx) =>
      [
        tx.date,
        childMap.get(tx.child_id) ?? '',
        (tx.category_id ? catMap.get(tx.category_id) : '') ?? '',
        SOURCE_LABELS[tx.source],
        tx.quantity.toFixed(2).replace('.', ','),
        tx.unit_price.toFixed(2).replace('.', ','),
        tx.total_amount.toFixed(2).replace('.', ','),
        `"${(tx.note ?? '').replace(/"/g, '""')}"`,
      ].join(';')
    );

    const csv = '\uFEFF' + [header, ...lines].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fairfamily-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Kinder verwalten */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
            <Users className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Kinder verwalten
          </h1>
        </div>

        <div className="space-y-2.5">
          {childrenList.map((child) => (
            <div
              key={child.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60"
            >
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  defaultValue={child.color_hex}
                  onBlur={(e) => handleUpdateChild(child.id, child.name, e.target.value)}
                  className="w-9 h-9 rounded-xl cursor-pointer border-0 bg-transparent"
                  title="Farbe ändern"
                />
                <input
                  type="text"
                  defaultValue={child.name}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== child.name) {
                      handleUpdateChild(child.id, next, child.color_hex);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold"
                />
              </div>

              <button
                onClick={() => handleDeleteChild(child.id, child.name)}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="Kind löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddChild} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-2">
          <input
            type="text"
            placeholder="Name des Kindes"
            value={newChildName}
            onChange={(e) => setNewChildName(e.target.value)}
            required
            className="px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <input
            type="date"
            value={newChildBirthDate}
            onChange={(e) => setNewChildBirthDate(e.target.value)}
            className="px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <div className="flex items-center gap-1.5 px-2">
            {PRESET_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setNewChildColor(col)}
                className={`w-7 h-7 rounded-full border-2 ${
                  newChildColor === col
                    ? 'border-slate-900 dark:border-white scale-110'
                    : 'border-transparent'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>
          <button
            type="submit"
            disabled={savingChild}
            className="py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-1.5"
          >
            {savingChild ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Kind anlegen</span>
          </button>
        </form>
      </section>

      {/* Kategorien & Pauschalsätze */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
            <Tag className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Kategorien & Pauschalsätze
          </h2>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  <CategoryIcon name={cat.icon} className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {cat.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    {BUCKET_LABELS[cat.bucket]} · Einheit: {cat.unit_type}
                  </p>
                </div>
              </div>

              {(cat.unit_type === 'km' || cat.unit_type === 'days') && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Satz (€):</span>
                  <input
                    type="number"
                    step="0.01"
                    value={rateEdits[cat.id] ?? String(cat.unit_rate)}
                    onChange={(e) =>
                      setRateEdits((prev) => ({ ...prev, [cat.id]: e.target.value }))
                    }
                    className="w-20 px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold"
                  />
                  <button
                    onClick={() => handleSaveRate(cat.id)}
                    className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 hover:bg-blue-100"
                    title="Satz speichern"
                  >
                    <Save className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 pt-2">
          <input
            type="text"
            placeholder="Neue Kategorie"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            required
            className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <select
            value={newCatIcon}
            onChange={(e) => setNewCatIcon(e.target.value)}
            className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            {AVAILABLE_ICONS.map((icon) => (
              <option key={icon} value={icon}>
                {icon}
              </option>
            ))}
          </select>
          <select
            value={newCatBucket}
            onChange={(e) => setNewCatBucket(e.target.value as CategoryBucket)}
            className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            <option value="alltag">Alltag & Konsum</option>
            <option value="meilenstein">Meilensteine</option>
            <option value="urlaub">Urlaub</option>
          </select>
          <select
            value={newCatUnitType}
            onChange={(e) => setNewCatUnitType(e.target.value as UnitType)}
            className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            <option value="eur">EUR (€)</option>
            <option value="km">Kilometer (km)</option>
            <option value="days">Tage</option>
          </select>
          <div className="flex gap-2">
            {newCatUnitType !== 'eur' && (
              <input
                type="number"
                step="0.01"
                value={newCatUnitRate}
                onChange={(e) => setNewCatUnitRate(e.target.value)}
                placeholder="€/Einheit"
                className="w-24 px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
              />
            )}
            <button
              type="submit"
              disabled={savingCat}
              className="flex-1 py-2.5 px-4 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold text-sm flex items-center justify-center gap-1.5"
            >
              {savingCat ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Hinzufügen</span>
            </button>
          </div>
        </form>
      </section>

      {/* CSV Export */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Daten-Export (CSV)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Alle {transactions.length} Buchungen als Excel-kompatible CSV-Datei herunterladen.
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          disabled={transactions.length === 0}
          className="px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>CSV exportieren</span>
        </button>
      </section>
    </div>
  );
}
