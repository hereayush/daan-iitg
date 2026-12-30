"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, ImagePlus, Loader2, MessageCircle, Send, Share2, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { compressImage } from "@/lib/compressImage";
import type { FeedPost } from "@/lib/data-cache";

type Post = FeedPost;

function PhotoCarousel({ media, priority = false }: { media: Post["post_media"]; priority?: boolean }) {
  const [active, setActive] = useState(0);
  const [startX, setStartX] = useState<number | null>(null);
  const move = (direction: number) => setActive((index) => (index + direction + media.length) % media.length);
  useEffect(() => {
    if (media.length < 2) return;
    const nextUrl = media[(active + 1) % media.length]?.url;
    if (nextUrl) {
      const preload = new Image();
      preload.src = nextUrl;
    }
  }, [active, media]);
  if (!media.length) return null;
  return (
    <div
      className="relative overflow-hidden bg-navy/10"
      onTouchStart={(event) => setStartX(event.touches[0].clientX)}
      onTouchEnd={(event) => {
        if (startX === null) return;
        const delta = event.changedTouches[0].clientX - startX;
        if (Math.abs(delta) > 40) move(delta > 0 ? -1 : 1);
        setStartX(null);
      }}
    >
      <img
        src={media[active].url}
        alt={`Community post photo ${active + 1}`}
        loading={priority && active === 0 ? "eager" : "lazy"}
        fetchPriority={priority && active === 0 ? "high" : "auto"}
        decoding="async"
        className="max-h-[70vh] w-full object-contain"
      />
      {media.length > 1 && (
        <>
          <button aria-label="Previous photo" onClick={() => move(-1)} className="absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-navy/75 text-white">
            <ChevronLeft size={22} />
          </button>
          <button aria-label="Next photo" onClick={() => move(1)} className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-navy/75 text-white">
            <ChevronRight size={22} />
          </button>
          <span className="absolute right-3 top-3 rounded-full bg-navy/75 px-2 py-1 font-nunito text-xs font-bold text-white">
            {active + 1}/{media.length}
          </span>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
            {media.map((item, index) => (
              <button
                key={item.id}
                aria-label={`Show photo ${index + 1}`}
                onClick={() => setActive(index)}
                className={`h-2 w-2 rounded-full ${index === active ? "bg-white" : "bg-white/55"}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

interface Props {
  initialPosts: Post[];
  initialHasMore: boolean;
  initialUserId: string;
}

export default function PostsFeed({ initialPosts, initialHasMore, initialUserId }: Props) {
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [caption, setCaption] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [posting, setPosting] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [comment, setComment] = useState<Record<string, string>>({});
  const [currentUserId, setCurrentUserId] = useState(initialUserId);
  const [liking, setLiking] = useState<string | null>(null);
  const [commenting, setCommenting] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = async () => {
    const response = await fetch("/api/posts");
    const data = await response.json();
    if (response.ok) {
      setPosts(data.posts);
      setHasMore(Boolean(data.hasMore));
      setCurrentUserId(data.currentUserId);
    } else {
      toast.error(data.error || "Could not load posts.");
    }
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/posts?offset=${posts.length}`);
      const data = await response.json();
      if (!response.ok) {
        toast.error(data.error || "Could not load more posts.");
        return;
      }
      setPosts((items) => {
        const seen = new Set(items.map((item) => item.id));
        const next = (data.posts as Post[]).filter((item) => !seen.has(item.id));
        return [...items, ...next];
      });
      setHasMore(Boolean(data.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  const createPost = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!caption.trim() && !photos.length) return toast.error("Add a caption or at least one photo.");
    setPosting(true);
    const form = new FormData();
    form.append("caption", caption);
    photos.forEach((photo) => form.append("photos", photo));
    const response = await fetch("/api/posts", { method: "POST", body: form });
    const data = await response.json();
    setPosting(false);
    if (!response.ok) return toast.error(data.error || "Could not publish post.");
    setCaption("");
    setPhotos([]);
    toast.success("Post shared!");
    if (data.post) {
      setPosts((items) => [data.post as Post, ...items]);
    } else {
      await load();
    }
  };

  const like = async (id: string) => {
    if (liking === id) return;
    setLiking(id);
    // Optimistically flip the like state so clicks feel instant.
    setPosts((items) =>
      items.map((post) =>
        post.id === id
          ? { ...post, liked: !post.liked, like_count: post.like_count + (post.liked ? -1 : 1) }
          : post
      )
    );
    const response = await fetch(`/api/posts/${id}/like`, { method: "POST" });
    const data = await response.json().catch(() => ({}));
    setLiking(null);
    if (!response.ok) {
      // Revert optimistic update on failure.
      setPosts((items) =>
        items.map((post) =>
          post.id === id
            ? { ...post, liked: !post.liked, like_count: post.like_count + (post.liked ? -1 : 1) }
            : post
        )
      );
      return toast.error(data.error || "Could not update like.");
    }
  };

  const addComment = async (id: string) => {
    const body = comment[id]?.trim();
    if (!body) return;
    setCommenting(id);
    const response = await fetch(`/api/posts/${id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    });
    const data = await response.json();
    setCommenting(null);
    if (!response.ok) return toast.error(data.error || "Could not comment.");
    setComment((all) => ({ ...all, [id]: "" }));
    if (data.comment) {
      setPosts((items) =>
        items.map((post) =>
          post.id === id
            ? {
                ...post,
                comment_count: post.comment_count + 1,
                comments: [...post.comments, data.comment].slice(-3),
              }
            : post
        )
      );
    } else {
      await load();
    }
  };

  const deletePost = async (id: string) => {
    if (!confirm("Delete this post and all its comments?")) return;
    setDeleting(id);
    const response = await fetch(`/api/posts?id=${id}`, { method: "DELETE" });
    const data = await response.json();
    setDeleting(null);
    if (!response.ok) return toast.error(data.error || "Could not delete post.");
    setPosts((items) => items.filter((post) => post.id !== id));
    toast.success("Post deleted.");
  };

  const share = async (id: string) => {
    const url = `${window.location.origin}/posts#${id}`;
    if (navigator.share) await navigator.share({ title: "DAAN IITG community post", url });
    else {
      await navigator.clipboard.writeText(url);
      toast.success("Post link copied.");
    }
  };

  const selectPhotos = async (files: FileList | null) => {
    const selected = Array.from(files || []).slice(0, 10);
    setCompressing(true);
    try {
      const compressed = await Promise.all(selected.map((file) => compressImage(file)));
      setPhotos(compressed);
    } catch {
      toast.error("Could not prepare one or more photos.");
    } finally {
      setCompressing(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={createPost} className="card-cartoon bg-white p-5">
        <textarea
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          className="input-cartoon"
          rows={3}
          maxLength={2000}
          placeholder="Share an update with the community…"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="btn-cartoon btn-white cursor-pointer text-sm">
            <ImagePlus size={16} /> {compressing ? "Optimizing photos…" : `Add photos (${photos.length}/10)`}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(event) => void selectPhotos(event.target.files)} />
          </label>
          <button disabled={posting || compressing} className="btn-cartoon btn-coral text-sm disabled:opacity-60">
            {posting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} {posting ? "Posting…" : "Post"}
          </button>
        </div>
        {photos.length > 0 && <p className="mt-3 text-xs text-navy/60">{photos.map((photo) => photo.name).join(", ")}</p>}
      </form>
      {posts.map((post, postIndex) => (
        <article id={post.id} key={post.id} className="card-cartoon cv-card overflow-hidden bg-white">
          <div className="flex items-center gap-3 p-5">
            <div className="grid h-10 w-10 place-items-center rounded-full border-2 border-navy bg-yellow font-fredoka font-bold">
              {post.author?.full_name?.[0] || "D"}
            </div>
            <div>
              <p className="font-fredoka font-semibold text-navy">{post.author?.full_name || "DAAN Member"}</p>
              <p className="text-xs text-navy/50">{new Date(post.created_at).toLocaleString("en-IN")}</p>
            </div>
            {post.user_id === currentUserId && (
              <button disabled={deleting === post.id} onClick={() => void deletePost(post.id)} className="ml-auto text-red-500 disabled:opacity-60">
                {deleting === post.id ? <Loader2 size={18} className="animate-spin" /> : <Trash2 size={18} />}
              </button>
            )}
          </div>
          {post.caption && <p className="px-5 pb-4 font-nunito text-navy">{post.caption}</p>}
          <PhotoCarousel media={post.post_media} priority={postIndex === 0} />
          <div className="flex gap-4 p-4">
            <button
              disabled={liking === post.id}
              onClick={() => void like(post.id)}
              className={`flex items-center gap-1 font-fredoka text-sm disabled:opacity-60 ${post.liked ? "text-coral" : "text-navy"}`}
            >
              <Heart size={19} fill={post.liked ? "currentColor" : "none"} /> {post.like_count}
            </button>
            <span className="flex items-center gap-1 font-fredoka text-sm text-navy">
              <MessageCircle size={19} /> {post.comment_count}
            </span>
            <button onClick={() => void share(post.id)} className="ml-auto text-navy">
              <Share2 size={19} />
            </button>
          </div>
          <div className="border-t border-navy/10 px-5 py-4">
            {post.comments.slice(-3).map((item) => (
              <p key={item.id} className="mb-2 text-sm text-navy">
                <strong>{item.profiles?.full_name || "Member"}</strong> {item.body}
              </p>
            ))}
            <div className="flex gap-2">
              <input
                disabled={commenting === post.id}
                value={comment[post.id] || ""}
                onChange={(event) => setComment((all) => ({ ...all, [post.id]: event.target.value }))}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void addComment(post.id);
                }}
                className="input-cartoon py-2 text-sm"
                placeholder="Add a comment…"
              />
              <button disabled={commenting === post.id} onClick={() => void addComment(post.id)} className="btn-cartoon btn-yellow px-3 disabled:opacity-60">
                {commenting === post.id ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              </button>
            </div>
          </div>
        </article>
      ))}
      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="btn-cartoon btn-yellow px-6 py-2.5 text-sm disabled:opacity-60"
          >
            {loadingMore ? <Loader2 size={16} className="animate-spin" /> : null}
            {loadingMore ? "Loading…" : "Load more posts"}
          </button>
        </div>
      )}
      {!posts.length && <div className="card-cartoon bg-white p-12 text-center text-navy/60">Be the first to share a post.</div>}
    </div>
  );
}
