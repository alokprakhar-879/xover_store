-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 001: Core Normalized PostgreSQL Schema
-- Currency: INR | Timezone: Asia/Kolkata | Multi-godown ready
-- ==============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ------------------------------------------------------------------------------
-- Enums
-- ------------------------------------------------------------------------------
CREATE TYPE public.app_role AS ENUM ('admin', 'shopkeeper');

CREATE TYPE public.payment_method AS ENUM ('CASH', 'UPI');

CREATE TYPE public.payment_status AS ENUM (
  'AWAITING_PAYMENT',
  'PENDING_VERIFICATION',
  'PARTIALLY_PAID',
  'PAID',
  'FAILED',
  'CANCELLED'
);

CREATE TYPE public.sale_status AS ENUM (
  'DRAFT',
  'PENDING_PAYMENT',
  'COMPLETED',
  'CANCELLED',
  'RETURNED',
  'PARTIALLY_RETURNED'
);

CREATE TYPE public.stock_movement_type AS ENUM (
  'OPENING_STOCK',
  'PURCHASE_ENTRY',
  'SALE_RESERVATION',
  'RESERVATION_RELEASE',
  'SALE',
  'RETURN_RESTOCK',
  'RETURN_DAMAGED',
  'EXCHANGE_IN',
  'EXCHANGE_OUT',
  'DAMAGE',
  'MANUAL_ADJUSTMENT',
  'CANCELLATION_REVERSAL'
);

CREATE TYPE public.return_type AS ENUM ('RETURN', 'EXCHANGE');

CREATE TYPE public.return_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED');

CREATE TYPE public.item_condition AS ENUM ('SELLABLE', 'DAMAGED');

CREATE TYPE public.verification_mode AS ENUM ('MANUAL', 'BANK_API');

-- ------------------------------------------------------------------------------
-- 1. profiles (mirrors auth.users)
-- ------------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE,
  email TEXT UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  can_apply_discount BOOLEAN NOT NULL DEFAULT FALSE,
  can_edit_price BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve_returns BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 2. user_roles (server-verified RBAC source of truth)
-- ------------------------------------------------------------------------------
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  granted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role)
);

-- ------------------------------------------------------------------------------
-- 3. godowns (central godown by default; ready for multiple godowns)
-- ------------------------------------------------------------------------------
CREATE TABLE public.godowns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  address TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 4. schools
-- ------------------------------------------------------------------------------
CREATE TABLE public.schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  address TEXT,
  contact_person TEXT,
  contact_number TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 5. seasons (Summer, Winter, Monsoon, Sports/PT, House, Special/Ceremonial)
-- ------------------------------------------------------------------------------
CREATE TABLE public.seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 6. categories (Shirt, Trouser, T-Shirt, etc.)
-- ------------------------------------------------------------------------------
CREATE TABLE public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 7. products (master uniform product definitions)
-- ------------------------------------------------------------------------------
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sku_prefix TEXT NOT NULL UNIQUE,
  season_id UUID REFERENCES public.seasons(id) ON DELETE SET NULL,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  description TEXT,
  image_url TEXT,
  default_color TEXT,
  size_format TEXT NOT NULL DEFAULT 'NUMERIC' CHECK (size_format IN ('NUMERIC', 'ALPHA', 'FREE', 'CUSTOM')),
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  min_stock_level INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_level >= 0),
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 8. product_variants (size & colour definitions for a master product)
-- ------------------------------------------------------------------------------
CREATE TABLE public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  size_label TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'Standard',
  sku TEXT NOT NULL UNIQUE,
  default_selling_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (default_selling_price >= 0),
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  min_stock_level INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_level >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, size_label, color)
);

-- ------------------------------------------------------------------------------
-- 9. school_products (school-specific uniform catalogue assignments)
-- ------------------------------------------------------------------------------
CREATE TABLE public.school_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  season_id UUID REFERENCES public.seasons(id) ON DELETE SET NULL,
  custom_name TEXT,
  custom_color TEXT,
  custom_description TEXT,
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, product_id)
);

-- ------------------------------------------------------------------------------
-- 10. school_product_variants (school + product + size + color = sellable SKU)
--     Every school has completely independent selling prices and stock!
-- ------------------------------------------------------------------------------
CREATE TABLE public.school_product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  school_product_id UUID NOT NULL REFERENCES public.school_products(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  product_variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  season_id UUID REFERENCES public.seasons(id) ON DELETE SET NULL,
  sku TEXT NOT NULL UNIQUE,
  size_label TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'Standard',
  selling_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  min_stock_level INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_level >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, product_id, size_label, color)
);

