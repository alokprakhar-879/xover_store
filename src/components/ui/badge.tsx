import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold tracking-wide border whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-slate-100 text-slate-700 border-slate-200",
        navy: "bg-[#0f2042]/10 text-[#0f2042] border-[#0f2042]/20",
        blue: "bg-blue-50 text-blue-700 border-blue-200",
        success: "bg-emerald-50 text-emerald-700 border-emerald-200",
        warning: "bg-amber-50 text-amber-800 border-amber-200",
        danger: "bg-red-50 text-red-700 border-red-200",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function PaymentStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "PAID":
      return <Badge variant="success">PAID</Badge>;
    case "PARTIALLY_PAID":
      return <Badge variant="warning">PARTIALLY PAID</Badge>;
    case "PENDING_VERIFICATION":
      return <Badge variant="blue">PENDING VERIFICATION</Badge>;
    case "AWAITING_PAYMENT":
      return <Badge variant="warning">AWAITING PAYMENT</Badge>;
    case "FAILED":
      return <Badge variant="danger">FAILED</Badge>;
    case "CANCELLED":
      return <Badge variant="default">CANCELLED</Badge>;
    default:
      return <Badge>{status}</Badge>;
  }
}

export function StockStatusBadge({ qty, minLevel }: { qty: number; minLevel: number }) {
  if (qty <= 0) return <Badge variant="danger">OUT OF STOCK</Badge>;
  if (qty <= minLevel) return <Badge variant="warning">LOW STOCK</Badge>;
  return <Badge variant="success">IN STOCK</Badge>;
}
