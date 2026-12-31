-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 006: School-wise Product Assignment Status, Static/Dynamic QR Mode,
--                Merchant QR Upload & Realtime Publication Expansion
-- Safe & non-destructive: preserves ALL existing schools, products, stock & sales.
-- ==============================================================================

-- 1. Extend business_settings with qr_mode ('STATIC' | 'DYNAMIC')
ALTER TABLE public.business_settings
  ADD COLUMN IF NOT EXISTS qr_mode TEXT NOT NULL DEFAULT 'STATIC'
    CHECK (qr_mode IN ('STATIC', 'DYNAMIC'));

-- 2. Extend school_products with explicit configuration_status helper & updated_at
ALTER TABLE public.school_products
  ADD COLUMN IF NOT EXISTS configuration_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (configuration_status IN ('PENDING', 'CONFIGURED', 'INACTIVE'));

-- Mark already-configured school_products (that have >= 1 active variant with price > 0) as CONFIGURED
UPDATE public.school_products sp
SET configuration_status = CASE
  WHEN sp.is_active = FALSE THEN 'INACTIVE'
  WHEN EXISTS (
    SELECT 1 FROM public.school_product_variants v
    WHERE v.school_product_id = sp.id AND v.is_active = TRUE AND v.selling_price >= 0
  ) THEN 'CONFIGURED'
  ELSE 'PENDING'
END;

-- 3. Extend school_product_variants with numeric_size & size_type metadata
ALTER TABLE public.school_product_variants
  ADD COLUMN IF NOT EXISTS size_type TEXT NOT NULL DEFAULT 'NUMERIC'
    CHECK (size_type IN ('NUMERIC', 'ALPHA', 'FREE', 'CUSTOM')),
  ADD COLUMN IF NOT EXISTS numeric_size INTEGER;

UPDATE public.school_product_variants
SET
  size_type = CASE
    WHEN size_label ~ '^\d+$' THEN 'NUMERIC'
    WHEN UPPER(size_label) IN ('XS','S','M','L','XL','XXL','XXXL') THEN 'ALPHA'
    WHEN LOWER(size_label) LIKE '%free%' OR LOWER(size_label) LIKE '%one%' THEN 'FREE'
    ELSE 'CUSTOM'
  END,
  numeric_size = CASE WHEN size_label ~ '^\d+$' THEN size_label::INTEGER ELSE NULL END
WHERE numeric_size IS NULL;

-- 4. Add school_products & business_settings to Supabase Realtime publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.school_products;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.business_settings;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- 5. Create public Supabase Storage bucket for Merchant QR uploads (Admin writes via service_role)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'merchant-assets',
  'merchant-assets',
  TRUE,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- Allow anyone authenticated to read public merchant assets (no writes via client)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'merchant_assets_public_read'
  ) THEN
    CREATE POLICY "merchant_assets_public_read" ON storage.objects
      FOR SELECT USING (bucket_id = 'merchant-assets');
  END IF;
END $$;