-- ------------------------------------------------------------------------------
-- 11. suppliers
-- ------------------------------------------------------------------------------
CREATE TABLE public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  gstin TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 12. stock (central godown stock per school_product_variant)
--     Never allow negative quantities or reserved > quantity.
-- ------------------------------------------------------------------------------
CREATE TABLE public.stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  godown_id UUID NOT NULL REFERENCES public.godowns(id) ON DELETE RESTRICT,
  school_product_variant_id UUID NOT NULL REFERENCES public.school_product_variants(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  damaged_quantity INTEGER NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (godown_id, school_product_variant_id),
  CHECK (reserved_quantity <= quantity)
);

-- ------------------------------------------------------------------------------
-- 13. stock_movements (immutable inventory ledger)
-- ------------------------------------------------------------------------------
CREATE TABLE public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  godown_id UUID NOT NULL REFERENCES public.godowns(id) ON DELETE RESTRICT,
  school_product_variant_id UUID NOT NULL REFERENCES public.school_product_variants(id) ON DELETE RESTRICT,
  movement_type public.stock_movement_type NOT NULL,
  quantity_change INTEGER NOT NULL,
  previous_stock INTEGER NOT NULL,
  new_stock INTEGER NOT NULL,
  purchase_cost NUMERIC(12,2),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  purchase_date DATE,
  reference_type TEXT,
  reference_id UUID,
  reason TEXT,
  notes TEXT,
  performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 14. sales
-- ------------------------------------------------------------------------------
CREATE TABLE public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT UNIQUE,
  sale_number TEXT NOT NULL UNIQUE,
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE RESTRICT,
  godown_id UUID NOT NULL REFERENCES public.godowns(id) ON DELETE RESTRICT,
  shopkeeper_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  customer_name TEXT,
  customer_mobile TEXT,
  student_name TEXT,
  student_class TEXT,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  discount_reason TEXT,
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  grand_total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (grand_total >= 0),
  amount_paid NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  balance_due NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (balance_due >= 0),
  change_returned NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (change_returned >= 0),
  payment_method public.payment_method NOT NULL,
  payment_status public.payment_status NOT NULL DEFAULT 'AWAITING_PAYMENT',
  sale_status public.sale_status NOT NULL DEFAULT 'PENDING_PAYMENT',
  reservation_expires_at TIMESTAMPTZ,
  notes TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 15. sale_items
-- ------------------------------------------------------------------------------
CREATE TABLE public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  school_product_variant_id UUID NOT NULL REFERENCES public.school_product_variants(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  sku TEXT NOT NULL,
  size_label TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'Standard',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 16. payments
-- ------------------------------------------------------------------------------
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_number TEXT NOT NULL UNIQUE,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  payment_method public.payment_method NOT NULL,
  amount_expected NUMERIC(12,2) NOT NULL CHECK (amount_expected >= 0),
  amount_received NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_received >= 0),
  change_returned NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (change_returned >= 0),
  balance_remaining NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (balance_remaining >= 0),
  status public.payment_status NOT NULL DEFAULT 'AWAITING_PAYMENT',
  upi_id_used TEXT,
  upi_reference_utr TEXT,
  verification_mode public.verification_mode NOT NULL DEFAULT 'MANUAL',
  bank_gateway_response JSONB,
  recorded_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  reconciled BOOLEAN NOT NULL DEFAULT FALSE,
  reconciled_at TIMESTAMPTZ,
  reconciled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 17. invoices (generated automatically with sequential unique numbers)
