-- ==============================================================================
-- XOVER UNIFORM STORE — Sample Schools & General Uniform Catalogue Seed
-- Safe to run multiple times (idempotent: ON CONFLICT DO NOTHING).
-- Adds:
--   - Central Godown (CENTRAL-01) & default Business Settings (if missing)
--   - All 6 default uniform seasons & 17 general categories
--   - 2 sample schools: St. Xavier's Public School (SXPS) & Delhi International School (DIS)
--   - General uniform products across Summer, Winter, Monsoon, Sports, House, Special
--   - Sizes 20–44 (numeric), XS–XXL (alpha), and Free Size with independent school prices
--   - Sample opening stock so POS billing can be tested immediately
--   - Does NOT create fake sales, fake payments, or fake UPI IDs
-- ==============================================================================

-- 1. Ensure Central Godown exists
INSERT INTO public.godowns (name, code, address, is_default, is_active)
VALUES ('XOVER Central Godown', 'CENTRAL-01', 'Configure address in Business Settings', TRUE, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 2. Ensure default Business Settings singleton exists
INSERT INTO public.business_settings (
  id, business_name, invoice_prefix, invoice_footer_text,
  upi_payee_name, merchant_upi_id, verification_mode,
  low_stock_threshold, allow_partial_cash, require_customer_info, upi_reservation_minutes
)
VALUES (
  1, 'XOVER UNIFORM STORE', 'XOVER',
  'Thank You for Shopping with XOVER Uniform Store.',
  'XOVER UNIFORM STORE', '', 'MANUAL',
  5, TRUE, FALSE, 15
)
ON CONFLICT (id) DO NOTHING;

-- 3. Ensure 6 Default Uniform Seasons exist
INSERT INTO public.seasons (name, code, description, sort_order, is_active) VALUES
  ('Summer Uniform', 'SUMMER', 'Half sleeve shirts, T-shirts, shorts, trousers, skirts, pinafores, summer socks, ties, belts', 1, TRUE),
  ('Winter Uniform', 'WINTER', 'Full sleeve shirts, winter trousers, sweaters, cardigans, blazers, jackets, woollen caps', 2, TRUE),
  ('Monsoon / Rainy Season', 'MONSOON', 'Raincoats, rain jackets, waterproof uniform accessories, rainy season trackwear', 3, TRUE),
  ('Sports / Physical Training (PT)', 'SPORTS', 'Sports T-shirts, jerseys, shorts, track pants, track suits, sports socks', 4, TRUE),
  ('House-wise Uniform', 'HOUSE', 'Red, Blue, Green, Yellow house T-shirts, track pants, badges', 5, TRUE),
  ('Special / Ceremonial Uniform', 'SPECIAL', 'Blazers, special shirts/trousers, Scout/Guide, annual function, sash, badges', 6, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 4. Ensure 17 General Uniform Categories exist
INSERT INTO public.categories (name, code, sort_order, is_active) VALUES
  ('Shirt', 'SHIRT', 1, TRUE),
  ('Trouser', 'TROUSER', 2, TRUE),
  ('T-Shirt', 'TSHIRT', 3, TRUE),
  ('Shorts', 'SHORTS', 4, TRUE),
  ('Skirt', 'SKIRT', 5, TRUE),
  ('Pinafore', 'PINAFORE', 6, TRUE),
  ('Sweater', 'SWEATER', 7, TRUE),
  ('Blazer', 'BLAZER', 8, TRUE),
  ('Jacket', 'JACKET', 9, TRUE),
  ('Track Suit', 'TRACKSUIT', 10, TRUE),
  ('Track Pants', 'TRACKPANTS', 11, TRUE),
  ('Socks', 'SOCKS', 12, TRUE),
  ('Tie', 'TIE', 13, TRUE),
  ('Belt', 'BELT', 14, TRUE),
  ('Raincoat', 'RAINCOAT', 15, TRUE),
  ('Sports Uniform', 'SPORTS_UNIFORM', 16, TRUE),
  ('Other Accessories', 'ACCESSORIES', 17, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 5. Add 2 Sample Schools
INSERT INTO public.schools (name, code, address, contact_person, contact_number, notes, is_active) VALUES
  ('St. Xavier''s Public School', 'SXPS', 'Civil Lines, Main Road', 'Principal Office', '9800000001', 'Sample school — edit or replace anytime from Admin → Manage Schools.', TRUE),
  ('Delhi International School', 'DIS', 'Station Road, Sector 4', 'Admin Desk', '9800000002', 'Sample school — edit or replace anytime from Admin → Manage Schools.', TRUE)
ON CONFLICT (code) DO NOTHING;

-- 6. Add General School Uniform Products across all 6 Seasons
INSERT INTO public.products (name, sku_prefix, season_id, category_id, description, default_color, size_format, cost_price, min_stock_level, tax_rate, is_active)
SELECT v.name, v.sku_prefix, se.id, ca.id, v.description, v.default_color, v.size_format, v.cost_price, 5, 0, TRUE
FROM (VALUES
  ('Half Sleeve Shirt', 'HS-SHIRT', 'SUMMER', 'SHIRT', 'Breathable cotton-blend summer school shirt', 'White', 'NUMERIC', 280),
  ('School Trouser', 'TROUSER', 'SUMMER', 'TROUSER', 'Durable poly-cotton school trouser', 'Navy Blue', 'NUMERIC', 360),
  ('School Shorts', 'SHORTS', 'SUMMER', 'SHORTS', 'Junior classes summer uniform shorts', 'Navy Blue', 'NUMERIC', 240),
  ('School Skirt', 'SKIRT', 'SUMMER', 'SKIRT', 'Pleated school skirt', 'Grey', 'NUMERIC', 310),
  ('Pinafore', 'PINAFORE', 'SUMMER', 'PINAFORE', 'Classic tunic pinafore for girls', 'Navy Blue', 'NUMERIC', 350),
  ('Summer Socks', 'SUM-SOCKS', 'SUMMER', 'SOCKS', 'Breathable ribbed cotton socks (pair)', 'White', 'FREE', 45),
  ('School Tie', 'TIE', 'SUMMER', 'TIE', 'Standard striped school tie', 'Navy Stripe', 'FREE', 60),
  ('School Belt', 'BELT', 'SUMMER', 'BELT', 'Elastic woven belt with metal buckle', 'Navy', 'FREE', 70),
  ('Full Sleeve Shirt', 'FS-SHIRT', 'WINTER', 'SHIRT', 'Warm full-sleeve winter shirt', 'White', 'NUMERIC', 320),
  ('School Sweater', 'SWEATER', 'WINTER', 'SWEATER', 'Knitted V-neck acrylic wool sweater', 'Navy Blue', 'NUMERIC', 460),
  ('School Blazer', 'BLAZER', 'WINTER', 'BLAZER', 'Tailored woollen uniform blazer', 'Navy Blue', 'NUMERIC', 950),
  ('Woollen Cap', 'WOOL-CAP', 'WINTER', 'ACCESSORIES', 'Soft winter knit cap', 'Navy Blue', 'FREE', 80),
  ('Raincoat', 'RAINCOAT', 'MONSOON', 'RAINCOAT', 'Waterproof hooded school raincoat', 'Blue', 'ALPHA', 320),
  ('Sports T-Shirt', 'PT-TSHIRT', 'SPORTS', 'TSHIRT', 'Quick-dry PT house/sports T-shirt', 'White', 'ALPHA', 190),
  ('Track Pants', 'TRACKPANT', 'SPORTS', 'TRACKPANTS', 'Stretchable school PT track pant', 'Navy Blue', 'NUMERIC', 310),
  ('Red House T-Shirt', 'RH-TSHIRT', 'HOUSE', 'TSHIRT', 'House uniform polo T-shirt (Red House)', 'Red', 'ALPHA', 200),
  ('Blue House T-Shirt', 'BH-TSHIRT', 'HOUSE', 'TSHIRT', 'House uniform polo T-shirt (Blue House)', 'Blue', 'ALPHA', 200),
  ('Scout / Guide Uniform', 'SCOUT-UNI', 'SPECIAL', 'SPORTS_UNIFORM', 'Ceremonial Scout/Guide shirt & bottom set', 'Steel Grey', 'NUMERIC', 420)
) AS v(name, sku_prefix, season_code, cat_code, description, default_color, size_format, cost_price)
JOIN public.seasons se ON se.code = v.season_code
JOIN public.categories ca ON ca.code = v.cat_code
ON CONFLICT (sku_prefix) DO NOTHING;

-- 7. Assign General Uniforms to BOTH Schools with Sizes 20–44 / XS–XXL / Free Size
--    and Independent School-Specific Prices + Sample Opening Stock (15 pcs each)
DO $$
DECLARE
  v_godown_id UUID;
  v_school RECORD;
  v_prod RECORD;
  v_sp_id UUID;
  v_var_id UUID;
  v_sizes TEXT[];
  v_size TEXT;
  v_idx INTEGER;
  v_base_price NUMERIC(12,2);
  v_school_markup NUMERIC(12,2);
  v_sell_price NUMERIC(12,2);
  v_sku TEXT;
BEGIN
  SELECT id INTO v_godown_id FROM public.godowns WHERE is_default = TRUE LIMIT 1;
  IF v_godown_id IS NULL THEN
    RAISE EXCEPTION 'Central Godown not found.';
  END IF;

  FOR v_school IN
    SELECT id, code, name FROM public.schools WHERE code IN ('SXPS', 'DIS')
  LOOP
    -- Independent pricing per school: DIS is ₹20 higher than SXPS to demonstrate school-wise pricing
    v_school_markup := CASE WHEN v_school.code = 'DIS' THEN 20 ELSE 0 END;

    FOR v_prod IN
      SELECT id, sku_prefix, season_id, default_color, size_format, cost_price, min_stock_level
      FROM public.products
      WHERE sku_prefix IN (
        'HS-SHIRT', 'TROUSER', 'SHORTS', 'SKIRT', 'PINAFORE', 'SUM-SOCKS', 'TIE', 'BELT',
        'FS-SHIRT', 'SWEATER', 'BLAZER', 'WOOL-CAP', 'RAINCOAT', 'PT-TSHIRT',
        'TRACKPANT', 'RH-TSHIRT', 'BH-TSHIRT', 'SCOUT-UNI'
      )
    LOOP
      INSERT INTO public.school_products (school_id, product_id, season_id, custom_color, is_active)
      VALUES (v_school.id, v_prod.id, v_prod.season_id, COALESCE(v_prod.default_color, 'Standard'), TRUE)
      ON CONFLICT (school_id, product_id) DO UPDATE SET is_active = TRUE
      RETURNING id INTO v_sp_id;

      IF v_prod.size_format = 'NUMERIC' THEN
        v_sizes := ARRAY['20','22','24','26','28','30','32','34','36','38','40','42','44'];
      ELSIF v_prod.size_format = 'ALPHA' THEN
        v_sizes := ARRAY['XS','S','M','L','XL','XXL'];
      ELSE
        v_sizes := ARRAY['Free Size'];
      END IF;

      v_base_price := GREATEST(80, ROUND((v_prod.cost_price * 1.45) / 10) * 10);

      v_idx := 0;
      FOREACH v_size IN ARRAY v_sizes LOOP
        -- Slight size-wise price step for larger sizes (demonstrates independent size-wise pricing)
        v_sell_price := v_base_price + v_school_markup + (CASE WHEN v_prod.size_format = 'FREE' THEN 0 ELSE v_idx * 20 END);
        v_sku := v_school.code || '-' || v_prod.sku_prefix || '-' || UPPER(REPLACE(v_size, ' ', ''));

        INSERT INTO public.school_product_variants (
          school_id, school_product_id, product_id, season_id, sku,
          size_label, color, selling_price, cost_price, min_stock_level, sort_order, is_active
        )
        VALUES (
          v_school.id, v_sp_id, v_prod.id, v_prod.season_id, v_sku,
          v_size, COALESCE(v_prod.default_color, 'Standard'), v_sell_price,
          v_prod.cost_price, v_prod.min_stock_level, v_idx, TRUE
        )
        ON CONFLICT (school_id, product_id, size_label, color) DO NOTHING
        RETURNING id INTO v_var_id;

        IF v_var_id IS NOT NULL THEN
          INSERT INTO public.stock (godown_id, school_product_variant_id, quantity, reserved_quantity, damaged_quantity)
          VALUES (v_godown_id, v_var_id, 15, 0, 0)
          ON CONFLICT (godown_id, school_product_variant_id) DO NOTHING;

          INSERT INTO public.stock_movements (
            godown_id, school_product_variant_id, movement_type, quantity_change,
            previous_stock, new_stock, purchase_cost, reason
          )
          VALUES (
            v_godown_id, v_var_id, 'OPENING_STOCK', 15, 0, 15,
            v_prod.cost_price, 'Initial sample opening stock'
          );
        END IF;

        v_idx := v_idx + 1;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

-- 8. Ensure primary Admin email is in admin_allowlist (if migration 005 has been run)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'admin_allowlist') THEN
    INSERT INTO public.admin_allowlist (email, active, notes)
    VALUES ('prakharsitare0879@gmail.com', TRUE, 'Store Owner Admin')
    ON CONFLICT (email) DO UPDATE SET active = TRUE;
  END IF;
END $$;
