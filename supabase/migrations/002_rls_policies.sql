-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 002: Role Helper Functions & Row Level Security (RLS) Policies
-- ==============================================================================

-- Helper: Check if the current authenticated user is an active Admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'admin'
      AND ur.is_active = TRUE
      AND p.is_active = TRUE
  );
$$;

-- Helper: Check if the current authenticated user is an active Shopkeeper
CREATE OR REPLACE FUNCTION public.is_shopkeeper()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND ur.role = 'shopkeeper'
      AND ur.is_active = TRUE
      AND p.is_active = TRUE
  );
$$;

-- Helper: Any active staff member (admin or shopkeeper)
CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin() OR public.is_shopkeeper();
$$;

-- Enable RLS on ALL tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.godowns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doc_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- profiles
-- ------------------------------------------------------------------------------
CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "profiles_self_read" ON public.profiles
  FOR SELECT USING (id = auth.uid());

-- ------------------------------------------------------------------------------
-- user_roles
-- ------------------------------------------------------------------------------
CREATE POLICY "user_roles_admin_all" ON public.user_roles
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "user_roles_self_read" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid());

-- ------------------------------------------------------------------------------
-- godowns
-- ------------------------------------------------------------------------------
CREATE POLICY "godowns_admin_all" ON public.godowns
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "godowns_staff_read" ON public.godowns
  FOR SELECT USING (public.is_staff() AND is_active = TRUE);

-- ------------------------------------------------------------------------------
-- schools
-- ------------------------------------------------------------------------------
CREATE POLICY "schools_admin_all" ON public.schools
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "schools_shopkeeper_read_active" ON public.schools
  FOR SELECT USING (public.is_shopkeeper() AND is_active = TRUE);

-- ------------------------------------------------------------------------------
-- seasons & categories
-- ------------------------------------------------------------------------------
CREATE POLICY "seasons_admin_all" ON public.seasons
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "seasons_staff_read_active" ON public.seasons
  FOR SELECT USING (public.is_staff() AND is_active = TRUE);

CREATE POLICY "categories_admin_all" ON public.categories
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "categories_staff_read_active" ON public.categories
  FOR SELECT USING (public.is_staff() AND is_active = TRUE);

-- ------------------------------------------------------------------------------
-- products & product_variants (Admin full; Shopkeeper read via views/API without cost_price)
-- ------------------------------------------------------------------------------
CREATE POLICY "products_admin_all" ON public.products
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "products_staff_read_active" ON public.products
  FOR SELECT USING (public.is_shopkeeper() AND is_active = TRUE);

CREATE POLICY "product_variants_admin_all" ON public.product_variants
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "product_variants_staff_read_active" ON public.product_variants
  FOR SELECT USING (public.is_shopkeeper() AND is_active = TRUE);

-- ------------------------------------------------------------------------------
-- school_products & school_product_variants
-- ------------------------------------------------------------------------------
CREATE POLICY "school_products_admin_all" ON public.school_products
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "school_products_staff_read_active" ON public.school_products
  FOR SELECT USING (public.is_shopkeeper() AND is_active = TRUE);

CREATE POLICY "spv_admin_all" ON public.school_product_variants
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "spv_staff_read_active" ON public.school_product_variants
  FOR SELECT USING (public.is_shopkeeper() AND is_active = TRUE);

-- ------------------------------------------------------------------------------
-- suppliers (Admin ONLY)
-- ------------------------------------------------------------------------------
CREATE POLICY "suppliers_admin_all" ON public.suppliers
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- stock (NO direct client writes allowed; ALL writes happen via SECURITY DEFINER RPCs)
-- ------------------------------------------------------------------------------
CREATE POLICY "stock_staff_read" ON public.stock
  FOR SELECT USING (public.is_staff());

-- ------------------------------------------------------------------------------
-- stock_movements (Admin read-only; written only via RPCs)
-- ------------------------------------------------------------------------------
CREATE POLICY "stock_movements_admin_read" ON public.stock_movements
  FOR SELECT USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- sales & sale_items (Read only via RLS; mutations happen through atomic RPCs)
-- ------------------------------------------------------------------------------
CREATE POLICY "sales_admin_read" ON public.sales
  FOR SELECT USING (public.is_admin());

CREATE POLICY "sales_shopkeeper_read_own" ON public.sales
  FOR SELECT USING (public.is_shopkeeper() AND shopkeeper_id = auth.uid());

CREATE POLICY "sale_items_admin_read" ON public.sale_items
  FOR SELECT USING (public.is_admin());

CREATE POLICY "sale_items_shopkeeper_read_own" ON public.sale_items
  FOR SELECT USING (
    public.is_shopkeeper() AND EXISTS (
      SELECT 1 FROM public.sales s WHERE s.id = sale_items.sale_id AND s.shopkeeper_id = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- payments
-- ------------------------------------------------------------------------------
CREATE POLICY "payments_admin_read" ON public.payments
  FOR SELECT USING (public.is_admin());

CREATE POLICY "payments_shopkeeper_read_own" ON public.payments
  FOR SELECT USING (
    public.is_shopkeeper() AND EXISTS (
      SELECT 1 FROM public.sales s WHERE s.id = payments.sale_id AND s.shopkeeper_id = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- invoices
-- ------------------------------------------------------------------------------
CREATE POLICY "invoices_admin_read" ON public.invoices
  FOR SELECT USING (public.is_admin());

CREATE POLICY "invoices_shopkeeper_read_own" ON public.invoices
  FOR SELECT USING (
    public.is_shopkeeper() AND EXISTS (
      SELECT 1 FROM public.sales s WHERE s.id = invoices.sale_id AND s.shopkeeper_id = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- returns & return_items
-- ------------------------------------------------------------------------------
CREATE POLICY "returns_admin_read" ON public.returns
  FOR SELECT USING (public.is_admin());

CREATE POLICY "returns_shopkeeper_read_own" ON public.returns
  FOR SELECT USING (
    public.is_shopkeeper() AND (
      requested_by = auth.uid() OR EXISTS (
        SELECT 1 FROM public.sales s WHERE s.id = returns.sale_id AND s.shopkeeper_id = auth.uid()
      )
    )
  );

CREATE POLICY "return_items_admin_read" ON public.return_items
  FOR SELECT USING (public.is_admin());

CREATE POLICY "return_items_shopkeeper_read_own" ON public.return_items
  FOR SELECT USING (
    public.is_shopkeeper() AND EXISTS (
      SELECT 1 FROM public.returns r WHERE r.id = return_items.return_id AND r.requested_by = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- business_settings (Admin full; Shopkeeper reads non-sensitive public payment info via API)
-- ------------------------------------------------------------------------------
CREATE POLICY "business_settings_admin_all" ON public.business_settings
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "business_settings_staff_read" ON public.business_settings
  FOR SELECT USING (public.is_staff());

-- ------------------------------------------------------------------------------
-- doc_sequences (No direct client access; RPC only)
-- ------------------------------------------------------------------------------
-- (RLS enabled with no policies = denied to clients, allowed for SECURITY DEFINER)

-- ------------------------------------------------------------------------------
-- audit_logs (Admin read-only; NO edits or deletes allowed by anyone!)
-- ------------------------------------------------------------------------------
CREATE POLICY "audit_logs_admin_read" ON public.audit_logs
  FOR SELECT USING (public.is_admin());
