import React, { useRef, useState } from 'react';
import {
  Users,
  Tag,
  Wallet,
  Layers,
  Settings as SettingsIcon,
  Download,
  Upload,
  Plus,
  Trash2,
  Save,
  Loader2,
  AlertTriangle,
  Palette,
  Sun,
  Moon,
  Check,
  CreditCard,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { DARK_THEME_PRESETS, useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { deleteReceiptFiles } from '../lib/ai';
import { AVAILABLE_ICONS, CategoryIcon, ICON_LABELS, getErrorMessage } from '../lib/icons';
import type { CategoryBucket, UnitType } from '../types/database';

const PRESET_COLORS = ['#3B82F6', '#EC4899', '#10B981', '#F59E0B', '#8B5CF6'];

export function SettingsPage() {
  const {
    childrenList,
    bucketsList,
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
  const { theme, darkVariant, setTheme, setDarkVariant } = useTheme();

  // Neues Kind
  const [newChildName, setNewChildName] = useState('');
  const [newChildBirthDate, setNewChildBirthDate] = useState('');
  const [newChildColor, setNewChildColor] = useState(PRESET_COLORS[0]);
  const [savingChild, setSavingChild] = useState(false);

  // Neuer Bucket
  const [newBucketLabel, setNewBucketLabel] = useState('');
  const [savingBucket, setSavingBucket] = useState(false);

  // Neue Geldquelle
  const [newSourceLabel, setNewSourceLabel] = useState('');
  const [savingSource, setSavingSource] = useState(false);

  // Neues Zahlungsmittel
  const [newPmLabel, setNewPmLabel] = useState('');
  const [newPmIcon, setNewPmIcon] = useState('CreditCard');
  const [pmIconPickerOpen, setPmIconPickerOpen] = useState(false);
  const [editingIconPmKey, setEditingIconPmKey] = useState<string | null>(null);
  const [savingPm, setSavingPm] = useState(false);

  const [deletingAllTx, setDeletingAllTx] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Neue Kategorie
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Tag');
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [editingIconCatId, setEditingIconCatId] = useState<string | null>(null);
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

  const slugifyKey = (label: string) =>
    label
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

  const handleAddBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newBucketLabel.trim();
    if (!label) return;
    const key = slugifyKey(label);
    if (!key) {
      showToast('Ungültiger Name für Bucket.', 'error');
      return;
    }

    setSavingBucket(true);
    try {
      const { error } = await supabase.from('buckets').insert({ key, label });
      if (error) throw error;
      setNewBucketLabel('');
      showToast('Bucket hinzugefügt!', 'success');
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Bucket konnte nicht gespeichert werden'), 'error');
    } finally {
      setSavingBucket(false);
    }
  };

  const handleUpdateBucket = async (key: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const { error } = await supabase.from('buckets').update({ label: trimmed }).eq('key', key);
    if (error) {
      showToast(getErrorMessage(error, 'Aktualisieren fehlgeschlagen'), 'error');
      return;
    }
    showToast('Bucket aktualisiert.', 'success');
    await refreshData();
  };

  const handleDeleteBucket = async (key: string, label: string) => {
    if (bucketsList.length <= 1) {
      showToast('Mindestens ein Bucket muss erhalten bleiben.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Bucket löschen',
      message: `Möchtest du den Bucket "${label}" wirklich löschen?`,
      confirmLabel: 'Löschen',
      variant: 'danger',
    });
    if (!ok) return;

    const { error } = await supabase.from('buckets').delete().eq('key', key);
    if (error) {
      showToast(getErrorMessage(error, 'Löschen fehlgeschlagen'), 'error');
      return;
    }
    showToast('Bucket gelöscht.', 'info');
    await refreshData();
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newSourceLabel.trim();
    if (!label) return;
    const key = label
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');

    if (!key) {
      showToast('Ungültiger Name für Geldquelle.', 'error');
      return;
    }

    setSavingSource(true);
    try {
      const { error } = await supabase.from('sources').insert({ key, label });
      if (error) throw error;
      setNewSourceLabel('');
      showToast('Geldquelle hinzugefügt!', 'success');
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Geldquelle konnte nicht gespeichert werden'), 'error');
    } finally {
      setSavingSource(false);
    }
  };

  const handleUpdateSource = async (key: string, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const { error } = await supabase
      .from('sources')
      .update({ label: trimmed })
      .eq('key', key);
    if (error) {
      showToast(getErrorMessage(error, 'Aktualisieren fehlgeschlagen'), 'error');
      return;
    }
    showToast('Geldquelle aktualisiert.', 'success');
    await refreshData();
  };

  const handleDeleteSource = async (key: string, label: string) => {
    if (sourcesList.length <= 1) {
      showToast('Mindestens eine Geldquelle muss erhalten bleiben.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Geldquelle löschen',
      message: `Möchtest du die Geldquelle "${label}" wirklich löschen?`,
      confirmLabel: 'Löschen',
      variant: 'danger',
    });
    if (!ok) return;

    const { error } = await supabase.from('sources').delete().eq('key', key);
    if (error) {
      showToast(getErrorMessage(error, 'Löschen fehlgeschlagen'), 'error');
      return;
    }
    showToast('Geldquelle gelöscht.', 'info');
    await refreshData();
  };

  const handleAddPaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPmLabel.trim();
    if (!label) return;
    const key = slugifyKey(label);
    if (!key) {
      showToast('Ungültiger Name für Zahlungsmittel.', 'error');
      return;
    }

    setSavingPm(true);
    try {
      const { error } = await supabase
        .from('payment_methods')
        .insert({ key, label, icon: newPmIcon });
      if (error) throw error;
      setNewPmLabel('');
      showToast('Zahlungsmittel hinzugefügt!', 'success');
      await refreshData();
    } catch (err) {
      showToast(
        getErrorMessage(err, 'Zahlungsmittel konnte nicht gespeichert werden'),
        'error'
      );
    } finally {
      setSavingPm(false);
    }
  };

  const handleUpdatePaymentMethod = async (
    key: string,
    patch: { label?: string; icon?: string }
  ) => {
    const { error } = await supabase.from('payment_methods').update(patch).eq('key', key);
    if (error) {
      showToast(getErrorMessage(error, 'Aktualisieren fehlgeschlagen'), 'error');
      return;
    }
    showToast('Zahlungsmittel aktualisiert.', 'success');
    await refreshData();
  };

  const handleDeletePaymentMethod = async (key: string, label: string) => {
    const ok = await confirmAction({
      title: 'Zahlungsmittel löschen',
      message: `Möchtest du das Zahlungsmittel "${label}" wirklich löschen?`,
      confirmLabel: 'Löschen',
      variant: 'danger',
    });
    if (!ok) return;

    const { error } = await supabase.from('payment_methods').delete().eq('key', key);
    if (error) {
      showToast(getErrorMessage(error, 'Löschen fehlgeschlagen'), 'error');
      return;
    }
    showToast('Zahlungsmittel gelöscht.', 'info');
    await refreshData();
  };

  const handleDeleteAllTransactions = async () => {
    const ok = await confirmAction({
      title: 'Alle Buchungen löschen',
      message: `Möchtest du wirklich alle ${transactions.length} Buchungen (inkl. Belege im Speicher) unwiderruflich löschen?`,
      confirmLabel: 'Alle löschen',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingAllTx(true);
    try {
      const receiptPaths = transactions.map((t) => t.receipt_path);
      const { error } = await supabase
        .from('transactions')
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (error) throw error;
      await deleteReceiptFiles(receiptPaths);
      showToast('Alle Buchungen & Belege wurden gelöscht.', 'success');
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Löschen fehlgeschlagen'), 'error');
    } finally {
      setDeletingAllTx(false);
    }
  };

  const handleUpdateCategory = async (
    catId: string,
    patch: { name?: string; bucket?: string; icon?: string }
  ) => {
    const { error } = await supabase.from('categories').update(patch).eq('id', catId);
    if (error) {
      showToast(getErrorMessage(error, 'Kategorie konnte nicht aktualisiert werden'), 'error');
      return;
    }
    showToast('Kategorie aktualisiert.', 'success');
    await refreshData();
  };

  const handleDeleteCategory = async (catId: string, name: string) => {
    if (categories.length <= 1) {
      showToast('Mindestens eine Kategorie muss erhalten bleiben.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Kategorie löschen',
      message: `Möchtest du die Kategorie "${name}" wirklich löschen?`,
      confirmLabel: 'Löschen',
      variant: 'danger',
    });
    if (!ok) return;

    const { error } = await supabase.from('categories').delete().eq('id', catId);
    if (error) {
      showToast(
        getErrorMessage(
          error,
          'Kategorie wird noch von Buchungen oder Daueraufträgen verwendet.'
        ),
        'error'
      );
      return;
    }
    showToast('Kategorie gelöscht.', 'info');
    await refreshData();
  };

  const handleExportBackupJson = () => {
    const backup = {
      version: 1,
      exportedAt: new Date().toISOString(),
      children: childrenList,
      buckets: bucketsList,
      sources: sourcesList,
      paymentMethods: paymentMethodsList,
      categories,
      recurringRules,
      transactions,
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fairfamily-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Voll-Backup heruntergeladen.', 'success');
  };

  const handleRestoreBackupJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as {
        children?: Array<Record<string, unknown>>;
        buckets?: Array<Record<string, unknown>>;
        sources?: Array<Record<string, unknown>>;
        paymentMethods?: Array<Record<string, unknown>>;
        categories?: Array<Record<string, unknown>>;
        recurringRules?: Array<Record<string, unknown>>;
        transactions?: Array<Record<string, unknown>>;
      };

      const ok = await confirmAction({
        title: 'JSON-Backup wiederherstellen',
        message: `Möchtest du das Backup "${file.name}" einspielen? Bestehende Einträge mit gleicher ID werden aktualisiert.`,
        confirmLabel: 'Wiederherstellen',
        variant: 'primary',
      });
      if (!ok) return;

      setRestoringBackup(true);

      if (parsed.buckets?.length) {
        const { error } = await supabase
          .from('buckets')
          .upsert(parsed.buckets, { onConflict: 'key' });
        if (error) throw error;
      }
      if (parsed.sources?.length) {
        const { error } = await supabase
          .from('sources')
          .upsert(parsed.sources, { onConflict: 'key' });
        if (error) throw error;
      }
      if (parsed.paymentMethods?.length) {
        const { error } = await supabase
          .from('payment_methods')
          .upsert(parsed.paymentMethods, { onConflict: 'key' });
        if (error) throw error;
      }
      if (parsed.children?.length) {
        const { error } = await supabase
          .from('children')
          .upsert(parsed.children, { onConflict: 'id' });
        if (error) throw error;
      }
      if (parsed.categories?.length) {
        const { error } = await supabase
          .from('categories')
          .upsert(parsed.categories, { onConflict: 'id' });
        if (error) throw error;
      }
      if (parsed.recurringRules?.length) {
        const { error } = await supabase
          .from('recurring_rules')
          .upsert(parsed.recurringRules, { onConflict: 'id' });
        if (error) throw error;
      }
      if (parsed.transactions?.length) {
        // total_amount ist GENERATED ALWAYS und darf nicht mitgesendet werden
        const cleanTx = parsed.transactions.map(({ total_amount: _ignored, ...rest }) => rest);
        const { error } = await supabase
          .from('transactions')
          .upsert(cleanTx, { onConflict: 'id' });
        if (error) throw error;
      }

      showToast('Backup erfolgreich wiederhergestellt!', 'success');
      await refreshData();
    } catch (err) {
      showToast(getErrorMessage(err, 'Backup-Wiederherstellung fehlgeschlagen'), 'error');
    } finally {
      setRestoringBackup(false);
    }
  };

  const handleExportCsv = () => {
    const childMap = new Map(childrenList.map((c) => [c.id, c.name]));
    const catMap = new Map(categories.map((c) => [c.id, c.name]));

    const header = [
      'Datum',
      'Kind',
      'Kategorie',
      'Quelle',
      'Zahlungsmittel',
      'Sachwert',
      'Geschenk',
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
        getSourceLabel(tx.source),
        (tx.payment_method ? getPaymentMethod(tx.payment_method)?.label : '') ?? '',
        tx.is_in_kind ? 'Ja' : 'Nein',
        tx.is_gift ? 'Ja' : 'Nein',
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
    <div className="space-y-6 rounded-3xl bg-indigo-50/40 dark:bg-indigo-950/15 border border-indigo-200/60 dark:border-indigo-900/40 p-3 sm:p-5">
      {/* Einstellungen-Header */}
      <div className="flex items-center gap-3 px-2 pt-1">
        <div className="p-2.5 rounded-2xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/20">
          <SettingsIcon className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Einstellungen & Verwaltung
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Stammdaten, Kategorien, Buckets, Geldquellen & Datensicherung
          </p>
        </div>
      </div>

      {/* Darstellung & Dark Modes */}
      <section className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-indigo-100 dark:border-indigo-900/50 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Darstellung & Dark Modes
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Wähle zwischen Light Mode und 4 abgestimmten Dark-Mode-Farbwelten.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-2xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors ${
                theme === 'light'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-colors ${
                theme === 'dark'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {DARK_THEME_PRESETS.map((preset) => {
            const active = theme === 'dark' && darkVariant === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDarkVariant(preset.id)}
                className={`text-left p-3.5 rounded-2xl border-2 transition-all ${
                  active
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-slate-800/80 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-1.5">
                    {preset.swatches.map((color, idx) => (
                      <span
                        key={idx}
                        className="w-4 h-4 rounded-full border border-white/20 shadow-2xs"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                  {active && (
                    <span className="w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {preset.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Kinder verwalten */}
      <section className="rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-indigo-100 dark:border-indigo-900/50 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
            <Users className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Kinder verwalten
          </h2>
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
              <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingIconCatId((prev) => (prev === cat.id ? null : cat.id))
                    }
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center shrink-0 transition-colors"
                    title="Icon ändern"
                  >
                    <CategoryIcon name={cat.icon} className="w-4 h-4" />
                  </button>

                  {editingIconCatId === cat.id && (
                    <div className="absolute left-0 top-full mt-2 z-30 w-64 p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl grid grid-cols-6 gap-1.5">
                      {AVAILABLE_ICONS.map((icon) => (
                        <button
                          key={icon}
                          type="button"
                          onClick={() => {
                            setEditingIconCatId(null);
                            if (icon !== cat.icon) {
                              handleUpdateCategory(cat.id, { icon });
                            }
                          }}
                          title={ICON_LABELS[icon] ?? icon}
                          className={`p-2 rounded-xl flex items-center justify-center transition-colors ${
                            cat.icon === icon
                              ? 'bg-blue-600 text-white'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <CategoryIcon name={icon} className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <input
                    type="text"
                    defaultValue={cat.name}
                    onBlur={(e) => {
                      const next = e.target.value.trim();
                      if (next && next !== cat.name) {
                        handleUpdateCategory(cat.id, { name: next });
                      }
                    }}
                    className="px-2.5 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white max-w-[190px]"
                  />
                  <select
                    value={cat.bucket}
                    onChange={(e) =>
                      handleUpdateCategory(cat.id, { bucket: e.target.value })
                    }
                    className="px-2 py-1 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    {bucketsList.map((b) => (
                      <option key={b.key} value={b.key}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-xs text-slate-400">
                    ({cat.unit_type})
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {(cat.unit_type === 'km' || cat.unit_type === 'days') && (
                  <>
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
                      type="button"
                      onClick={() => handleSaveRate(cat.id)}
                      className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 hover:bg-blue-100"
                      title="Satz speichern"
                    >
                      <Save className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => handleDeleteCategory(cat.id, cat.name)}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title="Kategorie löschen"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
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
          <div className="relative">
            <button
              type="button"
              onClick={() => setIconPickerOpen((prev) => !prev)}
              className="w-full px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm flex items-center justify-between gap-2"
              title="Symbol wählen"
            >
              <span className="flex items-center gap-2 truncate">
                <CategoryIcon name={newCatIcon} className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="truncate">{ICON_LABELS[newCatIcon] ?? newCatIcon}</span>
              </span>
              <span className="text-[10px] text-slate-400">▼</span>
            </button>

            {iconPickerOpen && (
              <div className="absolute left-0 bottom-full mb-2 z-30 w-64 p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl grid grid-cols-6 gap-1.5">
                {AVAILABLE_ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => {
                      setNewCatIcon(icon);
                      setIconPickerOpen(false);
                    }}
                    title={ICON_LABELS[icon] ?? icon}
                    className={`p-2 rounded-xl flex items-center justify-center transition-colors ${
                      newCatIcon === icon
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <CategoryIcon name={icon} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <select
            value={newCatBucket}
            onChange={(e) => setNewCatBucket(e.target.value as CategoryBucket)}
            className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          >
            {bucketsList.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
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

      {/* Buckets verwalten */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Buckets verwalten
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              z. B. Alltag & Konsum, Meilensteine, Urlaub, Vorsorge & Sparen.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {bucketsList.map((b) => (
            <div
              key={b.key}
              className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <input
                  type="text"
                  defaultValue={b.label}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== b.label) {
                      handleUpdateBucket(b.key, next);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold flex-1 max-w-xs"
                />
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  {b.key}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleDeleteBucket(b.key, b.label)}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="Bucket löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddBucket} className="flex gap-2.5 pt-1">
          <input
            type="text"
            placeholder="Neuer Bucket (z. B. Gesundheit & Brille)"
            value={newBucketLabel}
            onChange={(e) => setNewBucketLabel(e.target.value)}
            required
            className="flex-1 px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={savingBucket}
            className="py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center gap-1.5"
          >
            {savingBucket ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Hinzufügen</span>
          </button>
        </form>
      </section>

      {/* Geldquellen verwalten */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Geldquellen verwalten
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              z. B. Eltern, Oma / Familie, Sachwert oder eigenes Konto.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {sourcesList.map((src) => (
            <div
              key={src.key}
              className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <input
                  type="text"
                  defaultValue={src.label}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== src.label) {
                      handleUpdateSource(src.key, next);
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold flex-1 max-w-xs"
                />
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  {src.key}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleDeleteSource(src.key, src.label)}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="Geldquelle löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddSource} className="flex gap-2.5 pt-1">
          <input
            type="text"
            placeholder="Neue Geldquelle (z. B. Opa, Sparkonto...)"
            value={newSourceLabel}
            onChange={(e) => setNewSourceLabel(e.target.value)}
            required
            className="flex-1 px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={savingSource}
            className="py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center gap-1.5"
          >
            {savingSource ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Hinzufügen</span>
          </button>
        </form>
      </section>

      {/* Zahlungsmittel verwalten */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Zahlungsmittel verwalten
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              z. B. DKB, Revolut, PayPal, Giro, Amex, easyBank VISA, LH Master, Bar, KK.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {paymentMethodsList.map((pm) => (
            <div
              key={pm.key}
              className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingIconPmKey((prev) => (prev === pm.key ? null : pm.key))
                    }
                    className="w-9 h-9 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-blue-500 flex items-center justify-center shrink-0 transition-colors"
                    title="Icon ändern"
                  >
                    <CategoryIcon name={pm.icon} className="w-4 h-4" />
                  </button>

                  {editingIconPmKey === pm.key && (
                    <div className="absolute left-0 top-full mt-2 z-30 w-64 p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl grid grid-cols-6 gap-1.5">
                      {AVAILABLE_ICONS.map((icon) => (
                        <button
                          key={icon}
                          type="button"
                          onClick={() => {
                            setEditingIconPmKey(null);
                            if (icon !== pm.icon) {
                              handleUpdatePaymentMethod(pm.key, { icon });
                            }
                          }}
                          title={ICON_LABELS[icon] ?? icon}
                          className={`p-2 rounded-xl flex items-center justify-center transition-colors ${
                            pm.icon === icon
                              ? 'bg-blue-600 text-white'
                              : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <CategoryIcon name={icon} className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  defaultValue={pm.label}
                  onBlur={(e) => {
                    const next = e.target.value.trim();
                    if (next && next !== pm.label) {
                      handleUpdatePaymentMethod(pm.key, { label: next });
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold flex-1 max-w-xs"
                />
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  {pm.key}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handleDeletePaymentMethod(pm.key, pm.label)}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="Zahlungsmittel löschen"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddPaymentMethod} className="flex flex-wrap gap-2.5 pt-1">
          <input
            type="text"
            placeholder="Neues Zahlungsmittel (z. B. N26, Klarna...)"
            value={newPmLabel}
            onChange={(e) => setNewPmLabel(e.target.value)}
            required
            className="flex-1 min-w-[180px] px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
          />

          <div className="relative">
            <button
              type="button"
              onClick={() => setPmIconPickerOpen((prev) => !prev)}
              className="px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm flex items-center gap-2"
              title="Symbol wählen"
            >
              <CategoryIcon name={newPmIcon} className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{ICON_LABELS[newPmIcon] ?? newPmIcon}</span>
              <span className="text-[10px] text-slate-400">▼</span>
            </button>

            {pmIconPickerOpen && (
              <div className="absolute left-0 bottom-full mb-2 z-30 w-64 p-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl grid grid-cols-6 gap-1.5">
                {AVAILABLE_ICONS.map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    onClick={() => {
                      setNewPmIcon(icon);
                      setPmIconPickerOpen(false);
                    }}
                    title={ICON_LABELS[icon] ?? icon}
                    className={`p-2 rounded-xl flex items-center justify-center transition-colors ${
                      newPmIcon === icon
                        ? 'bg-blue-600 text-white'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <CategoryIcon name={icon} className="w-4 h-4" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingPm}
            className="py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center gap-1.5"
          >
            {savingPm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>Hinzufügen</span>
          </button>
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

      {/* Voll-Backup (JSON) */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            Voll-Backup (JSON)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Sichert & stellt alles wieder her: Kinder, Buckets, Geldquellen, Kategorien, Daueraufträge & Buchungen.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreBackupJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExportBackupJson}
            className="px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-bold text-sm flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Backup erstellen</span>
          </button>
          <button
            type="button"
            disabled={restoringBackup}
            onClick={() => backupInputRef.current?.click()}
            className="px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm flex items-center gap-2 disabled:opacity-50"
          >
            {restoringBackup ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>Backup einspielen</span>
          </button>
        </div>
      </section>

      {/* Alle Buchungen löschen (für Tests) */}
      <section className="rounded-3xl bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/60 p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Alle Buchungen löschen (Test-Reset)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Entfernt alle {transactions.length} Buchungen unwiderruflich. Kinder, Kategorien, Geldquellen und Daueraufträge bleiben erhalten.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDeleteAllTransactions}
          disabled={deletingAllTx || transactions.length === 0}
          className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 shrink-0"
        >
          {deletingAllTx ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
          <span>Alle Buchungen löschen</span>
        </button>
      </section>
    </div>
  );
}
