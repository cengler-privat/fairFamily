import { supabase } from './supabase';
import type {
  Category,
  Child,
  ReceiptAnalysisResult,
  StatementAnalysisResult,
} from '../types/database';

const AI_WORKER_URL = (import.meta.env.VITE_AI_WORKER_URL as string | undefined)?.replace(/\/$/, '') || '';

export const isAiWorkerConfigured = Boolean(AI_WORKER_URL);

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function inferContentType(file: File): string {
  if (file.type) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

export async function uploadReceiptFile(
  file: File,
  folder: 'receipts' | 'statements' = 'receipts'
): Promise<string> {
  const monthPrefix = new Date().toISOString().slice(0, 7);
  const path = `${folder}/${monthPrefix}/${Date.now()}_${sanitizeFilename(file.name)}`;
  const contentType = inferContentType(file);

  try {
    // Datei auf Mobilgeräten (iOS/Android) zuerst sauber als ArrayBuffer/Blob in den Speicher laden
    const buffer = await file.arrayBuffer();
    const blob = new Blob([buffer], { type: contentType });

    const { error } = await supabase.storage.from('receipts').upload(path, blob, {
      contentType,
      cacheControl: '3600',
      upsert: false,
    });

    if (error) {
      throw new Error(`Storage-Upload fehlgeschlagen: ${error.message}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      msg.startsWith('Storage-Upload')
        ? msg
        : `Storage-Upload Netzwerkfehler: ${msg}`
    );
  }

  return path;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'));
    reader.readAsDataURL(file);
  });
}

async function callAnalyzeWorker<T>(payload: Record<string, unknown>): Promise<T> {
  if (!AI_WORKER_URL) {
    throw new Error('VITE_AI_WORKER_URL ist nicht konfiguriert.');
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('Nicht angemeldet.');
  }

  let response: Response;
  try {
    response = await fetch(`${AI_WORKER_URL}/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(
      `KI-Worker (${AI_WORKER_URL}/analyze) nicht erreichbar: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(
      (errBody as { error?: string }).error ||
        `KI-Analyse fehlgeschlagen (HTTP ${response.status})`
    );
  }

  return (await response.json()) as T;
}

export async function analyzeReceipt(
  file: File,
  children: Child[],
  categories: Category[]
): Promise<ReceiptAnalysisResult> {
  const fileBase64 = await fileToBase64(file);
  const mimeType = file.type || 'image/jpeg';

  return callAnalyzeWorker<ReceiptAnalysisResult>({
    mode: 'receipt',
    fileBase64,
    mimeType,
    children: children.map((c) => ({ id: c.id, name: c.name })),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      bucket: c.bucket,
      unit_type: c.unit_type,
    })),
  });
}

export async function analyzeStatement(
  file: File,
  children: Child[],
  categories: Category[]
): Promise<StatementAnalysisResult> {
  const isCsv =
    file.type === 'text/csv' ||
    file.type === 'text/plain' ||
    file.name.toLowerCase().endsWith('.csv');

  const payload: Record<string, unknown> = {
    mode: 'statement',
    mimeType: isCsv ? 'text/csv' : file.type || 'application/pdf',
    children: children.map((c) => ({ id: c.id, name: c.name })),
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      bucket: c.bucket,
      unit_type: c.unit_type,
    })),
  };

  if (isCsv) {
    payload.textContent = await file.text();
  } else {
    payload.fileBase64 = await fileToBase64(file);
  }

  return callAnalyzeWorker<StatementAnalysisResult>(payload);
}

export async function deleteReceiptFiles(
  paths: Array<string | null | undefined>
): Promise<void> {
  const uniquePaths = Array.from(
    new Set(paths.filter((p): p is string => Boolean(p && p.trim())))
  );
  if (uniquePaths.length === 0) return;

  const { error } = await supabase.storage.from('receipts').remove(uniquePaths);
  if (error) {
    console.warn('Storage-Cleanup Warnung:', error.message);
  }
}
