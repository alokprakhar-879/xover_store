-- ==============================================================================
-- XOVER UNIFORM STORE
-- Migration 005: Separate Admin Portal (Google OAuth + Real Email OTP)
--                & Protected Shopkeeper Login ID Mapping
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. admin_allowlist (explicitly authorized real Google email addresses)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_allowlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_allowlist_email ON public.admin_allowlist(LOWER(email));

DROP TRIGGER IF EXISTS trg_admin_allowlist_updated_at ON public.admin_allowlist;
CREATE TRIGGER trg_admin_allowlist_updated_at
  BEFORE UPDATE ON public.admin_allowlist
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 2. shopkeeper_auth_map (maps normalized Login ID -> non-guessable internal identity)
--    Server-ONLY table (service_role). Never exposed to clients.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shopkeeper_auth_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  normalized_login_id TEXT NOT NULL UNIQUE,
  internal_auth_identity TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shopkeeper_auth_map_login_id ON public.shopkeeper_auth_map(normalized_login_id);

DROP TRIGGER IF EXISTS trg_shopkeeper_auth_map_updated_at ON public.shopkeeper_auth_map;
CREATE TRIGGER trg_shopkeeper_auth_map_updated_at
  BEFORE UPDATE ON public.shopkeeper_auth_map
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. admin_login_challenges (single-use HMAC-hashed 6-digit Email OTP challenges)
--    Server-ONLY table (service_role). Plaintext OTP is NEVER stored.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_login_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  admin_email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  resend_available_at TIMESTAMPTZ NOT NULL,
  attempts_used INTEGER NOT NULL DEFAULT 0 CHECK (attempts_used >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  challenge_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (challenge_status IN ('PENDING', 'VERIFIED', 'CONSUMED', 'EXPIRED', 'LOCKED', 'SUPERSEDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_admin_challenges_user ON public.admin_login_challenges(admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_challenges_status ON public.admin_login_challenges(challenge_status, expires_at);

-- ------------------------------------------------------------------------------
-- 4. admin_verified_sessions (HttpOnly OTP-verified session tokens for Admin)
--    Guarantees Google OAuth alone NEVER grants access to Admin APIs/Dashboard.
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_verified_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  admin_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  admin_email TEXT NOT NULL,
  challenge_id UUID REFERENCES public.admin_login_challenges(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_verified_sessions_hash ON public.admin_verified_sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_admin_verified_sessions_user ON public.admin_verified_sessions(admin_user_id);

-- ------------------------------------------------------------------------------
-- 5. Enable RLS on all new tables (NO public/anon/authenticated policies = server-only!)
-- ------------------------------------------------------------------------------
ALTER TABLE public.admin_allowlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shopkeeper_auth_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_login_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_verified_sessions ENABLE ROW LEVEL SECURITY;

-- Verified Admins may view allowlist read-only via server APIs; no direct client writes
CREATE POLICY "admin_allowlist_admin_read" ON public.admin_allowlist
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- ------------------------------------------------------------------------------
-- 6. Backfill any existing shopkeeper profiles into shopkeeper_auth_map
-- ------------------------------------------------------------------------------
INSERT INTO public.shopkeeper_auth_map (user_id, normalized_login_id, internal_auth_identity)
SELECT p.id, LOWER(TRIM(p.username)), p.email
FROM public.profiles p
JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'shopkeeper'
WHERE p.username IS NOT NULL AND p.email IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 7. Backfill any existing admin profiles into admin_allowlist
-- ------------------------------------------------------------------------------
INSERT INTO public.admin_allowlist (email, active, notes)
SELECT LOWER(TRIM(p.email)), TRUE, 'Migrated existing admin account'
FROM public.profiles p
JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'admin' AND ur.is_active = TRUE
WHERE p.email IS NOT NULL
ON CONFLICT (email) DO NOTHING;
