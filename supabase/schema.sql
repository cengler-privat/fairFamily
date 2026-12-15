-- ============================================================================
-- FairFamily - Supabase Schema, Storage & Row Level Security (RLS)
-- ============================================================================

-- 1. Tabelle: children
CREATE TABLE IF NOT EXISTS public.children (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  birth_date DATE,
  color_hex TEXT DEFAULT '#3B82F6',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Tabelle: buckets
CREATE TABLE IF NOT EXISTS public.buckets (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2a. Tabelle: categories
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL,
  bucket TEXT NOT NULL DEFAULT 'alltag',
  unit_type TEXT NOT NULL DEFAULT 'eur' CHECK (unit_type IN ('eur', 'km', 'days', 'fixed')),
  unit_rate NUMERIC(10,2) NOT NULL DEFAULT 1.00,
  default_amount NUMERIC(10,2)
);

ALTER TABLE public.categories DROP CONSTRAINT IF EXISTS categories_bucket_check;

-- 2b. Tabelle: sources (Geldquellen)
CREATE TABLE IF NOT EXISTS public.sources (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2c. Tabelle: payment_methods (Zahlungsmittel)
CREATE TABLE IF NOT EXISTS public.payment_methods (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'CreditCard',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 3. Tabelle: transactions
CREATE TABLE IF NOT EXISTS public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id),
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  source TEXT NOT NULL DEFAULT 'eltern',
  payment_method TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL,
  total_amount NUMERIC(10,2) GENERATED ALWAYS AS (quantity * unit_price) STORED,
  note TEXT,
  receipt_path TEXT,
  is_in_kind BOOLEAN NOT NULL DEFAULT false,
  is_gift BOOLEAN NOT NULL DEFAULT false,
  is_recurring_instance BOOLEAN DEFAULT false,
  ai_extracted BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_source_check;

-- Indizes für schnelle Dashboard- und Duplikat-Abfragen
CREATE INDEX IF NOT EXISTS idx_transactions_child_date ON public.transactions(child_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON public.transactions(date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_category ON public.transactions(category_id);

-- 4. Tabelle: recurring_rules
CREATE TABLE IF NOT EXISTS public.recurring_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id UUID REFERENCES public.children(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id),
  title TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  source TEXT NOT NULL DEFAULT 'eltern',
  payment_method TEXT,
  is_in_kind BOOLEAN NOT NULL DEFAULT false,
  is_gift BOOLEAN NOT NULL DEFAULT false,
  interval_months INT NOT NULL DEFAULT 1 CHECK (interval_months >= 1),
  start_month TEXT,
  day_of_month INT NOT NULL DEFAULT 1 CHECK (day_of_month BETWEEN 1 AND 28),
  active BOOLEAN DEFAULT true,
  last_executed_month TEXT
);

ALTER TABLE public.recurring_rules DROP CONSTRAINT IF EXISTS recurring_rules_source_check;

-- ============================================================================
-- Berechtigungen & Row Level Security (RLS) für alle Tabellen (nur authenticated)
-- ============================================================================
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.children,
  public.buckets,
  public.categories,
  public.sources,
  public.payment_methods,
  public.transactions,
  public.recurring_rules
TO authenticated;

ALTER TABLE public.children ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated full access on children" ON public.children;
CREATE POLICY "Authenticated full access on children"
  ON public.children
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access on buckets" ON public.buckets;
CREATE POLICY "Authenticated full access on buckets"
  ON public.buckets
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access on categories" ON public.categories;
CREATE POLICY "Authenticated full access on categories"
  ON public.categories
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access on sources" ON public.sources;
CREATE POLICY "Authenticated full access on sources"
  ON public.sources
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access on payment_methods" ON public.payment_methods;
CREATE POLICY "Authenticated full access on payment_methods"
  ON public.payment_methods
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access on transactions" ON public.transactions;
CREATE POLICY "Authenticated full access on transactions"
  ON public.transactions
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated full access on recurring_rules" ON public.recurring_rules;
CREATE POLICY "Authenticated full access on recurring_rules"
  ON public.recurring_rules
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- Storage Bucket: receipts (Privat, nur für authenticated Users)
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('receipts', 'receipts', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated read receipts" ON storage.objects;
CREATE POLICY "Authenticated read receipts"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'receipts');

DROP POLICY IF EXISTS "Authenticated upload receipts" ON storage.objects;
CREATE POLICY "Authenticated upload receipts"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'receipts');

DROP POLICY IF EXISTS "Authenticated update receipts" ON storage.objects;
CREATE POLICY "Authenticated update receipts"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'receipts')
  WITH CHECK (bucket_id = 'receipts');

DROP POLICY IF EXISTS "Authenticated delete receipts" ON storage.objects;
CREATE POLICY "Authenticated delete receipts"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'receipts');

-- ============================================================================
-- Seed: Standard-Buckets, Standard-Geldquellen & Standard-Kategorien
-- ============================================================================
INSERT INTO public.buckets (key, label)
VALUES
  ('alltag', 'Alltag & Laufendes'),
  ('meilenstein', 'Wohnen, Studium & Meilensteine'),
  ('urlaub', 'Urlaub'),
  ('vorsorge', 'Vorsorge & Sparen')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.sources (key, label)
VALUES
  ('eltern', 'Eltern'),
  ('oma_familie', 'Oma / Familie')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.payment_methods (key, label, icon)
VALUES
  ('dkb', 'DKB', 'Landmark'),
  ('revolut', 'Revolut', 'Smartphone'),
  ('paypal', 'PayPal', 'Wallet'),
  ('giro', 'Giro', 'Landmark'),
  ('amex', 'Amex', 'CreditCard'),
  ('easybank_visa', 'easyBank VISA', 'CreditCard'),
  ('lh_master', 'LH Master', 'Plane'),
  ('bar', 'Bar', 'Banknote'),
  ('kk', 'KK', 'CreditCard')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.categories (name, icon, bucket, unit_type, unit_rate, default_amount)
VALUES
  ('Taschengeld', 'Wallet', 'alltag', 'eur', 1.00, 50.00),
  ('Studium & Bildung', 'GraduationCap', 'meilenstein', 'eur', 1.00, NULL),
  ('Friseur & Pflege', 'Scissors', 'alltag', 'eur', 1.00, 30.00),
  ('Snacks & Essen', 'Utensils', 'alltag', 'eur', 1.00, NULL),
  ('Bahn & Mobilität', 'Train', 'alltag', 'eur', 1.00, NULL),
  ('Autonutzung km', 'Car', 'alltag', 'km', 0.25, 20.00),
  ('Autonutzung Tag', 'CalendarDays', 'alltag', 'days', 15.00, 1.00),
  ('Urlaub', 'Plane', 'urlaub', 'eur', 1.00, NULL),
  ('RV / LV / Sparplan', 'PiggyBank', 'vorsorge', 'eur', 1.00, NULL),
  ('Kleidung & Shopping', 'Shirt', 'alltag', 'eur', 1.00, NULL),
  ('Sport, Freizeit & Events', 'Dumbbell', 'alltag', 'eur', 1.00, NULL),
  ('ToDo', 'Tag', 'alltag', 'eur', 1.00, NULL)
ON CONFLICT (name) DO NOTHING;
