-- ==============================================================================
-- XOVER UNIFORM STORE — ABC School Full Catalogue & Stock Seed
-- Safe to run multiple times (idempotent).
-- What it does:
--   1. Ensures Central Godown (CENTRAL-01), all 6 Seasons, & all 17 Categories exist
--   2. Creates "ABC School" (code: ABC) if not already present (reuses existing if found)
--   3. Ensures EVERY category has at least one Master Product in public.products
--   4. Assigns ALL active Master Products to ABC School (zero duplicate products)
--   5. Configures every size (20–44 numeric, XS–XXL alpha, Free Size) with prices
--   6. Sets opening stock to 10 pieces per variant (adds +10 if newly created,
--      or tops up to 10 if currently < 10) and logs stock_movements
-- ==============================================================================

-- 1. Ensure Central Godown exists
INSERT INTO public.godowns (name, code, address, is_default, is_active)
VALUES ('XOVER Central Godown', 'CENTRAL-01', 'Configure address in Business Settings', TRUE, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 2. Ensure 6 default Seasons exist
INSERT INTO public.seasons (name, code, description, sort_order, is_active) VALUES
  ('Summer Uniform', 'SUMMER', 'Half sleeve shirts, T-shirts, shorts, trousers, skirts, pinafores, summer socks, ties, belts', 1, TRUE),
  ('Winter Uniform', 'WINTER', 'Full sleeve shirts, winter trousers, sweaters, cardigans, blazers, jackets, woollen caps', 2, TRUE),
  ('Monsoon / Rainy Season', 'MONSOON', 'Raincoats, rain jackets, waterproof uniform accessories, rainy season trackwear', 3, TRUE),
  ('Sports / Physical Training (PT)', 'SPORTS', 'Sports T-shirts, jerseys, shorts, track pants, track suits, sports socks', 4, TRUE),
  ('House-wise Uniform', 'HOUSE', 'Red, Blue, Green, Yellow house T-shirts, track pants, badges', 5, TRUE),
  ('Special / Ceremonial Uniform', 'SPECIAL', 'Blazers, special shirts/trousers, Scout/Guide, annual function, sash, badges', 6, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 3. Ensure ALL 17 Categories exist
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

-- 4. Ensure EVERY category has a Master Product (covers Jacket, Track Suit, etc. too!)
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
  ('School Jacket', 'JACKET', 'WINTER', 'JACKET', 'Warm quilted winter uniform jacket', 'Navy Blue', 'ALPHA', 620),
  ('Track Suit', 'TRACKSUIT', 'SPORTS', 'TRACKSUIT', 'Complete jacket & pant PT track suit', 'Navy / Blue', 'ALPHA', 680),
  ('Woollen Cap', 'WOOL-CAP', 'WINTER', 'ACCESSORIES', 'Soft winter knit cap', 'Navy Blue', 'FREE', 80),
  ('Raincoat', 'RAINCOAT', 'MONSOON', 'RAINCOAT', 'Waterproof hooded school raincoat', 'Blue', 'ALPHA', 320),
  ('Sports T-Shirt', 'PT-TSHIRT', 'SPORTS', 'TSHIRT', 'Quick-dry PT house/sports T-shirt', 'White', 'ALPHA', 190),
  ('Track Pants', 'TRACKPANT', 'SPORTS', 'TRACKPANTS', 'Stretchable school PT track pant', 'Navy Blue', 'NUMERIC', 310),
  ('Scout / Guide Uniform', 'SCOUT-UNI', 'SPECIAL', 'SPORTS_UNIFORM', 'Ceremonial Scout/Guide uniform set', 'Steel Grey', 'NUMERIC', 420)
) AS v(name, sku_prefix, season_code, cat_code, description, default_color, size_format, cost_price)
JOIN public.seasons se ON se.code = v.season_code
JOIN public.categories ca ON ca.code = v.cat_code
ON CONFLICT (sku_prefix) DO NOTHING;

-- 5. Create or reuse ABC School, assign ALL active Master Products,
--    enable ALL sizes (20–44 / XS–XXL / Free Size), and ensure 10 pcs per size!
DO $$
DECLARE
  v_godown_id UUID;
  v_school_id UUID;
  v_school_code TEXT;
  v_prod RECORD;
  v_sp_id UUID;
  v_var_id UUID;
  v_sizes TEXT[];
  v_size TEXT;
  v_idx INTEGER;
  v_base_price NUMERIC(12,2);
  v_sell_price NUMERIC(12,2);
  v_sku TEXT;
  v_curr_qty INTEGER;
  v_has_config_col BOOLEAN;
  v_has_size_type_col BOOLEAN;
BEGIN
  SELECT id INTO v_godown_id FROM public.godowns WHERE is_default = TRUE AND is_active = TRUE LIMIT 1;
  IF v_godown_id IS NULL THEN
    RAISE EXCEPTION 'No active central godown found.';
  END IF;

  -- Check if migration 006 columns exist (works both before and after migration 006!)
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'school_products' AND column_name = 'configuration_status'
  ) INTO v_has_config_col;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'school_product_variants' AND column_name = 'size_type'
  ) INTO v_has_size_type_col;

  -- Reuse existing ABC School if found; otherwise create it
  SELECT id, code INTO v_school_id, v_school_code
  FROM public.schools
  WHERE UPPER(code) = 'ABC' OR name ILIKE 'ABC School%' OR name ILIKE 'ABC Public School%' OR name ILIKE 'ABC International%'
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_school_id IS NULL THEN
    INSERT INTO public.schools (name, code, address, contact_person, contact_number, notes, is_active)
    VALUES ('ABC School', 'ABC', 'Configure school address in Admin → Manage Schools', 'School Office', '', 'All uniform categories seeded with 10 pcs per size.', TRUE)
    RETURNING id, code INTO v_school_id, v_school_code;
  ELSE
    UPDATE public.schools SET is_active = TRUE WHERE id = v_school_id;
  END IF;

  -- Assign EVERY active product from the Master Catalogue to ABC School
  FOR v_prod IN
    SELECT id, sku_prefix, season_id, default_color, size_format, cost_price, min_stock_level
    FROM public.products
    WHERE is_active = TRUE
    ORDER BY name ASC
  LOOP
    INSERT INTO public.school_products (school_id, product_id, season_id, custom_color, is_active)
    VALUES (v_school_id, v_prod.id, v_prod.season_id, COALESCE(v_prod.default_color, 'Standard'), TRUE)
    ON CONFLICT (school_id, product_id) DO UPDATE SET is_active = TRUE
    RETURNING id INTO v_sp_id;

    IF v_has_config_col THEN
      UPDATE public.school_products SET configuration_status = 'CONFIGURED' WHERE id = v_sp_id;
    END IF;

    IF v_prod.size_format = 'NUMERIC' THEN
      v_sizes := ARRAY['20','22','24','26','28','30','32','34','36','38','40','42','44'];
    ELSIF v_prod.size_format = 'ALPHA' THEN
      v_sizes := ARRAY['XS','S','M','L','XL','XXL'];
    ELSE
      v_sizes := ARRAY['Free Size'];
    END IF;

    v_base_price := GREATEST(80, ROUND((COALESCE(v_prod.cost_price, 200) * 1.45) / 10) * 10);

    v_idx := 0;
    FOREACH v_size IN ARRAY v_sizes LOOP
      v_sell_price := v_base_price + (CASE WHEN v_prod.size_format = 'FREE' THEN 0 ELSE v_idx * 20 END);
      v_sku := v_school_code || '-' || v_prod.sku_prefix || '-' || UPPER(REPLACE(v_size, ' ', ''));

      INSERT INTO public.school_product_variants (
        school_id, school_product_id, product_id, season_id, sku,
        size_label, color, selling_price, cost_price, min_stock_level, sort_order, is_active
      )
      VALUES (
        v_school_id, v_sp_id, v_prod.id, v_prod.season_id, v_sku,
        v_size, COALESCE(v_prod.default_color, 'Standard'), v_sell_price,
        COALESCE(v_prod.cost_price, 0), COALESCE(v_prod.min_stock_level, 5), v_idx, TRUE
      )
      ON CONFLICT (school_id, product_id, size_label, color) DO UPDATE SET is_active = TRUE
      RETURNING id INTO v_var_id;

      IF v_has_size_type_col THEN
        UPDATE public.school_product_variants
        SET
          size_type = v_prod.size_format,
          numeric_size = CASE WHEN v_size ~ '^\d+$' THEN v_size::INTEGER ELSE NULL END
        WHERE id = v_var_id;
      END IF;

      -- Ensure stock row exists
      INSERT INTO public.stock (godown_id, school_product_variant_id, quantity, reserved_quantity, damaged_quantity)
      VALUES (v_godown_id, v_var_id, 0, 0, 0)
      ON CONFLICT (godown_id, school_product_variant_id) DO NOTHING;

      SELECT quantity INTO v_curr_qty
      FROM public.stock
      WHERE godown_id = v_godown_id AND school_product_variant_id = v_var_id;

      -- Ensure 10 pcs per size (top up if < 10 so running twice never inflates stock)
      IF v_curr_qty < 10 THEN
        UPDATE public.stock
        SET quantity = 10
        WHERE godown_id = v_godown_id AND school_product_variant_id = v_var_id;

        INSERT INTO public.stock_movements (
          godown_id, school_product_variant_id, movement_type, quantity_change,
          previous_stock, new_stock, purchase_cost, reason
        )
        VALUES (
          v_godown_id, v_var_id, 'OPENING_STOCK', 10 - v_curr_qty,
          v_curr_qty, 10, COALESCE(v_prod.cost_price, 0),
          'ABC School seed: 10 pcs per size across all categories'
        );
      END IF;

      v_idx := v_idx + 1;
    END LOOP;
  END LOOP;
END $$;
