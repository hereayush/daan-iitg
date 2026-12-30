import { redirect } from "next/navigation";
import PostsFeed from "./PostsFeed";
import { MessageCircle } from "lucide-react";
import PageIntro from "@/components/PageIntro";
import { getCurrentUser } from "@/lib/supabase/server";
import { getPostsForUser } from "@/lib/data-cache";

export default async function PostsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { posts: initialPosts, hasMore: initialHasMore } = await getPostsForUser(user.id);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <PageIntro
        eyebrow="Share what matters"
        title="Community Posts"
        description="Photos, updates, and moments from the DAAN community."
        icon={MessageCircle}
        tone="coral"
      />
      <PostsFeed
        initialPosts={initialPosts}
        initialHasMore={initialHasMore}
        initialUserId={user.id}
      />
    </div>
  );
}
