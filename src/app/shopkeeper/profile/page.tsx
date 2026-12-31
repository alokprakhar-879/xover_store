"use client";

import React, { useEffect, useState } from "react";
import { UserCircle, Shield } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { Profile } from "@/types/database";
import { formatDateTimeIN } from "@/lib/utils";

export default function ShopkeeperProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    fetch("/api/auth/me").then(async (r) => {
      if (r.ok) setProfile((await r.json()).user?.profile ?? null);
    });
  }, []);

  if (!profile) return <div className="text-xs text-slate-400 p-6">Loading profile...</div>;

  return (
    <div className="space-y-5 max-w-2xl">
      <h1 className="text-2xl font-bold tracking-tight text-[#0f2042]">My Profile</h1>

      <Card>
        <CardHeader className="flex-row items-center gap-3 space-y-0">
          <div className="h-12 w-12 rounded-full bg-[#0f2042] text-white flex items-center justify-center">
            <UserCircle className="h-7 w-7" />
          </div>
          <div>
            <CardTitle>{profile.full_name}</CardTitle>
            <div className="text-xs font-mono text-blue-700">@{profile.username || profile.email}</div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div><span className="text-slate-500">Phone:</span> <div className="font-semibold">{profile.phone || "—"}</div></div>
            <div><span className="text-slate-500">Last Login:</span> <div className="font-semibold">{formatDateTimeIN(profile.last_login_at)}</div></div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 mb-2">
              <Shield className="h-4 w-4 text-blue-700" />
              Assigned Permissions (controlled by Admin)
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="success">Create Sales &amp; Invoices</Badge>
              <Badge variant="success">View Available Stock</Badge>
              <Badge variant={profile.can_apply_discount ? "blue" : "default"}>
                {profile.can_apply_discount ? "Discounts Enabled" : "Discounts Disabled"}
              </Badge>
              <Badge variant={profile.can_edit_price ? "warning" : "default"}>
                {profile.can_edit_price ? "Price Override Enabled" : "Price Editing Locked"}
              </Badge>
              <Badge variant={profile.can_approve_returns ? "success" : "default"}>
                {profile.can_approve_returns ? "Can Approve Returns" : "Admin Approves Returns"}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
