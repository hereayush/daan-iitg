import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { ALLOWED_CACHE_TAGS } from "@/lib/data-cache";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const profile = await getCurrentProfile();
  if (!profile || !["admin", "sub_admin"].includes(profile.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const rawTags: unknown[] = Array.isArray(body?.tags) ? body.tags : [];
  const tags = rawTags.filter(
    (tag): tag is string => typeof tag === "string" && ALLOWED_CACHE_TAGS.has(tag)
  );

  if (!tags.length) {
    return NextResponse.json({ error: "No valid cache tags provided." }, { status: 400 });
  }

  for (const tag of tags) {
    revalidateTag(tag, { expire: 0 });
  }

  return NextResponse.json({ revalidated: tags });
}
