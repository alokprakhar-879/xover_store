export type AppRole = "admin" | "shopkeeper";
export type PaymentMethod = "CASH" | "UPI";
export type PaymentStatus =
  | "AWAITING_PAYMENT"
  | "PENDING_VERIFICATION"
  | "PARTIALLY_PAID"
  | "PAID"
  | "FAILED"
  | "CANCELLED";
export type SaleStatus =
  | "DRAFT"
  | "PENDING_PAYMENT"
  | "COMPLETED"
  | "CANCELLED"
  | "RETURNED"
  | "PARTIALLY_RETURNED";
export type StockMovementType =
  | "OPENING_STOCK"
  | "PURCHASE_ENTRY"
  | "SALE_RESERVATION"
  | "RESERVATION_RELEASE"
  | "SALE"
  | "RETURN_RESTOCK"
  | "RETURN_DAMAGED"
  | "EXCHANGE_IN"
  | "EXCHANGE_OUT"
  | "DAMAGE"
  | "MANUAL_ADJUSTMENT"
  | "CANCELLATION_REVERSAL";
export type ReturnType = "RETURN" | "EXCHANGE";
export type ReturnStatus = "PENDING" | "APPROVED" | "REJECTED" | "COMPLETED";
export type ItemCondition = "SELLABLE" | "DAMAGED";
export type VerificationMode = "MANUAL" | "BANK_API";

export interface Profile {
  id: string;
  username: string | null;
  email: string | null;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  is_active: boolean;
  can_apply_discount: boolean;
  can_edit_price: boolean;
  can_approve_returns: boolean;
  notes: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
  role?: AppRole;
}

export interface School {
  id: string;
  name: string;
  code: string;
  address: string | null;
  contact_person: string | null;
  contact_number: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Season {
  id: string;
  name: string;
  code: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  code: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export interface Product {
  id: string;
  name: string;
  sku_prefix: string;
  season_id: string | null;
  category_id: string | null;
  description: string | null;
  image_url: string | null;
  default_color: string | null;
  size_format: "NUMERIC" | "ALPHA" | "FREE" | "CUSTOM";
  cost_price?: number;
  min_stock_level: number;
  tax_rate: number;
  is_active: boolean;
  created_at: string;
  season?: Season | null;
  category?: Category | null;
}

export interface SchoolProductVariant {
  id: string;
  school_id: string;
  school_product_id: string;
  product_id: string;
  season_id: string | null;
  sku: string;
  size_label: string;
  color: string;
  selling_price: number;
  cost_price?: number;
  min_stock_level: number;
  sort_order: number;
  is_active: boolean;
  quantity?: number;
  reserved_quantity?: number;
  damaged_quantity?: number;
  available_quantity?: number;
}

export interface BusinessSettings {
  id: number;
  business_name: string;
  business_address: string;
  phone: string;
  email: string;
  logo_url: string | null;
  gstin: string | null;
  gst_enabled: boolean;
  default_tax_rate: number;
  invoice_prefix: string;
  invoice_footer_text: string;
  merchant_upi_id: string;
  upi_payee_name: string;
  merchant_qr_image_url: string | null;
  qr_mode?: "STATIC" | "DYNAMIC";
  bank_payment_info: string | null;
  payment_notes: string | null;
  verification_mode: VerificationMode;
  low_stock_threshold: number;
  allow_partial_cash: boolean;
  require_customer_info: boolean;
  upi_reservation_minutes: number;
}

export interface SaleItemInput {
  variant_id: string;
  quantity: number;
  override_price?: number;
}

export interface CartItem {
  variant_id: string;
  school_id: string;
  product_id: string;
  product_name: string;
  sku: string;
  size_label: string;
  color: string;
  unit_price: number;
  quantity: number;
  available_stock: number;
  tax_rate: number;
  image_url?: string | null;
}

export interface InvoicePayload {
  invoice_number: string;
  invoice_type: "PROVISIONAL" | "FINAL";
  issued_at: string;
  is_cancelled?: boolean;
  sale_number: string;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  upi_reference_utr?: string | null;
  business: {
    business_name: string;
    business_address: string;
    phone: string;
    email: string;
    gstin?: string | null;
    gst_enabled?: boolean;
    logo_url?: string | null;
    footer_text: string;
  };
  customer: {
    school_name: string;
    school_code?: string;
    customer_name?: string | null;
    customer_mobile?: string | null;
    student_name?: string | null;
    student_class?: string | null;
  };
  items: Array<{
    product_name: string;
    size_label: string;
    color: string;
    quantity: number;
    unit_price: number;
    tax_rate?: number;
    tax_amount?: number;
    line_total: number;
  }>;
  totals: {
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    grand_total: number;
    amount_paid: number;
    cash_received?: number;
    balance_due: number;
    change_returned: number;
  };
  shopkeeper_name?: string;
}

export const NUMERIC_SIZES = [
  "20", "22", "24", "26", "28", "30", "32", "34", "36", "38", "40", "42", "44",
] as const;

export const ALPHA_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;

export const FREE_SIZES = ["Free Size"] as const;
