import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { useData } from '../context/DataContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useData();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : Info;

        const colorClasses =
          toast.type === 'success'
            ? 'bg-emerald-600 text-white'
            : toast.type === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-slate-800 dark:bg-slate-700 text-white';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-2xl shadow-lg ${colorClasses} animate-in fade-in slide-in-from-top-2 duration-200`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <p className="text-sm font-medium flex-1">{toast.text}</p>
            <button
              onClick={() => dismissToast(toast.id)}
              className="p-0.5 rounded-lg hover:bg-white/20 transition-colors"
              aria-label="Schließen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
