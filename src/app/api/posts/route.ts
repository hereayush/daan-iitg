import { NextRequest, NextResponse, after } from "next/server";
import { revalidateTag } from "next/cache";
import { CACHE_TAGS, POSTS_PAGE_SIZE, getPostsForUser } from "@/lib/data-cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const auth = await createClient();
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const searchParams = new URL(request.url).searchParams;
  const rawOffset = Number.parseInt(searchParams.get("offset") || "0", 10);
  const rawLimit = Number.parseInt(searchParams.get("limit") || String(POSTS_PAGE_SIZE), 10);
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : POSTS_PAGE_SIZE;

  try {
    const { posts, hasMore } = await getPostsForUser(user.id, limit, offset);
    return NextResponse.json({ currentUserId: user.id, posts, hasMore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load posts.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await createClient();
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Post id is required." }, { status: 400 });
  const db = await createServiceClient();
  const { data: post } = await db.from("posts").select("user_id").eq("id", id).maybeSingle();
  if (!post || post.user_id !== user.id) {
    return NextResponse.json({ error: "You can only delete your own posts." }, { status: 403 });
  }
  const { error } = await db.from("posts").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  revalidateTag(CACHE_TAGS.posts, { expire: 0 });
  return NextResponse.json({ success: true });
}

export async function POST(request: NextRequest) {
  const auth = await createClient();
  const {
    data: { user },
  } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const form = await request.formData();
  const caption = String(form.get("caption") || "").trim();
  const files = form
    .getAll("photos")
    .filter((item): item is File => item instanceof File && item.size > 0 && item.type.startsWith("image/"));
  if (!caption && !files.length) return NextResponse.json({ error: "Add a caption or photo." }, { status: 400 });
  if (files.length > 10) return NextResponse.json({ error: "You can add up to 10 photos." }, { status: 400 });

  const db = await createServiceClient();
  const { data: post, error } = await db
    .from("posts")
    .insert({ user_id: user.id, caption })
    .select("id, user_id, caption, created_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Upload images in parallel with long-lived immutable cache headers.
  const uploadResults = await Promise.all(
    files.map(async (file, index) => {
      const ext =
        file.type === "image/webp"
          ? "webp"
          : file.type === "image/png"
            ? "png"
            : file.type === "image/gif"
              ? "gif"
              : "jpg";
      const path = `posts/${user.id}/${post.id}-${index}-${Date.now()}.${ext}`;
      const { error: uploadError } = await db.storage
        .from("daan-media")
        .upload(path, file, { contentType: file.type, cacheControl: "31536000" });
      if (uploadError) return null;
      return {
        post_id: post.id,
        url: db.storage.from("daan-media").getPublicUrl(path).data.publicUrl,
        display_order: index,
      };
    })
  );
  const mediaToInsert = uploadResults.filter(
    (item): item is { post_id: string; url: string; display_order: number } => item !== null
  );

  const [{ data: insertedMedia }, { data: author }] = await Promise.all([
    mediaToInsert.length
      ? db.from("post_media").insert(mediaToInsert).select("id, url, display_order").order("display_order")
      : Promise.resolve({ data: [] }),
    db.from("profiles").select("id, full_name, avatar_url").eq("id", user.id).maybeSingle(),
  ]);

  revalidateTag(CACHE_TAGS.posts, { expire: 0 });

  // Send push notifications after the response flushes so posting feels instant.
  const vapidEmail = process.env.VAPID_EMAIL;
  const vapidPublicKey = process.env.VAPID_PUBLIC_KEY;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
  if (vapidEmail && vapidPublicKey && vapidPrivateKey) {
    const senderName = author?.full_name || "A DAAN member";
    after(async () => {
      const webpush = (await import("web-push")).default;
      webpush.setVapidDetails(vapidEmail, vapidPublicKey, vapidPrivateKey);
      const notifyDb = await createServiceClient();
      const { data: subscriptions } = await notifyDb
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth");
      const payload = JSON.stringify({
        title: "New community post",
        body: caption || `${senderName} shared photos with the community.`,
        url: "/posts",
      });
      const expired: string[] = [];
      await Promise.allSettled(
        (subscriptions || []).map(async (subscription) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: subscription.endpoint,
                keys: { p256dh: subscription.p256dh, auth: subscription.auth },
              },
              payload
            );
          } catch (err: unknown) {
            if (
              err &&
              typeof err === "object" &&
              "statusCode" in err &&
              (err.statusCode === 404 || err.statusCode === 410)
            ) {
              expired.push(subscription.id);
            }
          }
        })
      );
      if (expired.length) await notifyDb.from("push_subscriptions").delete().in("id", expired);
    });
  }

  return NextResponse.json({
    success: true,
    post: {
      ...post,
      author: author || undefined,
      post_media: insertedMedia || [],
      comments: [],
      comment_count: 0,
      liked: false,
      like_count: 0,
    },
  });
}
