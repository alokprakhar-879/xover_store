-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 007: Complete Realtime Publication Coverage
-- Ensures EVERY operational table pushes instant live updates to all connected
-- Admin & Shopkeeper dashboards (zero manual refresh needed).
-- Safe & idempotent: ignores tables already published.
-- ==============================================================================

DO $$
DECLARE
  v_table TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY[
      'schools',
      'seasons',
      'categories',
      'products',
      'product_variants',
      'school_products',
      'school_product_variants',
      'stock',
      'stock_movements',
      'sales',
      'payments',
      'invoices',
      'returns',
      'return_items',
      'business_settings',
      'profiles',
      'audit_logs'
    ] LOOP
      BEGIN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      EXCEPTION
        WHEN duplicate_object THEN NULL;
        WHEN undefined_table THEN NULL;
      END;
    END LOOP;
  END IF;
END $$;