-- ------------------------------------------------------------------------------
CREATE TABLE public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  sale_id UUID NOT NULL UNIQUE REFERENCES public.sales(id) ON DELETE RESTRICT,
  invoice_type TEXT NOT NULL DEFAULT 'FINAL' CHECK (invoice_type IN ('PROVISIONAL', 'FINAL')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  business_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  customer_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  totals_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 18. returns (returns & exchanges)
-- ------------------------------------------------------------------------------
CREATE TABLE public.returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_number TEXT NOT NULL UNIQUE,
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  return_type public.return_type NOT NULL,
  status public.return_status NOT NULL DEFAULT 'PENDING',
  refund_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (refund_amount >= 0),
  extra_payable NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (extra_payable >= 0),
  settlement_method public.payment_method,
  settlement_reference TEXT,
  reason TEXT NOT NULL,
  notes TEXT,
  requested_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 19. return_items
-- ------------------------------------------------------------------------------
CREATE TABLE public.return_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id UUID NOT NULL REFERENCES public.returns(id) ON DELETE CASCADE,
  sale_item_id UUID REFERENCES public.sale_items(id) ON DELETE SET NULL,
  returned_variant_id UUID NOT NULL REFERENCES public.school_product_variants(id) ON DELETE RESTRICT,
  returned_quantity INTEGER NOT NULL CHECK (returned_quantity > 0),
  returned_unit_price NUMERIC(12,2) NOT NULL CHECK (returned_unit_price >= 0),
  condition public.item_condition NOT NULL DEFAULT 'SELLABLE',
  exchange_variant_id UUID REFERENCES public.school_product_variants(id) ON DELETE RESTRICT,
  exchange_quantity INTEGER NOT NULL DEFAULT 0 CHECK (exchange_quantity >= 0),
  exchange_unit_price NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (exchange_unit_price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 20. business_settings (singleton configuration row)
-- ------------------------------------------------------------------------------
CREATE TABLE public.business_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name TEXT NOT NULL DEFAULT 'XOVER UNIFORM STORE',
  business_address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  gstin TEXT,
  gst_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  default_tax_rate NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (default_tax_rate >= 0 AND default_tax_rate <= 100),
  invoice_prefix TEXT NOT NULL DEFAULT 'XOVER',
  invoice_footer_text TEXT NOT NULL DEFAULT 'Thank You for Shopping with XOVER Uniform Store.',
  merchant_upi_id TEXT NOT NULL DEFAULT '',
  upi_payee_name TEXT NOT NULL DEFAULT 'XOVER UNIFORM STORE',
  merchant_qr_image_url TEXT,
  bank_payment_info TEXT,
  payment_notes TEXT,
  verification_mode public.verification_mode NOT NULL DEFAULT 'MANUAL',
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  allow_partial_cash BOOLEAN NOT NULL DEFAULT TRUE,
  require_customer_info BOOLEAN NOT NULL DEFAULT FALSE,
  upi_reservation_minutes INTEGER NOT NULL DEFAULT 15 CHECK (upi_reservation_minutes >= 1 AND upi_reservation_minutes <= 1440),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 21. invoice_sequences (atomic gap-resistant yearly invoice counters)
-- ------------------------------------------------------------------------------
CREATE TABLE public.doc_sequences (
  prefix TEXT NOT NULL,
  year_num INTEGER NOT NULL,
  last_value INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, year_num)
);

-- ------------------------------------------------------------------------------
-- 22. audit_logs (append-only audit trail)
-- ------------------------------------------------------------------------------
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  action_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  previous_value JSONB,
  new_value JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- Indexes for performance
-- ------------------------------------------------------------------------------
CREATE INDEX idx_profiles_username ON public.profiles(username);
CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX idx_schools_active ON public.schools(is_active);
CREATE INDEX idx_products_season ON public.products(season_id);
CREATE INDEX idx_products_category ON public.products(category_id);
CREATE INDEX idx_spv_school ON public.school_product_variants(school_id);
CREATE INDEX idx_spv_product ON public.school_product_variants(product_id);
CREATE INDEX idx_spv_season ON public.school_product_variants(season_id);
CREATE INDEX idx_stock_variant ON public.stock(school_product_variant_id);
CREATE INDEX idx_stock_movements_variant ON public.stock_movements(school_product_variant_id, created_at DESC);
CREATE INDEX idx_stock_movements_type ON public.stock_movements(movement_type, created_at DESC);
CREATE INDEX idx_sales_school ON public.sales(school_id, created_at DESC);
CREATE INDEX idx_sales_shopkeeper ON public.sales(shopkeeper_id, created_at DESC);
CREATE INDEX idx_sales_status ON public.sales(sale_status, payment_status);
CREATE INDEX idx_sales_created_at ON public.sales(created_at DESC);
CREATE INDEX idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX idx_payments_sale ON public.payments(sale_id);
CREATE INDEX idx_payments_status ON public.payments(status, payment_method);
CREATE INDEX idx_payments_utr ON public.payments(upi_reference_utr) WHERE upi_reference_utr IS NOT NULL;
CREATE INDEX idx_returns_sale ON public.returns(sale_id);
CREATE INDEX idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ------------------------------------------------------------------------------
-- updated_at trigger helper
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_godowns_updated_at BEFORE UPDATE ON public.godowns FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_schools_updated_at BEFORE UPDATE ON public.schools FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_seasons_updated_at BEFORE UPDATE ON public.seasons FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON public.categories FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_product_variants_updated_at BEFORE UPDATE ON public.product_variants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_school_products_updated_at BEFORE UPDATE ON public.school_products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_spv_updated_at BEFORE UPDATE ON public.school_product_variants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_suppliers_updated_at BEFORE UPDATE ON public.suppliers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_stock_updated_at BEFORE UPDATE ON public.stock FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_sales_updated_at BEFORE UPDATE ON public.sales FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_returns_updated_at BEFORE UPDATE ON public.returns FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_business_settings_updated_at BEFORE UPDATE ON public.business_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- Enable Supabase Realtime on live inventory, sales, payments, and alerts
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.stock;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.sales;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.school_product_variants;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.schools;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
