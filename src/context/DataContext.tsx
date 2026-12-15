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
import {
  DEFAULT_BUCKETS,
  BUCKET_LABELS,
  DEFAULT_SOURCES,
  SOURCE_LABELS,
  DEFAULT_PAYMENT_METHODS,
} from '../lib/icons';
import type {
  BucketItem,
  Category,
  Child,
  PaymentMethodItem,
  RecurringRule,
  SourceItem,
  Transaction,
} from '../types/database';

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'info' | 'error';
}

interface DataContextValue {
  childrenList: Child[];
  bucketsList: BucketItem[];
  getBucketLabel: (key: string) => string;
  categories: Category[];
  sourcesList: SourceItem[];
  getSourceLabel: (key: string) => string;
  paymentMethodsList: PaymentMethodItem[];
  getPaymentMethod: (key: string | null) => PaymentMethodItem | undefined;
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
  const [bucketsList, setBucketsList] = useState<BucketItem[]>(DEFAULT_BUCKETS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sourcesList, setSourcesList] = useState<SourceItem[]>(DEFAULT_SOURCES);
  const [paymentMethodsList, setPaymentMethodsList] = useState<PaymentMethodItem[]>(
    DEFAULT_PAYMENT_METHODS
  );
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
      const [childrenRes, bucketsRes, categoriesRes, sourcesRes, paymentMethodsRes, txRes, rulesRes] =
        await Promise.all([
          supabase.from('children').select('*').order('created_at', { ascending: true }),
          supabase.from('buckets').select('*').order('created_at', { ascending: true }),
          supabase.from('categories').select('*').order('name', { ascending: true }),
          supabase.from('sources').select('*').order('created_at', { ascending: true }),
          supabase.from('payment_methods').select('*').order('created_at', { ascending: true }),
          supabase
            .from('transactions')
            .select('*')
            .order('date', { ascending: false })
            .order('created_at', { ascending: false }),
          supabase.from('recurring_rules').select('*').order('day_of_month', { ascending: true }),
        ]);

      if (childrenRes.data) setChildrenList(childrenRes.data as Child[]);
      if (bucketsRes.data && bucketsRes.data.length > 0) {
        setBucketsList(bucketsRes.data as BucketItem[]);
      } else {
        setBucketsList(DEFAULT_BUCKETS);
      }
      if (sourcesRes.data && sourcesRes.data.length > 0) {
        setSourcesList(sourcesRes.data as SourceItem[]);
      } else {
        setSourcesList(DEFAULT_SOURCES);
      }
      if (paymentMethodsRes.data && paymentMethodsRes.data.length > 0) {
        setPaymentMethodsList(paymentMethodsRes.data as PaymentMethodItem[]);
      } else {
        setPaymentMethodsList(DEFAULT_PAYMENT_METHODS);
      }
      if (sourcesRes.data && sourcesRes.data.length > 0) {
        setSourcesList(sourcesRes.data as SourceItem[]);
      } else {
        setSourcesList(DEFAULT_SOURCES);
      }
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
            is_in_kind: Boolean(t.is_in_kind),
            is_gift: Boolean(t.is_gift),
          }))
        );
      }
      if (rulesRes.data) {
        setRecurringRules(
          (rulesRes.data as RecurringRule[]).map((r) => ({
            ...r,
            amount: Number(r.amount),
            interval_months: Number(r.interval_months) || 1,
            is_in_kind: Boolean(r.is_in_kind),
            is_gift: Boolean(r.is_gift),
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

  const getSourceLabel = useCallback(
    (key: string) => {
      const found = sourcesList.find((s) => s.key === key);
      return found?.label ?? SOURCE_LABELS[key] ?? key;
    },
    [sourcesList]
  );

  const getBucketLabel = useCallback(
    (key: string) => {
      const found = bucketsList.find((b) => b.key === key);
      return found?.label ?? BUCKET_LABELS[key] ?? key;
    },
    [bucketsList]
  );

  const getPaymentMethod = useCallback(
    (key: string | null) => {
      if (!key) return undefined;
      return (
        paymentMethodsList.find((pm) => pm.key === key) ??
        DEFAULT_PAYMENT_METHODS.find((pm) => pm.key === key)
      );
    },
    [paymentMethodsList]
  );

  return (
    <DataContext.Provider
      value={{
        childrenList,
        bucketsList,
        getBucketLabel,
        categories,
        sourcesList,
        getSourceLabel,
        paymentMethodsList,
        getPaymentMethod,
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
