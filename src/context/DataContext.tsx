import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { supabase } from '../lib/supabase';
import { executeDueRecurringRules } from '../lib/recurring';
import { useAuth } from './AuthContext';
import { ConfirmModal, type ConfirmOptions } from '../components/ConfirmModal';
import type {
  Category,
  Child,
  RecurringRule,
  Transaction,
} from '../types/database';

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'info' | 'error';
}

interface DataContextValue {
  childrenList: Child[];
  categories: Category[];
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  loading: boolean;
  refreshData: () => Promise<void>;
  toasts: ToastMessage[];
  showToast: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: number) => void;
  confirmAction: (options: ConfirmOptions) => Promise<boolean>;
}

const DataContext = createContext<DataContextValue | undefined>(undefined);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [childrenList, setChildrenList] = useState<Child[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const recurringCheckedRef = useRef(false);
  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const confirmAction = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const handleConfirmClose = useCallback(
    (result: boolean) => {
      if (confirmState) {
        confirmState.resolve(result);
        setConfirmState(null);
      }
    },
    [confirmState]
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (text: string, type: ToastMessage['type'] = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev, { id, text, type }]);
      setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast]
  );

  const refreshData = useCallback(async () => {
    if (!user) {
      setChildrenList([]);
      setCategories([]);
      setTransactions([]);
      setRecurringRules([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [childrenRes, categoriesRes, txRes, rulesRes] = await Promise.all([
        supabase.from('children').select('*').order('created_at', { ascending: true }),
        supabase.from('categories').select('*').order('name', { ascending: true }),
        supabase
          .from('transactions')
          .select('*')
          .order('date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase.from('recurring_rules').select('*').order('day_of_month', { ascending: true }),
      ]);

      if (childrenRes.data) setChildrenList(childrenRes.data as Child[]);
      if (categoriesRes.data) {
        setCategories(
          (categoriesRes.data as Category[]).map((c) => ({
            ...c,
            unit_rate: Number(c.unit_rate),
            default_amount: c.default_amount !== null ? Number(c.default_amount) : null,
          }))
        );
      }
      if (txRes.data) {
        setTransactions(
          (txRes.data as Transaction[]).map((t) => ({
            ...t,
            quantity: Number(t.quantity),
            unit_price: Number(t.unit_price),
            total_amount: Number(t.total_amount),
          }))
        );
      }
      if (rulesRes.data) {
        setRecurringRules(
          (rulesRes.data as RecurringRule[]).map((r) => ({
            ...r,
            amount: Number(r.amount),
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      recurringCheckedRef.current = false;
      refreshData();
      return;
    }

    const init = async () => {
      if (!recurringCheckedRef.current) {
        recurringCheckedRef.current = true;
        const executed = await executeDueRecurringRules();
        if (executed.length > 0) {
          showToast(
            `${executed.length} Dauerauftrag${executed.length > 1 ? 'e' : ''} für diesen Monat automatisch verbucht: ${executed.join(', ')}`,
            'success'
          );
        }
      }
      await refreshData();
    };

    init();
  }, [user, refreshData, showToast]);

  return (
    <DataContext.Provider
      value={{
        childrenList,
        categories,
        transactions,
        recurringRules,
        loading,
        refreshData,
        toasts,
        showToast,
        dismissToast,
        confirmAction,
      }}
    >
      {children}
      <ConfirmModal
        open={Boolean(confirmState)}
        title={confirmState?.options.title ?? ''}
        message={confirmState?.options.message ?? ''}
        confirmLabel={confirmState?.options.confirmLabel}
        cancelLabel={confirmState?.options.cancelLabel}
        variant={confirmState?.options.variant}
        onConfirm={() => handleConfirmClose(true)}
        onCancel={() => handleConfirmClose(false)}
      />
    </DataContext.Provider>
  );
}

export function useData() {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
}
