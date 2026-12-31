-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 003: Atomic Server-Side RPC Functions
-- Guarantees zero negative stock, prevents overselling & duplicate deductions,
-- supports UPI reservations, manual verification, returns & full audit logging.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- Helper: Generate next sequential document number (e.g. XOVER-2026-0001)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.next_doc_number(p_prefix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year INTEGER := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Kolkata'))::INTEGER;
  v_next INTEGER;
BEGIN
  INSERT INTO public.doc_sequences (prefix, year_num, last_value)
  VALUES (UPPER(p_prefix), v_year, 1)
  ON CONFLICT (prefix, year_num)
  DO UPDATE SET last_value = doc_sequences.last_value + 1
  RETURNING last_value INTO v_next;

  RETURN UPPER(p_prefix) || '-' || v_year::TEXT || '-' || LPAD(v_next::TEXT, 4, '0');
END;
$$;

-- ------------------------------------------------------------------------------
-- Helper: Write immutable audit log
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.log_audit(
  p_actor_id UUID,
  p_action_type TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_previous_value JSONB DEFAULT NULL,
  p_new_value JSONB DEFAULT NULL,
  p_reason TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_role TEXT;
BEGIN
  SELECT full_name INTO v_name FROM public.profiles WHERE id = p_actor_id;
  SELECT role::TEXT INTO v_role FROM public.user_roles WHERE user_id = p_actor_id AND is_active = TRUE LIMIT 1;

  INSERT INTO public.audit_logs (
    actor_id, actor_name, actor_role, action_type, entity_type, entity_id, previous_value, new_value, reason
  )
  VALUES (
    p_actor_id, COALESCE(v_name, 'System'), COALESCE(v_role, 'system'),
    p_action_type, p_entity_type, p_entity_id, p_previous_value, p_new_value, p_reason
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 1. rpc_add_or_adjust_stock (Admin ONLY)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_add_or_adjust_stock(
  p_school_product_variant_id UUID,
  p_quantity_change INTEGER,
  p_movement_type public.stock_movement_type,
  p_purchase_cost NUMERIC DEFAULT NULL,
  p_supplier_id UUID DEFAULT NULL,
  p_purchase_date DATE DEFAULT NULL,
  p_reason TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_godown_id UUID DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := COALESCE(p_actor_id, auth.uid());
  v_godown_id UUID := p_godown_id;
  v_stock public.stock%ROWTYPE;
  v_prev INTEGER := 0;
  v_new INTEGER;
  v_movement_id UUID;
BEGIN
  -- Verify Admin permission strictly
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = v_actor AND ur.role = 'admin' AND ur.is_active = TRUE AND p.is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only active Admins can modify stock.';
  END IF;

  IF p_quantity_change = 0 THEN
    RAISE EXCEPTION 'Quantity change cannot be zero.';
  END IF;

  IF p_movement_type IN ('MANUAL_ADJUSTMENT', 'DAMAGE') AND COALESCE(TRIM(p_reason), '') = '' THEN
    RAISE EXCEPTION 'A reason is required for stock adjustments and damage entries.';
  END IF;

  IF v_godown_id IS NULL THEN
    SELECT id INTO v_godown_id FROM public.godowns WHERE is_default = TRUE AND is_active = TRUE LIMIT 1;
  END IF;
  IF v_godown_id IS NULL THEN
    RAISE EXCEPTION 'No active central godown found.';
  END IF;

  -- Ensure stock row exists & lock it FOR UPDATE
  INSERT INTO public.stock (godown_id, school_product_variant_id, quantity, reserved_quantity, damaged_quantity)
  VALUES (v_godown_id, p_school_product_variant_id, 0, 0, 0)
  ON CONFLICT (godown_id, school_product_variant_id) DO NOTHING;

  SELECT * INTO v_stock
  FROM public.stock
  WHERE godown_id = v_godown_id AND school_product_variant_id = p_school_product_variant_id
  FOR UPDATE;

  v_prev := v_stock.quantity;
  v_new := v_prev + p_quantity_change;

  IF v_new < 0 THEN
    RAISE EXCEPTION 'Stock cannot become negative. Current: %, Requested change: %', v_prev, p_quantity_change;
  END IF;

  IF v_new < v_stock.reserved_quantity THEN
    RAISE EXCEPTION 'Cannot reduce stock below currently reserved quantity (%).', v_stock.reserved_quantity;
  END IF;

  UPDATE public.stock
  SET
    quantity = v_new,
    damaged_quantity = CASE WHEN p_movement_type = 'DAMAGE' AND p_quantity_change < 0
                            THEN damaged_quantity + ABS(p_quantity_change)
                            ELSE damaged_quantity END
  WHERE id = v_stock.id;

  IF p_purchase_cost IS NOT NULL AND p_purchase_cost >= 0 THEN
    UPDATE public.school_product_variants
    SET cost_price = p_purchase_cost
    WHERE id = p_school_product_variant_id;
  END IF;

  INSERT INTO public.stock_movements (
    godown_id, school_product_variant_id, movement_type, quantity_change,
    previous_stock, new_stock, purchase_cost, supplier_id, purchase_date,
    reference_type, reason, notes, performed_by
  )
  VALUES (
    v_godown_id, p_school_product_variant_id, p_movement_type, p_quantity_change,
    v_prev, v_new, p_purchase_cost, p_supplier_id, COALESCE(p_purchase_date, CURRENT_DATE),
    'STOCK_ENTRY', p_reason, p_notes, v_actor
  )
  RETURNING id INTO v_movement_id;

  PERFORM public.log_audit(
    v_actor,
    CASE WHEN p_quantity_change > 0 THEN 'STOCK_ADDED' ELSE 'STOCK_ADJUSTED' END,
    'stock',
    p_school_product_variant_id::TEXT,
    jsonb_build_object('quantity', v_prev),
    jsonb_build_object('quantity', v_new, 'change', p_quantity_change, 'movement_type', p_movement_type),
    COALESCE(p_reason, p_notes)
  );

  RETURN jsonb_build_object(
    'movement_id', v_movement_id,
    'previous_stock', v_prev,
    'new_stock', v_new
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. rpc_release_expired_reservations (frees stock for expired pending UPI sales)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_release_expired_reservations()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale RECORD;
  v_item RECORD;
  v_count INTEGER := 0;
BEGIN
  FOR v_sale IN
    SELECT * FROM public.sales
    WHERE sale_status = 'PENDING_PAYMENT'
      AND payment_status IN ('AWAITING_PAYMENT', 'PENDING_VERIFICATION')
      AND reservation_expires_at IS NOT NULL
      AND reservation_expires_at < NOW()
    FOR UPDATE SKIP LOCKED
  LOOP
    FOR v_item IN SELECT * FROM public.sale_items WHERE sale_id = v_sale.id LOOP
      UPDATE public.stock
      SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity)
      WHERE godown_id = v_sale.godown_id
        AND school_product_variant_id = v_item.school_product_variant_id;

      INSERT INTO public.stock_movements (
        godown_id, school_product_variant_id, movement_type, quantity_change,
        previous_stock, new_stock, reference_type, reference_id, reason
      )
      SELECT s.godown_id, s.school_product_variant_id, 'RESERVATION_RELEASE', 0,
             s.quantity, s.quantity, 'SALE', v_sale.id, 'UPI reservation expired'
      FROM public.stock s
      WHERE s.godown_id = v_sale.godown_id
        AND s.school_product_variant_id = v_item.school_product_variant_id;
    END LOOP;

    UPDATE public.sales
    SET sale_status = 'CANCELLED',
        payment_status = 'CANCELLED',
        cancelled_at = NOW(),
        cancellation_reason = 'UPI payment reservation expired'
    WHERE id = v_sale.id;

    UPDATE public.payments
    SET status = 'CANCELLED',
        notes = COALESCE(notes || ' | ', '') || 'Reservation expired automatically'
    WHERE sale_id = v_sale.id AND status IN ('AWAITING_PAYMENT', 'PENDING_VERIFICATION');

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. rpc_create_sale (Atomic POS Checkout for both CASH and UPI)
--    - CASH: Validates amount, deducts stock immediately, creates PAID/PARTIALLY_PAID invoice.
--    - UPI: Reserves stock until payment is verified, creates AWAITING_PAYMENT record.
--    - Idempotent via p_idempotency_key.
--    - Prices ALWAYS sourced from database unless actor has can_edit_price permission.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_create_sale(
  p_idempotency_key TEXT,
  p_school_id UUID,
  p_items JSONB,
  p_payment_method public.payment_method,
  p_cash_received NUMERIC DEFAULT 0,
  p_discount_amount NUMERIC DEFAULT 0,
  p_discount_reason TEXT DEFAULT NULL,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_mobile TEXT DEFAULT NULL,
  p_student_name TEXT DEFAULT NULL,
  p_student_class TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := COALESCE(p_actor_id, auth.uid());
  v_profile public.profiles%ROWTYPE;
  v_is_admin BOOLEAN;
  v_settings public.business_settings%ROWTYPE;
  v_godown_id UUID;
  v_existing public.sales%ROWTYPE;
  v_school public.schools%ROWTYPE;
  v_item JSONB;
  v_variant RECORD;
  v_stock public.stock%ROWTYPE;
  v_qty INTEGER;
  v_unit_price NUMERIC(12,2);
  v_tax_rate NUMERIC(5,2);
  v_line_subtotal NUMERIC(12,2);
  v_line_tax NUMERIC(12,2);
  v_subtotal NUMERIC(12,2) := 0;
  v_tax_total NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := GREATEST(0, COALESCE(p_discount_amount, 0));
  v_grand_total NUMERIC(12,2) := 0;
  v_sale_id UUID;
  v_sale_number TEXT;
  v_payment_number TEXT;
  v_invoice_number TEXT := NULL;
  v_amount_paid NUMERIC(12,2) := 0;
  v_balance_due NUMERIC(12,2) := 0;
  v_change_returned NUMERIC(12,2) := 0;
  v_payment_status public.payment_status;
  v_sale_status public.sale_status;
  v_reservation_expires TIMESTAMPTZ := NULL;
  v_available INTEGER;
  v_prepared_items JSONB := '[]'::jsonb;
  v_prepared JSONB;
BEGIN
  -- 0. Cleanup any expired reservations before checking available stock
  PERFORM public.rpc_release_expired_reservations();

  -- 1. Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.sales WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      SELECT invoice_number INTO v_invoice_number FROM public.invoices WHERE sale_id = v_existing.id LIMIT 1;
      RETURN jsonb_build_object(
        'sale_id', v_existing.id,
        'sale_number', v_existing.sale_number,
        'invoice_number', v_invoice_number,
        'payment_status', v_existing.payment_status,
        'sale_status', v_existing.sale_status,
        'grand_total', v_existing.grand_total,
        'amount_paid', v_existing.amount_paid,
        'balance_due', v_existing.balance_due,
        'change_returned', v_existing.change_returned,
        'duplicate', TRUE
      );
    END IF;
  END IF;

  -- 2. Verify active staff
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_actor AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: Inactive or invalid user account.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = v_actor AND role = 'admin' AND is_active = TRUE
  ) INTO v_is_admin;

  IF NOT v_is_admin AND NOT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = v_actor AND role = 'shopkeeper' AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Unauthorized: User does not have sales permissions.';
  END IF;

  IF v_discount > 0 AND NOT v_is_admin AND NOT v_profile.can_apply_discount THEN
    RAISE EXCEPTION 'Permission denied: You are not authorized to apply discounts.';
  END IF;

  -- 3. Load settings, school, godown
  SELECT * INTO v_settings FROM public.business_settings WHERE id = 1;
  SELECT * INTO v_school FROM public.schools WHERE id = p_school_id AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected school is not found or inactive.';
  END IF;

  SELECT id INTO v_godown_id FROM public.godowns WHERE is_default = TRUE AND is_active = TRUE LIMIT 1;
  IF v_godown_id IS NULL THEN
    RAISE EXCEPTION 'No active central godown configured.';
  END IF;

  IF v_settings.require_customer_info THEN
    IF COALESCE(TRIM(p_customer_name), '') = '' OR COALESCE(TRIM(p_customer_mobile), '') = '' THEN
      RAISE EXCEPTION 'Customer name and mobile number are required.';
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart cannot be empty.';
  END IF;

  -- 4. Lock stock rows deterministically (sorted by variant UUID) to prevent deadlocks & overselling
  FOR v_item IN
    SELECT value FROM jsonb_array_elements(p_items) AS t(value)
    ORDER BY (value->>'variant_id') ASC
  LOOP
    v_qty := (v_item->>'quantity')::INTEGER;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be greater than zero.';
    END IF;

    SELECT spv.*, COALESCE(sp.custom_name, pr.name) AS display_name, pr.tax_rate
    INTO v_variant
    FROM public.school_product_variants spv
    JOIN public.school_products sp ON sp.id = spv.school_product_id
    JOIN public.products pr ON pr.id = spv.product_id
    WHERE spv.id = (v_item->>'variant_id')::UUID
      AND spv.school_id = p_school_id
      AND spv.is_active = TRUE
      AND sp.is_active = TRUE
      AND pr.is_active = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product variant not found or not assigned to this school.';
    END IF;

    SELECT * INTO v_stock
    FROM public.stock
    WHERE godown_id = v_godown_id AND school_product_variant_id = v_variant.id
    FOR UPDATE;

    v_available := COALESCE(v_stock.quantity, 0) - COALESCE(v_stock.reserved_quantity, 0);
    IF v_available < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (Size %). Available: %, Requested: %',
        v_variant.display_name, v_variant.size_label, v_available, v_qty;
    END IF;

    -- Always enforce Admin-controlled database price unless explicitly allowed
    IF (v_is_admin OR v_profile.can_edit_price) AND (v_item ? 'override_price') AND (v_item->>'override_price') IS NOT NULL THEN
      v_unit_price := GREATEST(0, (v_item->>'override_price')::NUMERIC(12,2));
    ELSE
      v_unit_price := v_variant.selling_price;
    END IF;

    v_tax_rate := CASE WHEN v_settings.gst_enabled THEN COALESCE(v_variant.tax_rate, v_settings.default_tax_rate, 0) ELSE 0 END;
    v_line_subtotal := ROUND(v_unit_price * v_qty, 2);
    v_subtotal := v_subtotal + v_line_subtotal;

    v_prepared_items := v_prepared_items || jsonb_build_object(
      'variant_id', v_variant.id,
      'product_name', v_variant.display_name,
      'sku', v_variant.sku,
      'size_label', v_variant.size_label,
      'color', v_variant.color,
      'quantity', v_qty,
      'unit_price', v_unit_price,
      'unit_cost', v_variant.cost_price,
      'tax_rate', v_tax_rate,
      'line_subtotal', v_line_subtotal,
      'prev_stock', v_stock.quantity
    );
  END LOOP;

  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Discount cannot exceed subtotal.';
  END IF;

  -- Compute tax on discounted taxable subtotal
  IF v_settings.gst_enabled THEN
    FOR v_prepared IN SELECT value FROM jsonb_array_elements(v_prepared_items) AS t(value) LOOP
      v_line_tax := ROUND(
        ((v_prepared->>'line_subtotal')::NUMERIC * (1 - CASE WHEN v_subtotal > 0 THEN v_discount / v_subtotal ELSE 0 END))
        * ((v_prepared->>'tax_rate')::NUMERIC / 100),
        2
      );
      v_tax_total := v_tax_total + v_line_tax;
    END LOOP;
  END IF;

  v_grand_total := ROUND(v_subtotal - v_discount + v_tax_total, 2);

  -- 5. Evaluate payment method rules (Strictly CASH or UPI — NO COD)
  IF p_payment_method = 'CASH' THEN
    IF COALESCE(p_cash_received, 0) < 0 THEN
      RAISE EXCEPTION 'Cash received cannot be negative.';
    END IF;

    IF p_cash_received >= v_grand_total THEN
      v_amount_paid := v_grand_total;
      v_change_returned := ROUND(p_cash_received - v_grand_total, 2);
      v_balance_due := 0;
      v_payment_status := 'PAID';
      v_sale_status := 'COMPLETED';
    ELSE
      IF NOT v_settings.allow_partial_cash THEN
        RAISE EXCEPTION 'Partial cash payments are disabled. Received ₹% is less than total ₹%.', p_cash_received, v_grand_total;
      END IF;
      IF p_cash_received <= 0 THEN
        RAISE EXCEPTION 'Cash received must be greater than zero.';
      END IF;
      v_amount_paid := ROUND(p_cash_received, 2);
      v_change_returned := 0;
      v_balance_due := ROUND(v_grand_total - p_cash_received, 2);
      v_payment_status := 'PARTIALLY_PAID';
      v_sale_status := 'COMPLETED';
    END IF;
  ELSIF p_payment_method = 'UPI' THEN
    IF COALESCE(TRIM(v_settings.merchant_upi_id), '') = '' THEN
      RAISE EXCEPTION 'Merchant UPI ID is not configured. Contact Admin to update Payment Settings.';
    END IF;
    v_amount_paid := 0;
    v_balance_due := v_grand_total;
    v_change_returned := 0;
    v_payment_status := 'AWAITING_PAYMENT';
    v_sale_status := 'PENDING_PAYMENT';
    v_reservation_expires := NOW() + make_interval(mins => COALESCE(v_settings.upi_reservation_minutes, 15));
  ELSE
    RAISE EXCEPTION 'Unsupported payment method. Only CASH and UPI are allowed.';
  END IF;

  -- 6. Create sale record
  v_sale_number := public.next_doc_number('SALE');

  INSERT INTO public.sales (
    idempotency_key, sale_number, school_id, godown_id, shopkeeper_id,
    customer_name, customer_mobile, student_name, student_class,
    subtotal, discount_amount, discount_reason, tax_amount, grand_total,
    amount_paid, balance_due, change_returned,
    payment_method, payment_status, sale_status, reservation_expires_at, notes
  )
  VALUES (
    p_idempotency_key, v_sale_number, p_school_id, v_godown_id, v_actor,
    NULLIF(TRIM(p_customer_name), ''), NULLIF(TRIM(p_customer_mobile), ''),
    NULLIF(TRIM(p_student_name), ''), NULLIF(TRIM(p_student_class), ''),
    v_subtotal, v_discount, NULLIF(TRIM(p_discount_reason), ''), v_tax_total, v_grand_total,
    v_amount_paid, v_balance_due, v_change_returned,
    p_payment_method, v_payment_status, v_sale_status, v_reservation_expires, p_notes
  )
  RETURNING id INTO v_sale_id;

  -- 7. Insert sale items & deduct (CASH) or reserve (UPI) stock
  FOR v_prepared IN SELECT value FROM jsonb_array_elements(v_prepared_items) AS t(value) LOOP
    v_qty := (v_prepared->>'quantity')::INTEGER;
    v_line_subtotal := (v_prepared->>'line_subtotal')::NUMERIC(12,2);
    v_line_tax := CASE WHEN v_settings.gst_enabled THEN
      ROUND((v_line_subtotal * (1 - CASE WHEN v_subtotal > 0 THEN v_discount / v_subtotal ELSE 0 END)) * ((v_prepared->>'tax_rate')::NUMERIC / 100), 2)
      ELSE 0 END;

    INSERT INTO public.sale_items (
      sale_id, school_product_variant_id, product_name, sku, size_label, color,
      quantity, unit_price, unit_cost, discount_amount, tax_rate, tax_amount, line_total
    )
    VALUES (
      v_sale_id, (v_prepared->>'variant_id')::UUID, v_prepared->>'product_name',
      v_prepared->>'sku', v_prepared->>'size_label', v_prepared->>'color',
      v_qty, (v_prepared->>'unit_price')::NUMERIC(12,2), (v_prepared->>'unit_cost')::NUMERIC(12,2),
      0, (v_prepared->>'tax_rate')::NUMERIC(5,2), v_line_tax, ROUND(v_line_subtotal + v_line_tax, 2)
    );

    IF p_payment_method = 'CASH' THEN
      UPDATE public.stock
      SET quantity = quantity - v_qty
      WHERE godown_id = v_godown_id AND school_product_variant_id = (v_prepared->>'variant_id')::UUID;

      INSERT INTO public.stock_movements (
        godown_id, school_product_variant_id, movement_type, quantity_change,
        previous_stock, new_stock, reference_type, reference_id, reason, performed_by
      )
      VALUES (
        v_godown_id, (v_prepared->>'variant_id')::UUID, 'SALE', -v_qty,
        (v_prepared->>'prev_stock')::INTEGER, (v_prepared->>'prev_stock')::INTEGER - v_qty,
        'SALE', v_sale_id, 'Cash sale ' || v_sale_number, v_actor
      );
    ELSE
      -- Reserve stock while awaiting UPI verification
      UPDATE public.stock
      SET reserved_quantity = reserved_quantity + v_qty
      WHERE godown_id = v_godown_id AND school_product_variant_id = (v_prepared->>'variant_id')::UUID;

      INSERT INTO public.stock_movements (
        godown_id, school_product_variant_id, movement_type, quantity_change,
        previous_stock, new_stock, reference_type, reference_id, reason, performed_by
      )
      VALUES (
        v_godown_id, (v_prepared->>'variant_id')::UUID, 'SALE_RESERVATION', 0,
        (v_prepared->>'prev_stock')::INTEGER, (v_prepared->>'prev_stock')::INTEGER,
        'SALE', v_sale_id, 'Reserved for UPI sale ' || v_sale_number, v_actor
      );
    END IF;
  END LOOP;

  -- 8. Create payment record
  v_payment_number := public.next_doc_number('PAY');

  INSERT INTO public.payments (
    payment_number, sale_id, payment_method, amount_expected, amount_received,
    change_returned, balance_remaining, status, upi_id_used, verification_mode,
    recorded_by, verified_by, verified_at, notes
  )
  VALUES (
    v_payment_number, v_sale_id, p_payment_method, v_grand_total,
    CASE WHEN p_payment_method = 'CASH' THEN p_cash_received ELSE 0 END,
    v_change_returned, v_balance_due, v_payment_status,
    CASE WHEN p_payment_method = 'UPI' THEN v_settings.merchant_upi_id ELSE NULL END,
    v_settings.verification_mode,
    v_actor,
    CASE WHEN p_payment_method = 'CASH' THEN v_actor ELSE NULL END,
    CASE WHEN p_payment_method = 'CASH' THEN NOW() ELSE NULL END,
    p_notes
  );

  -- 9. Create final invoice immediately for CASH; do NOT create final PAID invoice for unverified UPI
  IF p_payment_method = 'CASH' THEN
    v_invoice_number := public.next_doc_number(COALESCE(NULLIF(TRIM(v_settings.invoice_prefix), ''), 'XOVER'));

    INSERT INTO public.invoices (
      invoice_number, sale_id, invoice_type, issued_at,
      business_snapshot, customer_snapshot, totals_snapshot
    )
    VALUES (
      v_invoice_number, v_sale_id, 'FINAL', NOW(),
      jsonb_build_object(
        'business_name', v_settings.business_name,
        'business_address', v_settings.business_address,
        'phone', v_settings.phone,
        'email', v_settings.email,
        'gstin', v_settings.gstin,
        'gst_enabled', v_settings.gst_enabled,
        'logo_url', v_settings.logo_url,
        'footer_text', v_settings.invoice_footer_text
      ),
      jsonb_build_object(
        'school_name', v_school.name,
        'school_code', v_school.code,
        'customer_name', NULLIF(TRIM(p_customer_name), ''),
        'customer_mobile', NULLIF(TRIM(p_customer_mobile), ''),
        'student_name', NULLIF(TRIM(p_student_name), ''),
        'student_class', NULLIF(TRIM(p_student_class), '')
      ),
      jsonb_build_object(
        'subtotal', v_subtotal,
        'discount_amount', v_discount,
        'tax_amount', v_tax_total,
        'grand_total', v_grand_total,
        'amount_paid', v_amount_paid,
        'cash_received', p_cash_received,
        'balance_due', v_balance_due,
        'change_returned', v_change_returned,
        'payment_method', p_payment_method,
        'payment_status', v_payment_status
      )
    );
  END IF;

  PERFORM public.log_audit(
    v_actor,
    CASE WHEN p_payment_method = 'CASH' THEN 'SALE_COMPLETED' ELSE 'UPI_SALE_CREATED_PENDING' END,
    'sale',
    v_sale_id::TEXT,
    NULL,
    jsonb_build_object(
      'sale_number', v_sale_number,
      'invoice_number', v_invoice_number,
      'payment_method', p_payment_method,
      'payment_status', v_payment_status,
      'grand_total', v_grand_total,
      'amount_paid', v_amount_paid,
      'balance_due', v_balance_due
    ),
    CASE WHEN v_discount > 0 THEN 'Discount reason: ' || COALESCE(p_discount_reason, 'N/A') ELSE NULL END
  );

  RETURN jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_number', v_sale_number,
    'payment_number', v_payment_number,
    'invoice_number', v_invoice_number,
    'payment_status', v_payment_status,
    'sale_status', v_sale_status,
    'grand_total', v_grand_total,
    'amount_paid', v_amount_paid,
    'balance_due', v_balance_due,
    'change_returned', v_change_returned,
    'reservation_expires_at', v_reservation_expires,
    'upi_id', CASE WHEN p_payment_method = 'UPI' THEN v_settings.merchant_upi_id ELSE NULL END,
    'upi_payee_name', CASE WHEN p_payment_method = 'UPI' THEN v_settings.upi_payee_name ELSE NULL END
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. rpc_verify_upi_payment (Converts reservation → actual stock deduction ONCE)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_verify_upi_payment(
  p_sale_id UUID,
  p_action TEXT, -- 'CONFIRM' | 'MARK_PENDING_VERIFICATION' | 'FAIL' | 'CANCEL'
  p_upi_utr TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_bank_response JSONB DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := COALESCE(p_actor_id, auth.uid());
  v_is_admin BOOLEAN;
  v_sale public.sales%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_settings public.business_settings%ROWTYPE;
  v_school public.schools%ROWTYPE;
  v_item RECORD;
  v_stock public.stock%ROWTYPE;
  v_invoice_number TEXT := NULL;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = v_actor AND ur.role = 'admin' AND ur.is_active = TRUE AND p.is_active = TRUE
  ) INTO v_is_admin;

  SELECT * INTO v_sale FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found.';
  END IF;

  IF NOT v_is_admin AND v_sale.shopkeeper_id <> v_actor THEN
    RAISE EXCEPTION 'Unauthorized: You cannot modify another shopkeeper''s sale.';
  END IF;

  IF v_sale.payment_method <> 'UPI' THEN
    RAISE EXCEPTION 'Only UPI sales go through UPI verification.';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE sale_id = p_sale_id ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  SELECT * INTO v_settings FROM public.business_settings WHERE id = 1;
  SELECT * INTO v_school FROM public.schools WHERE id = v_sale.school_id;

  -- Prevent duplicate confirmation / double deduction
  IF v_sale.sale_status = 'COMPLETED' AND v_sale.payment_status = 'PAID' THEN
    SELECT invoice_number INTO v_invoice_number FROM public.invoices WHERE sale_id = v_sale.id LIMIT 1;
    RETURN jsonb_build_object(
      'sale_id', v_sale.id,
      'invoice_number', v_invoice_number,
      'payment_status', v_sale.payment_status,
      'sale_status', v_sale.sale_status,
      'already_confirmed', TRUE
    );
  END IF;

  IF v_sale.sale_status = 'CANCELLED' THEN
    RAISE EXCEPTION 'This sale has already been cancelled or its reservation expired.';
  END IF;

  IF p_action = 'MARK_PENDING_VERIFICATION' THEN
    IF COALESCE(TRIM(p_upi_utr), '') = '' THEN
      RAISE EXCEPTION 'Please enter the UPI Transaction Reference / UTR number.';
    END IF;

    UPDATE public.sales SET payment_status = 'PENDING_VERIFICATION' WHERE id = v_sale.id;
    UPDATE public.payments
    SET status = 'PENDING_VERIFICATION',
        upi_reference_utr = TRIM(p_upi_utr),
        notes = COALESCE(p_notes, notes)
    WHERE id = v_payment.id;

    PERFORM public.log_audit(v_actor, 'UPI_UTR_SUBMITTED', 'payment', v_payment.id::TEXT,
      jsonb_build_object('status', v_payment.status),
      jsonb_build_object('status', 'PENDING_VERIFICATION', 'utr', TRIM(p_upi_utr)), p_notes);

    RETURN jsonb_build_object('sale_id', v_sale.id, 'payment_status', 'PENDING_VERIFICATION', 'utr', TRIM(p_upi_utr));

  ELSIF p_action = 'CONFIRM' THEN
    IF COALESCE(TRIM(COALESCE(p_upi_utr, v_payment.upi_reference_utr)), '') = '' THEN
      RAISE EXCEPTION 'UPI Transaction Reference / UTR is required to verify payment.';
    END IF;

    -- Deduct actual stock and release reservation atomically
    FOR v_item IN SELECT * FROM public.sale_items WHERE sale_id = v_sale.id ORDER BY school_product_variant_id ASC LOOP
      SELECT * INTO v_stock FROM public.stock
      WHERE godown_id = v_sale.godown_id AND school_product_variant_id = v_item.school_product_variant_id
      FOR UPDATE;

      IF v_stock.quantity < v_item.quantity THEN
        RAISE EXCEPTION 'Insufficient stock to finalize % (Size %).', v_item.product_name, v_item.size_label;
      END IF;

      UPDATE public.stock
      SET quantity = quantity - v_item.quantity,
          reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity)
      WHERE id = v_stock.id;

      INSERT INTO public.stock_movements (
        godown_id, school_product_variant_id, movement_type, quantity_change,
        previous_stock, new_stock, reference_type, reference_id, reason, performed_by
      )
      VALUES (
        v_sale.godown_id, v_item.school_product_variant_id, 'SALE', -v_item.quantity,
        v_stock.quantity, v_stock.quantity - v_item.quantity,
        'SALE', v_sale.id, 'Verified UPI sale ' || v_sale.sale_number, v_actor
      );
    END LOOP;

    UPDATE public.sales
    SET payment_status = 'PAID',
        sale_status = 'COMPLETED',
        amount_paid = v_sale.grand_total,
        balance_due = 0,
        reservation_expires_at = NULL
    WHERE id = v_sale.id;

    UPDATE public.payments
    SET status = 'PAID',
        amount_received = v_sale.grand_total,
        balance_remaining = 0,
        upi_reference_utr = TRIM(COALESCE(p_upi_utr, v_payment.upi_reference_utr)),
        bank_gateway_response = COALESCE(p_bank_response, bank_gateway_response),
        verified_by = v_actor,
        verified_at = NOW(),
        notes = COALESCE(p_notes, notes)
    WHERE id = v_payment.id;

    v_invoice_number := public.next_doc_number(COALESCE(NULLIF(TRIM(v_settings.invoice_prefix), ''), 'XOVER'));

    INSERT INTO public.invoices (
      invoice_number, sale_id, invoice_type, issued_at,
      business_snapshot, customer_snapshot, totals_snapshot
    )
    VALUES (
      v_invoice_number, v_sale.id, 'FINAL', NOW(),
      jsonb_build_object(
        'business_name', v_settings.business_name,
        'business_address', v_settings.business_address,
        'phone', v_settings.phone,
        'email', v_settings.email,
        'gstin', v_settings.gstin,
        'gst_enabled', v_settings.gst_enabled,
        'logo_url', v_settings.logo_url,
        'footer_text', v_settings.invoice_footer_text
      ),
      jsonb_build_object(
        'school_name', v_school.name,
        'school_code', v_school.code,
        'customer_name', v_sale.customer_name,
        'customer_mobile', v_sale.customer_mobile,
        'student_name', v_sale.student_name,
        'student_class', v_sale.student_class
      ),
      jsonb_build_object(
        'subtotal', v_sale.subtotal,
        'discount_amount', v_sale.discount_amount,
        'tax_amount', v_sale.tax_amount,
        'grand_total', v_sale.grand_total,
        'amount_paid', v_sale.grand_total,
        'balance_due', 0,
        'change_returned', 0,
        'payment_method', 'UPI',
        'payment_status', 'PAID',
        'upi_reference_utr', TRIM(COALESCE(p_upi_utr, v_payment.upi_reference_utr))
      )
    );

    PERFORM public.log_audit(v_actor, 'UPI_PAYMENT_VERIFIED', 'payment', v_payment.id::TEXT,
      jsonb_build_object('status', v_payment.status),
      jsonb_build_object('status', 'PAID', 'invoice_number', v_invoice_number, 'utr', TRIM(COALESCE(p_upi_utr, v_payment.upi_reference_utr))),
      p_notes);

    RETURN jsonb_build_object(
      'sale_id', v_sale.id,
      'invoice_number', v_invoice_number,
      'payment_status', 'PAID',
      'sale_status', 'COMPLETED',
      'upi_reference_utr', TRIM(COALESCE(p_upi_utr, v_payment.upi_reference_utr))
    );

  ELSIF p_action IN ('FAIL', 'CANCEL') THEN
    FOR v_item IN SELECT * FROM public.sale_items WHERE sale_id = v_sale.id LOOP
      UPDATE public.stock
      SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity)
      WHERE godown_id = v_sale.godown_id AND school_product_variant_id = v_item.school_product_variant_id;
    END LOOP;

    UPDATE public.sales
    SET payment_status = CASE WHEN p_action = 'FAIL' THEN 'FAILED'::public.payment_status ELSE 'CANCELLED'::public.payment_status END,
        sale_status = 'CANCELLED',
        cancelled_at = NOW(),
        cancelled_by = v_actor,
        cancellation_reason = COALESCE(p_notes, 'UPI payment ' || LOWER(p_action) || 'ed')
    WHERE id = v_sale.id;

    UPDATE public.payments
    SET status = CASE WHEN p_action = 'FAIL' THEN 'FAILED'::public.payment_status ELSE 'CANCELLED'::public.payment_status END,
        notes = COALESCE(p_notes, notes)
    WHERE id = v_payment.id;

    PERFORM public.log_audit(v_actor, 'UPI_PAYMENT_' || p_action, 'sale', v_sale.id::TEXT,
      jsonb_build_object('status', v_sale.payment_status),
      jsonb_build_object('status', p_action), p_notes);

    RETURN jsonb_build_object('sale_id', v_sale.id, 'payment_status', p_action, 'sale_status', 'CANCELLED');
  ELSE
    RAISE EXCEPTION 'Invalid action: %', p_action;
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. rpc_collect_balance_payment (Collect remaining cash/UPI balance on partial bill)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_collect_balance_payment(
  p_sale_id UUID,
  p_amount NUMERIC,
  p_payment_method public.payment_method,
  p_upi_utr TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := COALESCE(p_actor_id, auth.uid());
  v_is_admin BOOLEAN;
  v_sale public.sales%ROWTYPE;
  v_new_paid NUMERIC(12,2);
  v_new_balance NUMERIC(12,2);
  v_new_status public.payment_status;
  v_payment_number TEXT;
  v_applied NUMERIC(12,2);
  v_change NUMERIC(12,2) := 0;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = v_actor AND ur.role = 'admin' AND ur.is_active = TRUE AND p.is_active = TRUE
  ) INTO v_is_admin;

  SELECT * INTO v_sale FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found.'; END IF;
  IF NOT v_is_admin AND v_sale.shopkeeper_id <> v_actor THEN
    RAISE EXCEPTION 'Unauthorized.';
  END IF;
  IF v_sale.balance_due <= 0 THEN
    RAISE EXCEPTION 'No pending balance on this invoice.';
  END IF;
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero.';
  END IF;
  IF p_payment_method = 'UPI' AND COALESCE(TRIM(p_upi_utr), '') = '' THEN
    RAISE EXCEPTION 'UPI Reference / UTR is required.';
  END IF;

  IF p_amount >= v_sale.balance_due THEN
    v_applied := v_sale.balance_due;
    v_change := CASE WHEN p_payment_method = 'CASH' THEN ROUND(p_amount - v_sale.balance_due, 2) ELSE 0 END;
    v_new_paid := v_sale.grand_total;
    v_new_balance := 0;
    v_new_status := 'PAID';
  ELSE
    v_applied := ROUND(p_amount, 2);
    v_new_paid := ROUND(v_sale.amount_paid + v_applied, 2);
    v_new_balance := ROUND(v_sale.balance_due - v_applied, 2);
    v_new_status := 'PARTIALLY_PAID';
  END IF;

  v_payment_number := public.next_doc_number('PAY');
  INSERT INTO public.payments (
    payment_number, sale_id, payment_method, amount_expected, amount_received,
    change_returned, balance_remaining, status, upi_reference_utr,
    verification_mode, recorded_by, verified_by, verified_at, notes
  )
  VALUES (
    v_payment_number, v_sale.id, p_payment_method, v_sale.balance_due, p_amount,
    v_change, v_new_balance, 'PAID', NULLIF(TRIM(p_upi_utr), ''),
    'MANUAL', v_actor, v_actor, NOW(), COALESCE(p_notes, 'Balance settlement')
  );

  UPDATE public.sales
  SET amount_paid = v_new_paid, balance_due = v_new_balance, payment_status = v_new_status
  WHERE id = v_sale.id;

  PERFORM public.log_audit(v_actor, 'BALANCE_PAYMENT_COLLECTED', 'sale', v_sale.id::TEXT,
    jsonb_build_object('balance_due', v_sale.balance_due),
    jsonb_build_object('balance_due', v_new_balance, 'collected', v_applied, 'method', p_payment_method), p_notes);

  RETURN jsonb_build_object(
    'payment_number', v_payment_number,
    'amount_applied', v_applied,
    'change_returned', v_change,
    'balance_due', v_new_balance,
    'payment_status', v_new_status
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. rpc_approve_return_exchange (Admin or authorized Shopkeeper approves return)
--    SELLABLE returns restock inventory; DAMAGED returns go to damaged_quantity!
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_approve_return_exchange(
  p_return_id UUID,
  p_decision TEXT, -- 'APPROVE' | 'REJECT'
  p_notes TEXT DEFAULT NULL,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := COALESCE(p_actor_id, auth.uid());
  v_is_admin BOOLEAN;
  v_can_approve BOOLEAN;
  v_ret public.returns%ROWTYPE;
  v_sale public.sales%ROWTYPE;
  v_item RECORD;
  v_stock public.stock%ROWTYPE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = v_actor AND role = 'admin' AND is_active = TRUE
  ) INTO v_is_admin;

  SELECT can_approve_returns INTO v_can_approve FROM public.profiles WHERE id = v_actor AND is_active = TRUE;

  IF NOT v_is_admin AND NOT COALESCE(v_can_approve, FALSE) THEN
    RAISE EXCEPTION 'Permission denied: You are not authorized to approve returns or exchanges.';
  END IF;

  SELECT * INTO v_ret FROM public.returns WHERE id = p_return_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Return request not found.'; END IF;
  IF v_ret.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Return request has already been processed (%).', v_ret.status;
  END IF;

  SELECT * INTO v_sale FROM public.sales WHERE id = v_ret.sale_id FOR UPDATE;

  IF p_decision = 'REJECT' THEN
    UPDATE public.returns
    SET status = 'REJECTED', approved_by = v_actor, approved_at = NOW(), notes = COALESCE(p_notes, notes)
    WHERE id = v_ret.id;

    PERFORM public.log_audit(v_actor, 'RETURN_REJECTED', 'return', v_ret.id::TEXT,
      jsonb_build_object('status', 'PENDING'), jsonb_build_object('status', 'REJECTED'), p_notes);

    RETURN jsonb_build_object('return_id', v_ret.id, 'status', 'REJECTED');
  ELSIF p_decision = 'APPROVE' THEN
    FOR v_item IN SELECT * FROM public.return_items WHERE return_id = v_ret.id LOOP
      -- 1. Handle returned variant
      SELECT * INTO v_stock FROM public.stock
      WHERE godown_id = v_sale.godown_id AND school_product_variant_id = v_item.returned_variant_id
      FOR UPDATE;

      IF v_item.condition = 'SELLABLE' THEN
        UPDATE public.stock SET quantity = quantity + v_item.returned_quantity WHERE id = v_stock.id;
        INSERT INTO public.stock_movements (
          godown_id, school_product_variant_id, movement_type, quantity_change,
          previous_stock, new_stock, reference_type, reference_id, reason, performed_by
        )
        VALUES (
          v_sale.godown_id, v_item.returned_variant_id,
          CASE WHEN v_ret.return_type = 'EXCHANGE' THEN 'EXCHANGE_IN'::public.stock_movement_type ELSE 'RETURN_RESTOCK'::public.stock_movement_type END,
          v_item.returned_quantity, v_stock.quantity, v_stock.quantity + v_item.returned_quantity,
          'RETURN', v_ret.id, 'Approved return ' || v_ret.return_number, v_actor
        );
      ELSE
        -- Damaged item does NOT become sellable stock!
        UPDATE public.stock SET damaged_quantity = damaged_quantity + v_item.returned_quantity WHERE id = v_stock.id;
        INSERT INTO public.stock_movements (
          godown_id, school_product_variant_id, movement_type, quantity_change,
          previous_stock, new_stock, reference_type, reference_id, reason, performed_by
        )
        VALUES (
          v_sale.godown_id, v_item.returned_variant_id, 'RETURN_DAMAGED', 0,
          v_stock.quantity, v_stock.quantity,
          'RETURN', v_ret.id, 'Damaged return ' || v_ret.return_number || ' (kept unsellable)', v_actor
        );
      END IF;

      -- 2. Handle exchange replacement deduction
      IF v_ret.return_type = 'EXCHANGE' AND v_item.exchange_variant_id IS NOT NULL AND v_item.exchange_quantity > 0 THEN
        SELECT * INTO v_stock FROM public.stock
        WHERE godown_id = v_sale.godown_id AND school_product_variant_id = v_item.exchange_variant_id
        FOR UPDATE;

        IF COALESCE(v_stock.quantity, 0) - COALESCE(v_stock.reserved_quantity, 0) < v_item.exchange_quantity THEN
          RAISE EXCEPTION 'Insufficient stock for exchange replacement variant.';
        END IF;

        UPDATE public.stock SET quantity = quantity - v_item.exchange_quantity WHERE id = v_stock.id;
        INSERT INTO public.stock_movements (
          godown_id, school_product_variant_id, movement_type, quantity_change,
          previous_stock, new_stock, reference_type, reference_id, reason, performed_by
        )
        VALUES (
          v_sale.godown_id, v_item.exchange_variant_id, 'EXCHANGE_OUT', -v_item.exchange_quantity,
          v_stock.quantity, v_stock.quantity - v_item.exchange_quantity,
          'RETURN', v_ret.id, 'Exchange replacement ' || v_ret.return_number, v_actor
        );
      END IF;
    END LOOP;

    UPDATE public.returns
    SET status = 'COMPLETED', approved_by = v_actor, approved_at = NOW(), notes = COALESCE(p_notes, notes)
    WHERE id = v_ret.id;

    UPDATE public.sales
    SET sale_status = 'PARTIALLY_RETURNED'
    WHERE id = v_sale.id AND sale_status = 'COMPLETED';

    PERFORM public.log_audit(v_actor, 'RETURN_APPROVED', 'return', v_ret.id::TEXT,
      jsonb_build_object('status', 'PENDING'), jsonb_build_object('status', 'COMPLETED', 'type', v_ret.return_type), p_notes);

    RETURN jsonb_build_object('return_id', v_ret.id, 'status', 'COMPLETED');
  ELSE
    RAISE EXCEPTION 'Invalid decision.';
  END IF;
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. rpc_cancel_sale (Admin-only reversal of completed sale; never deletes rows!)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rpc_cancel_sale(
  p_sale_id UUID,
  p_reason TEXT,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := COALESCE(p_actor_id, auth.uid());
  v_sale public.sales%ROWTYPE;
  v_item RECORD;
  v_stock public.stock%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = v_actor AND role = 'admin' AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only Admin can cancel finalized sales.';
  END IF;
  IF COALESCE(TRIM(p_reason), '') = '' THEN
    RAISE EXCEPTION 'A cancellation reason is required.';
  END IF;

  SELECT * INTO v_sale FROM public.sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found.'; END IF;
  IF v_sale.sale_status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Sale is already cancelled.';
  END IF;

  FOR v_item IN SELECT * FROM public.sale_items WHERE sale_id = v_sale.id LOOP
    SELECT * INTO v_stock FROM public.stock
    WHERE godown_id = v_sale.godown_id AND school_product_variant_id = v_item.school_product_variant_id
    FOR UPDATE;

    IF v_sale.sale_status = 'COMPLETED' THEN
      UPDATE public.stock SET quantity = quantity + v_item.quantity WHERE id = v_stock.id;
      INSERT INTO public.stock_movements (
        godown_id, school_product_variant_id, movement_type, quantity_change,
        previous_stock, new_stock, reference_type, reference_id, reason, performed_by
      )
      VALUES (
        v_sale.godown_id, v_item.school_product_variant_id, 'CANCELLATION_REVERSAL', v_item.quantity,
        v_stock.quantity, v_stock.quantity + v_item.quantity,
        'SALE', v_sale.id, 'Cancelled sale ' || v_sale.sale_number || ': ' || p_reason, v_actor
      );
    ELSE
      UPDATE public.stock SET reserved_quantity = GREATEST(0, reserved_quantity - v_item.quantity) WHERE id = v_stock.id;
    END IF;
  END LOOP;

  UPDATE public.sales
  SET sale_status = 'CANCELLED', payment_status = 'CANCELLED',
      cancelled_at = NOW(), cancelled_by = v_actor, cancellation_reason = p_reason
  WHERE id = v_sale.id;

  UPDATE public.payments SET status = 'CANCELLED' WHERE sale_id = v_sale.id;
  UPDATE public.invoices SET is_cancelled = TRUE WHERE sale_id = v_sale.id;

  PERFORM public.log_audit(v_actor, 'SALE_CANCELLED', 'sale', v_sale.id::TEXT,
    jsonb_build_object('sale_status', v_sale.sale_status),
    jsonb_build_object('sale_status', 'CANCELLED'), p_reason);

  RETURN jsonb_build_object('sale_id', v_sale.id, 'sale_status', 'CANCELLED');
END;
$$;
