import { NextResponse } from "next/server";
import { dbClientForUser, requireAuth } from "@/lib/auth";

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * POST /api/settings/qr-upload
 * Uploads the ORIGINAL, untouched Merchant UPI QR image to Supabase Storage ('merchant-assets').
 * Never crops, resizes, or alters the encoded payment QR!
 */
export async function POST(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Select a PNG, JPG, or WebP QR image file." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: "Only PNG, JPEG, or WebP images are allowed." }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "QR image must be 5 MB or smaller." }, { status: 400 });
    }

    const db = dbClientForUser();

    // Ensure bucket exists (idempotent safety check)
    await db.storage.createBucket("merchant-assets", {
      public: true,
      fileSizeLimit: MAX_BYTES,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp"],
    });

    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const filePath = `merchant-qr-${Date.now()}.${ext}`;
    const bytes = new Uint8Array(await file.arrayBuffer());

    const { error: upErr } = await db.storage
      .from("merchant-assets")
      .upload(filePath, bytes, {
        contentType: file.type,
        upsert: true,
      });

    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 500 });
    }

    const { data: pub } = db.storage.from("merchant-assets").getPublicUrl(filePath);
    const qrUrl = pub.publicUrl;

    await db
      .from("business_settings")
      .upsert({ id: 1, merchant_qr_image_url: qrUrl, updated_by: user.id }, { onConflict: "id" });

    await db.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: user.profile.full_name,
      actor_role: "admin",
      action_type: "MERCHANT_QR_UPLOADED",
      entity_type: "business_settings",
      entity_id: "1",
      new_value: { merchant_qr_image_url: qrUrl },
    });

    return NextResponse.json({ url: qrUrl }, { status: 201 });
  } catch (err) {
    console.error("QR upload error:", err);
    return NextResponse.json({ error: "Failed to upload Merchant QR image." }, { status: 500 });
  }
}

export async function DELETE() {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const db = dbClientForUser();
  await db
    .from("business_settings")
    .update({ merchant_qr_image_url: null, updated_by: user.id })
    .eq("id", 1);

  return NextResponse.json({ ok: true });
}
