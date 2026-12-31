# XOVER UNIFORM STORE

**School Uniform Inventory, Central Godown Management, POS Billing & Sales Management System**

Built with **Next.js (App Router)**, **React**, **TypeScript**, **Tailwind CSS**, **Supabase (PostgreSQL + Auth + Realtime + RLS)**, **Recharts**, **QRCode**, and **jsPDF**.

- **Currency:** Indian Rupees (`₹` / INR)
- **Timezone:** `Asia/Kolkata` (IST)
- **Date Format:** `DD-MM-YYYY`
- **Payment Methods:** Strictly **CASH** and **ONLINE UPI** (zero Cash on Delivery / COD)
- **Languages:** English (default) & Hindi toggle

---

## 1. Architecture Overview

Two strictly separated role dashboards share **one central PostgreSQL inventory**:

- **ADMIN (`/admin`)**: Google OAuth only, restricted via server-side `ADMIN_ALLOWED_EMAILS` and active `user_roles`. Controls schools, 6 uniform seasons, categories, master products, independent school-wise size pricing (`20`–`44`, `XS`–`XXXL`, `Free Size`), central godown stock entries & adjustments, shopkeeper accounts & permissions, all sales/payments, UPI verification & bank reconciliation, returns/exchanges, analytics reports, business settings, and immutable audit logs.
- **SHOPKEEPER (`/shopkeeper`)**: Admin-issued Login ID & password via Supabase Auth. Fast tablet/mobile-friendly POS billing desk, read-only live stock viewer (no cost prices), own sales/payment history, A4 & 80mm thermal bill printing/PDF export, and personal reports.

All stock changes, POS sales, UPI reservations, verifications, returns, and cancellations run through **atomic PostgreSQL `SECURITY DEFINER` RPC functions** with row-level locks (`FOR UPDATE`), preventing negative stock, overselling, and duplicate deductions.

---

## 2. Database Setup (Supabase)

1. Create a new Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and run these files **in order**:
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/migrations/002_rls_policies.sql`
   3. `supabase/migrations/003_rpc_functions.sql`
   4. `supabase/seed.sql` (seeds Central Godown, Business Settings singleton, 6 default Seasons, and 17 default Categories — **no fake sales or prices**)
3. In **Authentication → Providers → Google**, enable Google OAuth and add:
   - Redirect URL: `http://localhost:3000/api/auth/callback` (local)
   - Production URL: `https://YOUR_DOMAIN/api/auth/callback`
4. Verify **Database → Replication** includes `stock`, `sales`, `payments`, `school_product_variants`, and `schools` for live Supabase Realtime updates.

---

## 3. Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

Key variables:
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase Project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Supabase Anon Public Key
- `SUPABASE_SERVICE_ROLE_KEY` — **Server-only** Service Role Key (never expose with `NEXT_PUBLIC_`)
- `ADMIN_ALLOWED_EMAILS` — Comma-separated authorized Google emails for Admin access
- `SHOPKEEPER_EMAIL_DOMAIN` — Internal synthetic email domain for Shopkeeper Login IDs (default: `shopkeeper.xover.internal`)
- `NEXT_PUBLIC_APP_URL` — `http://localhost:3000` (or production URL)

---

## 4. Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To typecheck and build for production:

```bash
npm run typecheck
npm run build
npm run start
```

---

## 5. UPI Payment Verification Modes

The system **never** marks a UPI payment as `PAID` simply because a QR code was scanned.

1. **Manual Verification Mode (Default — no bank API required):**
   - Configure your **Merchant UPI ID** and **Payee Name** in **Admin → Business Settings**.
   - At checkout, stock is atomically **reserved** (`reserved_quantity`), and a dynamic UPI QR (`upi://pay?...`) with the exact bill amount and reference is displayed.
   - The Shopkeeper or Admin checks their official Merchant Bank App for the incoming credit, enters the **UTR / UPI Reference**, and clicks **Verify & Mark Paid**. Only then does the reservation convert into an actual stock deduction and final invoice.
   - If unpaid, the reservation expires automatically after the configured minute limit (`upi_reservation_minutes`) and stock is released.
2. **Official Bank / Merchant Dynamic QR API Mode (Optional, requires external credentials):**
   - Set `UPI_BANK_API_ENABLED=true` and provide your acquiring bank's `UPI_BANK_API_BASE_URL`, `UPI_BANK_API_KEY`, and `UPI_BANK_WEBHOOK_SECRET` in server-only environment variables.
   - Do **not** use unofficial scraping or fake confirmations. Connect your bank's authenticated webhook/status endpoint to `rpc_verify_upi_payment`.

---

## 6. Creating Shopkeeper Accounts

Shopkeepers cannot self-register. Log in as **Admin**, navigate to **Manage Shopkeepers**, click **Create Shopkeeper**, and assign:
- Full Name
- Login ID / Username (e.g. `counter1`)
- Initial Password (stored securely via Supabase Auth — never plaintext)
- Optional permissions: Discount, Price Override, Approve Returns (all **disabled** by default)

---

## 7. Deploying to Vercel

1. Push the repository to GitHub (`.env.local` is gitignored).
2. Import the project in Vercel.
3. Add all environment variables from `.env.example` under **Project Settings → Environment Variables**.
4. Update Google OAuth & Supabase Auth Redirect URLs to include `https://YOUR_VERCEL_DOMAIN/api/auth/callback`.
5. Deploy.
