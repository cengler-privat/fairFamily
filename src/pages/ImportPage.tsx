import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  Sparkles,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  X,
  Trash2,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { supabase } from '../lib/supabase';
import { analyzeStatement, deleteReceiptFiles, isAiWorkerConfigured, uploadReceiptFile } from '../lib/ai';
import { formatCurrency, getErrorMessage } from '../lib/icons';
import type { TransactionSource } from '../types/database';

interface ReviewRow {
  rowId: string;
  selected: boolean;
  isDuplicate: boolean;
  date: string;
  note: string;
  amount: number;
  childSelection: string; // child_id or 'BOTH'
  categoryId: string;
  source: TransactionSource;
  paymentMethod: string;
  isInKind: boolean;
  isGift: boolean;
  direction?: 'zahlung' | 'gutschrift';
}

export function ImportPage() {
  const {
    childrenList,
    categories,
    sourcesList,
    paymentMethodsList,
    transactions,
    refreshData,
    showToast,
  } = useData();
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statementPath, setStatementPath] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [isStructuredCsv, setIsStructuredCsv] = useState(false);
  const [importModeModalOpen, setImportModeModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const checkDuplicate = (date: string, amount: number): boolean => {
    if (!date) return false;
    const month = date.slice(0, 7);
    return transactions.some((tx) => {
      if (tx.date.slice(0, 7) !== month) return false;
      const sameFull = Math.abs(tx.total_amount - amount) < 0.02;
      const sameHalf = Math.abs(tx.total_amount - amount / 2) < 0.02;
      return sameFull || sameHalf;
    });
  };

  const parseCsvLine = (line: string, delimiter = ';'): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const normalizeDate = (raw: string): string => {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const deMatch = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (deMatch) {
      return `${deMatch[3]}-${deMatch[2].padStart(2, '0')}-${deMatch[1].padStart(2, '0')}`;
    }
    return new Date().toISOString().slice(0, 10);
  };

  const parseGermanNumber = (raw: string | undefined): number => {
    if (!raw) return 0;
    const cleaned = raw.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '');
    return parseFloat(cleaned) || 0;
  };

  const tryParseFairFamilyCsv = (text: string): ReviewRow[] | null => {
    const cleanText = text.replace(/^\uFEFF/, '');
    const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length < 2) return null;

    const headerCols = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
    if (
      headerCols[0] !== 'datum' ||
      headerCols[1] !== 'kind' ||
      headerCols[2] !== 'kategorie'
    ) {
      return null;
    }

    const colIdx = (name: string) => headerCols.indexOf(name);
    const idxDatum = colIdx('datum');
    const idxKind = colIdx('kind');
    const idxKategorie = colIdx('kategorie');
    const idxQuelle = colIdx('quelle');
    const idxZahlungsmittel = colIdx('zahlungsmittel');
    const idxSachwert = colIdx('sachwert');
    const idxGeschenk = colIdx('geschenk');
    const idxGesamt = colIdx('gesamtbetrag');
    const idxEinzel = colIdx('einzelpreis');
    const idxNotiz = colIdx('notiz');

    const defaultChildId = childrenList[0]?.id ?? '';
    const defaultCatId = categories[0]?.id ?? '';
    const defaultSourceKey = sourcesList[0]?.key ?? 'eltern';

    const parsed: ReviewRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const date = normalizeDate(cols[idxDatum] ?? '');
      const childName = (cols[idxKind] ?? '').toLowerCase();
      const catName = (cols[idxKategorie] ?? '').toLowerCase();
      const sourceName = (idxQuelle >= 0 ? cols[idxQuelle] ?? '' : '').toLowerCase();
      const pmName = (idxZahlungsmittel >= 0 ? cols[idxZahlungsmittel] ?? '' : '').toLowerCase();

      const matchedChild = childrenList.find((c) => c.name.toLowerCase() === childName);
      const matchedCat = categories.find((c) => c.name.toLowerCase() === catName);
      const matchedSource = sourcesList.find(
        (s) => s.label.toLowerCase() === sourceName || s.key.toLowerCase() === sourceName
      );
      const matchedPm = paymentMethodsList.find(
        (pm) => pm.label.toLowerCase() === pmName || pm.key.toLowerCase() === pmName
      );

      const amount =
        idxGesamt >= 0
          ? parseGermanNumber(cols[idxGesamt])
          : idxEinzel >= 0
            ? parseGermanNumber(cols[idxEinzel])
            : 0;

      const isInKindRaw = (idxSachwert >= 0 ? cols[idxSachwert] ?? '' : '').toLowerCase();
      const isGiftRaw = (idxGeschenk >= 0 ? cols[idxGeschenk] ?? '' : '').toLowerCase();
      const isInKind = isInKindRaw === 'ja' || isInKindRaw === 'true' || isInKindRaw === '1';
      const isGift = isGiftRaw === 'ja' || isGiftRaw === 'true' || isGiftRaw === '1';
      const note = idxNotiz >= 0 ? cols[idxNotiz] ?? '' : '';
      const isDuplicate = checkDuplicate(date, amount);

      parsed.push({
        rowId: `${Date.now()}-csv-${i}`,
        selected: !isDuplicate,
        isDuplicate,
        date,
        note,
        amount,
        childSelection: matchedChild?.id ?? defaultChildId,
        categoryId: matchedCat?.id ?? defaultCatId,
        source: matchedSource?.key ?? defaultSourceKey,
        paymentMethod: matchedPm?.key ?? '',
        isInKind,
        isGift,
      });
    }

    return parsed;
  };

  const processFile = async (file: File) => {
    setAnalyzing(true);
    setFileName(file.name);
    setRows([]);
    setIsStructuredCsv(false);

    try {
      const isCsv =
        file.type === 'text/csv' ||
        file.type === 'text/plain' ||
        file.name.toLowerCase().endsWith('.csv');

      if (isCsv) {
        const csvText = await file.text();
        const directRows = tryParseFairFamilyCsv(csvText);
        if (directRows !== null) {
          setStatementPath(null);
          setIsStructuredCsv(true);
          setRows(directRows);
          showToast(
            `${directRows.length} Buchungen aus FairFamily-CSV geladen.`,
            'success'
          );
          return;
        }
      }

      if (!isAiWorkerConfigured) {
        showToast('VITE_AI_WORKER_URL ist nicht konfiguriert.', 'error');
        return;
      }

      const uploadedPath = await uploadReceiptFile(file, 'statements');
      setStatementPath(uploadedPath);

      const res = await analyzeStatement(file, childrenList, categories);
      const defaultChildId = childrenList[0]?.id ?? '';
      const defaultCatId = categories[0]?.id ?? '';

      const mapped: ReviewRow[] = (res.items ?? []).map((item, idx) => {
        const isDuplicate = checkDuplicate(item.date, Number(item.amount) || 0);
        const direction = item.direction === 'zahlung' ? 'zahlung' : 'gutschrift';
        const validChild = childrenList.some((c) => c.id === item.suggested_child_id)
          ? item.suggested_child_id
          : defaultChildId;
        const validCat = categories.some((c) => c.id === item.suggested_category_id)
          ? item.suggested_category_id
          : defaultCatId;

        return {
          rowId: `${Date.now()}-${idx}`,
          selected: !isDuplicate && direction !== 'gutschrift',
          isDuplicate,
          date: item.date || new Date().toISOString().slice(0, 10),
          note: item.note || '',
          amount: Number(item.amount) || 0,
          childSelection:
            item.split_both && childrenList.length >= 2 ? 'BOTH' : validChild,
          categoryId: validCat,
          source: item.source === 'sachwert' ? 'eltern' : item.source || 'eltern',
          paymentMethod: '',
          isInKind: item.source === 'sachwert',
          isGift: false,
          direction,
        };
      });

      setRows(mapped);
      if (mapped.length === 0) {
        showToast('Keine kinderbezogenen Buchungen im Auszug erkannt.', 'info');
      } else {
        showToast(`${mapped.length} relevante Buchungen erkannt.`, 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Analyse fehlgeschlagen',
        'error'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const updateRow = (rowId: string, patch: Partial<ReviewRow>) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const handleBookClick = () => {
    const activeRows = rows.filter((r) => r.selected && r.amount > 0);
    if (activeRows.length === 0) {
      showToast('Keine gültigen Zeilen ausgewählt.', 'info');
      return;
    }

    if (childrenList.length === 0) {
      showToast('Bitte zuerst Kinder in den Einstellungen anlegen.', 'error');
      return;
    }

    if (transactions.length > 0) {
      setImportModeModalOpen(true);
    } else {
      executeBooking(false);
    }
  };

  const executeBooking = async (deleteExistingFirst: boolean) => {
    const activeRows = rows.filter((r) => r.selected && r.amount > 0);
    if (activeRows.length === 0) return;

    setImportModeModalOpen(false);
    setSaving(true);
    try {
      if (deleteExistingFirst) {
        const oldPaths = transactions.map((t) => t.receipt_path);
        const { error: delError } = await supabase
          .from('transactions')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (delError) throw delError;
        await deleteReceiptFiles(oldPaths);
      }

      const inserts: Array<Record<string, unknown>> = [];

      for (const row of activeRows) {
        if (row.childSelection === 'BOTH' && childrenList.length >= 2) {
          const halfAmount = Number((row.amount / 2).toFixed(2));
          for (const child of childrenList.slice(0, 2)) {
            inserts.push({
              child_id: child.id,
              category_id: row.categoryId || null,
              date: row.date,
              source: row.source,
              payment_method: row.paymentMethod || null,
              is_in_kind: row.isInKind,
              is_gift: row.isGift,
              quantity: 1,
              unit_price: halfAmount,
              note: row.note ? `${row.note} (50/50 Split)` : '50/50 Split',
              receipt_path: statementPath,
              ai_extracted: !isStructuredCsv,
              is_recurring_instance: false,
            });
          }
        } else {
          inserts.push({
            child_id: row.childSelection || childrenList[0].id,
            category_id: row.categoryId || null,
            date: row.date,
            source: row.source,
            payment_method: row.paymentMethod || null,
            is_in_kind: row.isInKind,
            is_gift: row.isGift,
            quantity: 1,
            unit_price: row.amount,
            note: row.note || null,
            receipt_path: statementPath,
            ai_extracted: !isStructuredCsv,
            is_recurring_instance: false,
          });
        }
      }

      const { error } = await supabase.from('transactions').insert(inserts);
      if (error) throw error;

      showToast(
        deleteExistingFirst
          ? `Bestehende Buchungen gelöscht & ${inserts.length} Buchung(en) importiert!`
          : `${inserts.length} Buchung(en) erfolgreich importiert!`,
        'success'
      );
      setRows([]);
      setFileName(null);
      setStatementPath(null);
      await refreshData();
    } catch (err) {
      showToast(
        getErrorMessage(err, 'Import fehlgeschlagen'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = rows.filter((r) => r.selected).length;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-xs">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Kontoauszug importieren
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              KI filtert automatisch Haushaltsausgaben heraus und erkennt Kinder-Unterstützungen.
            </p>
          </div>
        </div>

        {/* Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => !analyzing && fileInputRef.current?.click()}
          className={`mt-4 border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all ${
            dragging
              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
              : 'border-slate-300 dark:border-slate-700 hover:border-blue-400 bg-slate-50/70 dark:bg-slate-800/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.csv,application/pdf,text/csv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) processFile(f);
            }}
            className="hidden"
          />

          {analyzing ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
              <p className="font-semibold text-sm text-slate-700 dark:text-slate-200">
                Analysiere {fileName}...
              </p>
              <p className="text-xs text-slate-500">
                Kontoauszug wird hochgeladen und per KI ausgewertet.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <UploadCloud className="w-10 h-10 text-blue-600 dark:text-blue-400" />
              <p className="font-bold text-sm text-slate-800 dark:text-slate-100">
                PDF oder CSV hier ablegen oder antippen
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                Inklusive automatischem Dauerauftrags- & Duplikat-Check
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Review-Liste */}
      {rows.length > 0 && (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Review-Liste ({selectedCount} von {rows.length} ausgewählt)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prüfe und passe die erkannten Einträge vor dem Verbuchen an.
              </p>
            </div>

            <button
              onClick={handleBookClick}
              disabled={saving || selectedCount === 0}
              className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md shadow-blue-600/20 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>Ausgewählte verbuchen ({selectedCount})</span>
            </button>
          </div>

          <div className="space-y-3">
            {rows.map((row) => (
              <div
                key={row.rowId}
                className={`p-4 rounded-2xl border transition-all ${
                  row.direction === 'gutschrift'
                    ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/30'
                    : row.selected
                      ? 'border-blue-200 dark:border-blue-800/70 bg-blue-50/30 dark:bg-blue-950/20'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 opacity-75'
                }`}
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={row.selected}
                    onChange={(e) =>
                      updateRow(row.rowId, { selected: e.target.checked })
                    }
                    className="mt-1.5 w-5 h-5 rounded accent-blue-600 shrink-0"
                  />

                  <div className="flex-1 space-y-3">
                    {(row.isDuplicate || row.direction) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.direction === 'gutschrift' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-200 text-xs font-bold">
                            Gutschrift (abgewählt)
                          </span>
                        )}
                        {row.direction === 'zahlung' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-200 text-xs font-semibold">
                            Zahlung
                          </span>
                        )}
                        {row.isDuplicate && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 text-xs font-semibold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Möglicher Dauerauftrag / Duplikat</span>
                          </span>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                      <input
                        type="date"
                        value={row.date}
                        onChange={(e) => updateRow(row.rowId, { date: e.target.value })}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) => updateRow(row.rowId, { note: e.target.value })}
                        placeholder="Verwendungszweck"
                        className="sm:col-span-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                      <div className="relative">
                        <input
                          type="number"
                          step="0.01"
                          value={row.amount}
                          onChange={(e) =>
                            updateRow(row.rowId, {
                              amount: parseFloat(e.target.value) || 0,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                          {formatCurrency(row.amount)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <select
                        value={row.childSelection}
                        onChange={(e) =>
                          updateRow(row.rowId, { childSelection: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium"
                      >
                        {childrenList.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                        {childrenList.length >= 2 && (
                          <option value="BOTH">Beide (50/50 Split)</option>
                        )}
                      </select>

                      <select
                        value={row.categoryId}
                        onChange={(e) =>
                          updateRow(row.rowId, { categoryId: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium"
                      >
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={row.source}
                        onChange={(e) =>
                          updateRow(row.rowId, {
                            source: e.target.value as TransactionSource,
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium"
                      >
                        {sourcesList.map((src) => (
                          <option key={src.key} value={src.key}>
                            {src.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={row.paymentMethod}
                        onChange={(e) =>
                          updateRow(row.rowId, { paymentMethod: e.target.value })
                        }
                        className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium"
                      >
                        <option value="">Zahlungsmittel (optional)</option>
                        {paymentMethodsList.map((pm) => (
                          <option key={pm.key} value={pm.key}>
                            {pm.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => updateRow(row.rowId, { isInKind: !row.isInKind })}
                        className={`px-3 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                          row.isInKind
                            ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        Sachwert
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRow(row.rowId, { isGift: !row.isGift })}
                        className={`px-3 py-1 rounded-xl text-xs font-semibold border transition-colors ${
                          row.isGift
                            ? 'border-pink-500 bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        Geschenk
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* Modal: Bestehende Buchungen löschen oder zusätzlich verbuchen */}
      {importModeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setImportModeModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] sm:pb-7"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Import-Modus wählen
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setImportModeModalOpen(false)}
                className="p-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
              Es sind bereits <strong>{transactions.length} Buchungen</strong> vorhanden. Sollen
              die <strong>{selectedCount}</strong> neuen Einträge zusätzlich verbucht oder alle
              bestehenden Buchungen vorher gelöscht werden?
            </p>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => executeBooking(false)}
                className="w-full py-3 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Zusätzlich verbuchen</span>
              </button>

              <button
                type="button"
                onClick={() => executeBooking(true)}
                className="w-full py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Vorher alle löschen & neu importieren</span>
              </button>

              <button
                type="button"
                onClick={() => setImportModeModalOpen(false)}
                className="w-full py-3 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm"
              >
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
