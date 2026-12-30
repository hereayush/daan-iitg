import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Achievement, Alumni, CalendarEvent, CouncilMember, Event } from "@/lib/types";

export const CACHE_TAGS = {
  alumni: "alumni",
  achievements: "achievements",
  events: "events",
  council: "council",
  calendar: "calendar",
  posts: "posts",
} as const;

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

export const ALLOWED_CACHE_TAGS = new Set<string>(Object.values(CACHE_TAGS));

// Safety TTL in seconds so even edits made directly in the Supabase dashboard
// appear within 5 minutes. In-app mutations invalidate tags immediately.
const DEFAULT_REVALIDATE_SECONDS = 300;

function createCookieFreeClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { autoRefreshToken: false, persistSession: false },
    }
  );
}

export type CachedPostRaw = {
  id: string;
  user_id: string;
  caption: string;
  created_at: string;
  author?: { id?: string; full_name?: string; avatar_url?: string };
  post_media: { id: string; url: string; display_order: number }[];
  post_likes: { user_id: string }[];
  comments: {
    id: string;
    body: string;
    created_at: string;
    profiles?: { full_name?: string; avatar_url?: string };
  }[];
};

export type FeedPost = Omit<CachedPostRaw, "post_likes"> & {
  liked: boolean;
  like_count: number;
};

/**
 * Only call these helpers AFTER verifying the caller is authenticated.
 * The underlying tables are shared across all signed-in DAAN members and
 * cached without cookies so tab switches do not hit Supabase on every click.
 */
