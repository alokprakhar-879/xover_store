-- ==============================================================================
-- XOVER UNIFORM STORE — Default Initial Configuration Seed
-- Run this once after migrations 001, 002, and 003.
-- Does NOT insert fake sales, hardcoded product prices, or fake UPI IDs.
-- ==============================================================================

-- 1. Central Godown (default)
INSERT INTO public.godowns (name, code, address, is_default, is_active)
VALUES ('XOVER Central Godown', 'CENTRAL-01', 'Configure address in Business Settings', TRUE, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 2. Default Business Settings singleton (Admin configures UPI ID, address, GSTIN)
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

-- 3. Six Default Uniform Seasons (Admin can rename, edit, add, or deactivate)
INSERT INTO public.seasons (name, code, description, sort_order, is_active) VALUES
  ('Summer Uniform', 'SUMMER', 'Half sleeve shirts, T-shirts, shorts, trousers, skirts, pinafores, summer socks, ties, belts', 1, TRUE),
  ('Winter Uniform', 'WINTER', 'Full sleeve shirts, winter trousers, sweaters, cardigans, blazers, jackets, woollen caps', 2, TRUE),
  ('Monsoon / Rainy Season', 'MONSOON', 'Raincoats, rain jackets, waterproof uniform accessories, rainy season trackwear', 3, TRUE),
  ('Sports / Physical Training (PT)', 'SPORTS', 'Sports T-shirts, jerseys, shorts, track pants, track suits, sports socks', 4, TRUE),
  ('House-wise Uniform', 'HOUSE', 'Red, Blue, Green, Yellow house T-shirts, track pants, badges (customizable per school)', 5, TRUE),
  ('Special / Ceremonial Uniform', 'SPECIAL', 'Blazers, special shirts/trousers, event T-shirts, Scout/Guide, annual function, sash, badges', 6, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 4. Default Uniform Categories (Admin can add custom categories)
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
