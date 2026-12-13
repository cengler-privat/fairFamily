import { useEffect, useState } from 'react';
import { X, Loader2, ExternalLink, FileText } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface ReceiptPreviewModalProps {
  path: string | null;
  onClose: () => void;
}

export function ReceiptPreviewModal({ path, onClose }: ReceiptPreviewModalProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!path) {
      setSignedUrl(null);
      return;
    }

    let cancelled = false;
    const loadUrl = async () => {
      setLoading(true);
      setError(null);
      const { data, error: err } = await supabase.storage
        .from('receipts')
        .createSignedUrl(path, 300);

      if (cancelled) return;
      if (err || !data?.signedUrl) {
        setError(err?.message || 'Beleg konnte nicht geladen werden.');
      } else {
        setSignedUrl(data.signedUrl);
      }
      setLoading(false);
    };

    loadUrl();
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (!path) return null;

  const isPdf = path.toLowerCase().endsWith('.pdf');
  const isCsv = path.toLowerCase().endsWith('.csv');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="font-bold text-slate-900 dark:text-white truncate pr-4">
            Beleg-Vorschau
          </h3>
          <div className="flex items-center gap-2">
            {signedUrl && (
              <a
                href={signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Öffnen</span>
              </a>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Schließen"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 flex items-center justify-center min-h-[300px] max-h-[75vh] overflow-auto bg-slate-50 dark:bg-slate-950">
          {loading && (
            <div className="flex flex-col items-center gap-2 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <span className="text-sm">Lade Beleg...</span>
            </div>
          )}

          {error && <p className="text-sm text-rose-500">{error}</p>}

          {!loading && !error && signedUrl && (
            <>
              {isPdf ? (
                <iframe
                  src={signedUrl}
                  title="PDF Beleg"
                  className="w-full h-[65vh] rounded-xl border border-slate-200 dark:border-slate-800"
                />
              ) : isCsv ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <FileText className="w-12 h-12 text-blue-600" />
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    CSV-Kontoauszug gespeichert.
                  </p>
                  <a
                    href={signedUrl}
                    download
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold"
                  >
                    CSV herunterladen
                  </a>
                </div>
              ) : (
                <img
                  src={signedUrl}
                  alt="Beleg"
                  className="max-w-full max-h-[68vh] rounded-xl object-contain shadow-sm"
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