export const getCachedAlumni = unstable_cache(
  async (): Promise<Alumni[]> => {
    const db = createCookieFreeClient();
    const { data, error } = await db
      .from("alumni")
      .select("id, drn, scholar_name, coe, parent_school, batch, phone, email, photo_url, created_at, updated_at")
      .order("batch", { ascending: false })
      .order("scholar_name", { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as Alumni[];
  },
  ["cached-alumni"],
  { tags: [CACHE_TAGS.alumni], revalidate: DEFAULT_REVALIDATE_SECONDS }
);

export const getCachedAchievements = unstable_cache(
  async (): Promise<Achievement[]> => {
    const db = createCookieFreeClient();
    const { data, error } = await db
      .from("achievements")
      .select("id, title, caption, description, photo_url, created_by, created_at, updated_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Achievement[];
  },
  ["cached-achievements"],
  { tags: [CACHE_TAGS.achievements], revalidate: DEFAULT_REVALIDATE_SECONDS }
);

export const getCachedEvents = unstable_cache(
  async (): Promise<Event[]> => {
    const db = createCookieFreeClient();
    const { data, error } = await db
      .from("events")
      .select("id, title, description, photo_url, event_date, created_by, created_at, updated_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []) as Event[];
  },
  ["cached-events"],
  { tags: [CACHE_TAGS.events], revalidate: DEFAULT_REVALIDATE_SECONDS }
);

export const getCachedCouncilMembers = unstable_cache(
  async (): Promise<CouncilMember[]> => {
    const db = createCookieFreeClient();
    const { data, error } = await db
      .from("council_members")
      .select("id, name, designation, photo_url, phone, email, linkedin_url, display_order, is_current, batch_year, created_by, created_at, updated_at")
      .order("display_order", { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as CouncilMember[];
  },
  ["cached-council-members"],
  { tags: [CACHE_TAGS.council], revalidate: DEFAULT_REVALIDATE_SECONDS }
);

export const getCachedCalendarEvents = unstable_cache(
  async (): Promise<CalendarEvent[]> => {
    const db = createCookieFreeClient();
    const { data, error } = await db
      .from("calendar_events")
      .select("id, title, event_date, end_date, type, color, description, is_manual, created_at, updated_at")
      .order("event_date", { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []) as CalendarEvent[];
  },
  ["cached-calendar-events"],
  { tags: [CACHE_TAGS.calendar], revalidate: DEFAULT_REVALIDATE_SECONDS }
);

export const getCachedAdminCounts = unstable_cache(
  async () => {
    const db = createCookieFreeClient();
    const [{ count: achievementsCount }, { count: alumniCount }, { count: eventsCount }] =
      await Promise.all([
        db.from("achievements").select("id", { count: "exact", head: true }),
        db.from("alumni").select("id", { count: "exact", head: true }),
        db.from("events").select("id", { count: "exact", head: true }),
      ]);
    return {
      achievementsCount: achievementsCount ?? 0,
      alumniCount: alumniCount ?? 0,
      eventsCount: eventsCount ?? 0,
    };
  },
  ["cached-admin-counts"],
  {
    tags: [CACHE_TAGS.achievements, CACHE_TAGS.alumni, CACHE_TAGS.events],
    revalidate: DEFAULT_REVALIDATE_SECONDS,
  }
);

export const getCachedDashboardSummary = unstable_cache(
  async (todayIso: string) => {
    const db = createCookieFreeClient();
    const [{ data: recentAchievements }, { data: upcomingEvents }, { data: recentPosts }] =
      await Promise.all([
        db
          .from("achievements")
          .select("id, title, caption, photo_url")
          .order("created_at", { ascending: false })
          .limit(3),
        db
          .from("events")
          .select("id, title, event_date, description")
          .gte("event_date", todayIso)
          .order("event_date", { ascending: true })
          .limit(3),
        db
          .from("posts")
          .select("id, caption, created_at, post_media(url, display_order)")
          .order("created_at", { ascending: false })
          .limit(1),
      ]);
    return {
      recentAchievements: recentAchievements || [],
      upcomingEvents: upcomingEvents || [],
      recentPosts: recentPosts || [],
    };
  },
  ["cached-dashboard-summary"],
  {
    tags: [CACHE_TAGS.achievements, CACHE_TAGS.events, CACHE_TAGS.posts],
    revalidate: DEFAULT_REVALIDATE_SECONDS,
  }
);

export const getCachedPostsRaw = unstable_cache(
  async (limit = 30): Promise<CachedPostRaw[]> => {
    const db = createCookieFreeClient();
    const { data: posts, error } = await db
      .from("posts")
      .select("id, user_id, caption, created_at, post_media(id, url, display_order), post_likes(user_id), post_comments(id, body, created_at, profiles(full_name, avatar_url))")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);

    const ids = [...new Set((posts || []).map((post) => post.user_id))];
    const { data: authors } = ids.length
      ? await db.from("profiles").select("id, full_name, avatar_url").in("id", ids)
      : { data: [] };
    const authorById = Object.fromEntries((authors || []).map((author) => [author.id, author]));

    return (posts || []).map((post) => ({
      id: post.id,
      user_id: post.user_id,
      caption: post.caption,
      created_at: post.created_at,
      author: authorById[post.user_id],
      post_media: [...(post.post_media || [])].sort(
        (a: { display_order?: number }, b: { display_order?: number }) =>
          (a.display_order ?? 0) - (b.display_order ?? 0)
      ),
      post_likes: post.post_likes || [],
      comments: (post.post_comments || []).map((c: {
        id: string;
        body: string;
        created_at: string;
        profiles?: { full_name?: string; avatar_url?: string } | { full_name?: string; avatar_url?: string }[] | null;
      }) => ({
        id: c.id,
        body: c.body,
        created_at: c.created_at,
        profiles: (Array.isArray(c.profiles) ? c.profiles[0] : c.profiles) ?? undefined,
      })),
    }));
  },
  ["cached-posts-feed"],
  { tags: [CACHE_TAGS.posts], revalidate: 60 }
);

export async function getPostsForUser(userId: string, limit = 30): Promise<FeedPost[]> {
  const posts = await getCachedPostsRaw(limit);
  return posts.map(({ post_likes, ...post }) => ({
    ...post,
    liked: post_likes.some((like) => like.user_id === userId),
    like_count: post_likes.length,
  }));
}
