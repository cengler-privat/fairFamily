export type CategoryBucket = string;
export type UnitType = 'eur' | 'km' | 'days' | 'fixed';
export type TransactionSource = string;

export interface BucketItem {
  key: string;
  label: string;
  created_at?: string;
}

export interface SourceItem {
  key: string;
  label: string;
  created_at?: string;
}

export interface PaymentMethodItem {
  key: string;
  label: string;
  icon: string;
  created_at?: string;
}

export interface Child {
  id: string;
  name: string;
  birth_date: string | null;
  color_hex: string;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  bucket: CategoryBucket;
  unit_type: UnitType;
  unit_rate: number;
  default_amount: number | null;
}

export interface Transaction {
  id: string;
  child_id: string;
  category_id: string | null;
  date: string;
  source: TransactionSource;
  payment_method: string | null;
  quantity: number;
  unit_price: number;
  total_amount: number;
  note: string | null;
  receipt_path: string | null;
  is_in_kind: boolean;
  is_gift: boolean;
  is_recurring_instance: boolean;
  ai_extracted: boolean;
  created_at: string;
}

export interface RecurringRule {
  id: string;
  child_id: string;
  category_id: string | null;
  title: string;
  amount: number;
  source: TransactionSource;
  payment_method: string | null;
  is_in_kind: boolean;
  is_gift: boolean;
  interval_months: number;
  start_month: string | null;
  day_of_month: number;
  active: boolean;
  last_executed_month: string | null;
}

export interface ReceiptAnalysisResult {
  date: string;
  amount: number;
  note: string;
  suggested_child_id: string;
  suggested_category_id: string;
  confidence: number;
  _model?: string;
}

export interface StatementAnalysisItem {
  date: string;
  amount: number;
  note: string;
  suggested_child_id: string;
  suggested_category_id: string;
  split_both: boolean;
  source: TransactionSource;
  direction?: 'zahlung' | 'gutschrift';
}

export interface StatementAnalysisResult {
  items: StatementAnalysisItem[];
  _model?: string;
}
