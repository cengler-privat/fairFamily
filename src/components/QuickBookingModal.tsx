import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  X,
  Sparkles,
  Loader2,
  Check,
  Users,
  Gift,
  Package,
  Copy,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { supabase } from '../lib/supabase';
import { analyzeReceipt, isAiWorkerConfigured, uploadReceiptFile } from '../lib/ai';
import { CategoryIcon, formatCurrency, getErrorMessage } from '../lib/icons';
import type { Transaction, TransactionSource } from '../types/database';

export interface QuickBookingPrefill {
  childId?: string;
  amount?: string;
  note?: string;
}

interface QuickBookingModalProps {
  open: boolean;
  onClose: () => void;
  editingTransaction?: Transaction | null;
  prefill?: QuickBookingPrefill | null;
}

export function QuickBookingModal({
  open,
  onClose,
  editingTransaction = null,
  prefill = null,
}: QuickBookingModalProps) {
  const { childrenList, categories, sourcesList, paymentMethodsList, refreshData, showToast } =
    useData();

  const [childSelection, setChildSelection] = useState<string>('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [quantityInput, setQuantityInput] = useState<string>('1');
  const [source, setSource] = useState<TransactionSource>('eltern');
  const [paymentMethod, setPaymentMethod] = useState<string>('');
  const [isInKind, setIsInKind] = useState<boolean>(false);
  const [isGift, setIsGift] = useState<boolean>(false);
  const [date, setDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState<string>('');
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [aiExtracted, setAiExtracted] = useState<boolean>(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    if (editingTransaction) {
      const cat = categories.find((c) => c.id === editingTransaction.category_id);
      const unitBased = cat?.unit_type === 'km' || cat?.unit_type === 'days';

      setChildSelection(editingTransaction.child_id);
      setCategoryId(editingTransaction.category_id ?? categories[0]?.id ?? '');
      setDate(editingTransaction.date);
      setNote(editingTransaction.note ?? '');
      setReceiptPath(editingTransaction.receipt_path);
      setAiExtracted(editingTransaction.ai_extracted);
      setSource(editingTransaction.source);
      setPaymentMethod(editingTransaction.payment_method ?? '');
      setIsInKind(editingTransaction.is_in_kind);
      setIsGift(editingTransaction.is_gift);

      if (unitBased) {
        setQuantityInput(String(editingTransaction.quantity));
        setAmountInput('');
      } else {
        setAmountInput(String(editingTransaction.total_amount));
        setQuantityInput('1');
      }
      return;
    }

    setChildSelection(prefill?.childId || childrenList[0]?.id || '');
    setCategoryId(categories[0]?.id || '');
    setDate(new Date().toISOString().slice(0, 10));
    setNote(prefill?.note || '');
    setReceiptPath(null);
    setAiExtracted(false);
    setSource(sourcesList[0]?.key || 'eltern');
    setPaymentMethod('');
    setIsInKind(false);
    setIsGift(false);

    const defaultCat = categories[0];
    if (prefill?.amount) {
      setAmountInput(prefill.amount);
      setQuantityInput('1');
    } else if (defaultCat) {
      if (defaultCat.unit_type === 'km' || defaultCat.unit_type === 'days') {
        setQuantityInput(defaultCat.default_amount ? String(defaultCat.default_amount) : '1');
        setAmountInput('');
      } else {
        setAmountInput(defaultCat.default_amount ? String(defaultCat.default_amount) : '');
        setQuantityInput('1');
      }
    }
  }, [open, editingTransaction, prefill, childrenList, categories, sourcesList]);

  if (!open) return null;

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const isUnitBased =
    selectedCategory?.unit_type === 'km' || selectedCategory?.unit_type === 'days';

  const parsedQty = parseFloat(quantityInput.replace(',', '.')) || 0;
  const parsedAmount = parseFloat(amountInput.replace(',', '.')) || 0;
  const computedTotal = isUnitBased
    ? parsedQty * (selectedCategory?.unit_rate ?? 1)
    : parsedAmount;

  const handleSelectCategory = (catId: string) => {
    setCategoryId(catId);
    const cat = categories.find((c) => c.id === catId);
    if (!cat) return;

    if (cat.unit_type === 'km' || cat.unit_type === 'days') {
      setQuantityInput(cat.default_amount ? String(cat.default_amount) : '1');
      setIsInKind(true);
    } else {
      setIsInKind(false);
      if (!amountInput && cat.default_amount) {
        setAmountInput(String(cat.default_amount));
      }
    }
  };

  const handleReceiptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAnalyzing(true);
    try {
      const uploadedPath = await uploadReceiptFile(file, 'receipts');
      setReceiptPath(uploadedPath);

      if (isAiWorkerConfigured) {
        const result = await analyzeReceipt(file, childrenList, categories);
        if (result.date) setDate(result.date);
        if (result.note) setNote(result.note);
        if (result.suggested_child_id && childrenList.some((c) => c.id === result.suggested_child_id)) {
          setChildSelection(result.suggested_child_id);
        }
        if (
          result.suggested_category_id &&
          categories.some((c) => c.id === result.suggested_category_id)
        ) {
          setCategoryId(result.suggested_category_id);
        }
        if (typeof result.amount === 'number' && result.amount > 0) {
          setAmountInput(result.amount.toFixed(2));
        }
        setAiExtracted(true);
        showToast('Beleg hochgeladen & per KI vorausgefüllt!', 'success');
      } else {
        showToast('Beleg hochgeladen (KI-Worker-URL nicht konfiguriert).', 'info');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Fehler beim Beleg-Upload',
        'error'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (childrenList.length === 0) {
      showToast('Bitte lege zuerst mindestens ein Kind in den Einstellungen an.', 'error');
      return;
    }

    if (!childSelection) {
      showToast('Bitte wähle ein Kind aus.', 'error');
      return;
    }

    if (!categoryId) {
      showToast('Bitte wähle eine Kategorie aus.', 'error');
      return;
    }

    if (computedTotal <= 0) {
      showToast('Bitte gib einen gültigen Betrag oder eine Menge > 0 ein.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingTransaction) {
        const { error } = await supabase
          .from('transactions')
          .update({
            child_id: childSelection,
            category_id: categoryId,
            date,
            source,
            payment_method: paymentMethod || null,
            is_in_kind: isInKind,
            is_gift: isGift,
            quantity: isUnitBased ? parsedQty : 1,
            unit_price: isUnitBased ? selectedCategory?.unit_rate ?? 1 : parsedAmount,
            note: note || null,
            receipt_path: receiptPath,
            ai_extracted: aiExtracted,
          })
          .eq('id', editingTransaction.id);
        if (error) throw error;
        showToast('Buchung aktualisiert!', 'success');
      } else {
        const isSplitBoth = childSelection === 'BOTH' && childrenList.length >= 2;

        if (isSplitBoth) {
          const targetChildren = childrenList.slice(0, 2);
          const halfQty = isUnitBased ? Number((parsedQty / 2).toFixed(2)) : 1;
          const unitPrice = isUnitBased
            ? selectedCategory?.unit_rate ?? 1
            : Number((computedTotal / 2).toFixed(2));

          const rows = targetChildren.map((child) => ({
            child_id: child.id,
            category_id: categoryId,
            date,
            source,
            payment_method: paymentMethod || null,
            is_in_kind: isInKind,
            is_gift: isGift,
            quantity: halfQty,
            unit_price: unitPrice,
            note: note ? `${note} (50/50 Split)` : '50/50 Split',
            receipt_path: receiptPath,
            ai_extracted: aiExtracted,
            is_recurring_instance: false,
          }));

          const { error } = await supabase.from('transactions').insert(rows);
          if (error) throw error;
          showToast('Buchung 50/50 für beide Kinder gespeichert!', 'success');
        } else {
          const { error } = await supabase.from('transactions').insert({
            child_id: childSelection,
            category_id: categoryId,
            date,
            source,
            payment_method: paymentMethod || null,
            is_in_kind: isInKind,
            is_gift: isGift,
            quantity: isUnitBased ? parsedQty : 1,
            unit_price: isUnitBased ? selectedCategory?.unit_rate ?? 1 : parsedAmount,
            note: note || null,
            receipt_path: receiptPath,
            ai_extracted: aiExtracted,
            is_recurring_instance: false,
          });
          if (error) throw error;
          showToast('Buchung gespeichert!', 'success');
        }
      }

      await refreshData();
      onClose();
    } catch (err) {
      showToast(
        getErrorMessage(err, 'Speichern fehlgeschlagen'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!childSelection || !categoryId || computedTotal <= 0) {
      showToast('Bitte alle Pflichtfelder gültig ausfüllen.', 'error');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('transactions').insert({
        child_id: childSelection,
        category_id: categoryId,
        date,
        source,
        payment_method: paymentMethod || null,
        is_in_kind: isInKind,
        is_gift: isGift,
        quantity: isUnitBased ? parsedQty : 1,
        unit_price: isUnitBased ? selectedCategory?.unit_rate ?? 1 : parsedAmount,
        note: note || null,
        receipt_path: receiptPath,
        ai_extracted: aiExtracted,
        is_recurring_instance: false,
      });
      if (error) throw error;

      showToast('Kopie als neue Buchung gespeichert!', 'success');
      await refreshData();
      onClose();
    } catch (err) {
      showToast(getErrorMessage(err, 'Kopieren fehlgeschlagen'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs">
      <div className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 pb-safe">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {editingTransaction ? 'Buchung bearbeiten' : 'Schnellbuchung'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Schließen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Beleg-Upload & KI-Auto-Fill */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-50 to-sky-50 dark:from-blue-950/40 dark:to-sky-950/40 border border-blue-200/70 dark:border-blue-800/60">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-blue-900 dark:text-blue-200">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Beleg-Scan & KI-Auto-Fill</span>
              </div>
              {receiptPath && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/50 px-2 py-0.5 rounded-full">
                  <Check className="w-3 h-3" /> Beleg angehängt
                </span>
              )}
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptFile}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              onChange={handleReceiptFile}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={analyzing}
                onClick={() => cameraInputRef.current?.click()}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                <span>Fotografieren</span>
              </button>
              <button
                type="button"
                disabled={analyzing}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4" />
                )}
                <span>Datei wählen</span>
              </button>
            </div>
          </div>

          {/* Kind-Auswahl */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Für wen?
            </label>
            {childrenList.length === 0 ? (
              <p className="text-sm text-amber-600 dark:text-amber-400">
                Noch keine Kinder angelegt – bitte unter Einstellungen hinzufügen.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {childrenList.map((child) => {
                  const selected = childSelection === child.id;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() => setChildSelection(child.id)}
                      className={`flex items-center justify-center gap-2 py-3.5 px-3 rounded-2xl border-2 font-semibold text-sm transition-all ${
                        selected
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: child.color_hex }}
                      />
                      <span className="truncate">{child.name}</span>
                    </button>
                  );
                })}
                {!editingTransaction && childrenList.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => setChildSelection('BOTH')}
                    className={`col-span-2 sm:col-span-1 flex items-center justify-center gap-2 py-3.5 px-3 rounded-2xl border-2 font-semibold text-sm transition-all ${
                      childSelection === 'BOTH'
                        ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Users className="w-4 h-4 shrink-0" />
                    <span>Beide (50/50)</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Kategorie-Kacheln */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Kategorie
            </label>
            <div className="grid grid-cols-3 gap-2">
              {categories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleSelectCategory(cat.id)}
                    className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-2xl border text-center transition-all min-h-[76px] ${
                      selected
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 ring-1 ring-blue-600'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <CategoryIcon name={cat.icon} className="w-5 h-5" />
                    <span className="text-xs font-medium leading-tight line-clamp-2">
                      {cat.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Betrag oder Menge (km/Tage) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isUnitBased ? (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Menge ({selectedCategory?.unit_type === 'km' ? 'Kilometer' : 'Tage'})
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    inputMode="decimal"
                    value={quantityInput}
                    onChange={(e) => setQuantityInput(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-lg font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                    × {formatCurrency(selectedCategory?.unit_rate ?? 0)} ={' '}
                    <span className="text-blue-600 dark:text-blue-400 font-bold">
                      {formatCurrency(computedTotal)}
                    </span>
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Betrag (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-lg font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Datum
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                required
              />
            </div>
          </div>

          {/* Quelle */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Quelle
            </label>
            <div className="flex flex-wrap gap-2">
              {sourcesList.map((src) => (
                <button
                  key={src.key}
                  type="button"
                  onClick={() => setSource(src.key)}
                  className={`flex-1 min-w-[90px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                    source === src.key
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </div>

          {/* Zahlungsmittel */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Zahlungsmittel (optional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {paymentMethodsList.map((pm) => {
                const selected = paymentMethod === pm.key;
                return (
                  <button
                    key={pm.key}
                    type="button"
                    onClick={() => setPaymentMethod(selected ? '' : pm.key)}
                    className={`inline-flex items-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border transition-all ${
                      selected
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <CategoryIcon name={pm.icon} className="w-3.5 h-3.5" />
                    <span>{pm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Merkmale: Sachwert & Geschenk */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setIsInKind((prev) => !prev)}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                isInKind
                  ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>Sachwert</span>
            </button>

            <button
              type="button"
              onClick={() => setIsGift((prev) => !prev)}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
                isGift
                  ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Gift className="w-4 h-4" />
              <span>Geschenk</span>
            </button>
          </div>

          {/* Notiz */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Notiz (optional)
            </label>
            <input
              type="text"
              placeholder="z. B. Semesterticket, Kino, Schuhe..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Submit */}
          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              disabled={saving || analyzing}
              className="flex-1 py-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-base shadow-lg shadow-blue-600/25 transition-all disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="w-5 h-5 animate-spin" />}
              <span>
                {editingTransaction
                  ? `Änderungen speichern (${formatCurrency(computedTotal)})`
                  : childSelection === 'BOTH'
                    ? `50/50 Split verbuchen (${formatCurrency(computedTotal)})`
                    : `Verbuchen (${formatCurrency(computedTotal)})`}
              </span>
            </button>

            {editingTransaction && (
              <button
                type="button"
                disabled={saving || analyzing}
                onClick={handleDuplicate}
                title="Als neue Buchung kopieren"
                aria-label="Als neue Buchung kopieren"
                className="p-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all disabled:opacity-60 flex items-center justify-center shrink-0"
              >
                <Copy className="w-5 h-5" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
