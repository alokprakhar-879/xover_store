-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 004: Harden SECURITY DEFINER RPC EXECUTE privileges
-- All stock/sale/payment/return RPCs are invoked server-side via service_role.
-- Revoking PUBLIC/anon/authenticated prevents direct REST RPC bypasses.
-- ==============================================================================

REVOKE EXECUTE ON FUNCTION public.next_doc_number(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.log_audit(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_add_or_adjust_stock(UUID, INTEGER, public.stock_movement_type, NUMERIC, UUID, DATE, TEXT, TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_release_expired_reservations() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_create_sale(TEXT, UUID, JSONB, public.payment_method, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_verify_upi_payment(UUID, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_collect_balance_payment(UUID, NUMERIC, public.payment_method, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_approve_return_exchange(UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rpc_cancel_sale(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.next_doc_number(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.log_audit(UUID, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_add_or_adjust_stock(UUID, INTEGER, public.stock_movement_type, NUMERIC, UUID, DATE, TEXT, TEXT, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_release_expired_reservations() TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_create_sale(TEXT, UUID, JSONB, public.payment_method, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_verify_upi_payment(UUID, TEXT, TEXT, TEXT, JSONB, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_collect_balance_payment(UUID, NUMERIC, public.payment_method, TEXT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_approve_return_exchange(UUID, TEXT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.rpc_cancel_sale(UUID, TEXT, UUID) TO service_role;
