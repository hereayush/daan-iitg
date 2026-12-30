"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import toast from "react-hot-toast";
import { Upload, Trash2, Plus, Trophy, X, Pencil } from "lucide-react";
import type { Achievement } from "@/lib/types";
import { revalidateTags } from "@/lib/revalidateClient";
import ImageCropper from "@/components/ImageCropper";

interface Props {
  achievements: Achievement[];
  isAdmin: boolean;
}

export default function AchievementsAdmin({ achievements: initial, isAdmin }: Props) {
  const [achievements, setAchievements] = useState(initial);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Achievement | null>(null);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const supabase = createClient();

  const resetForm = () => {
    setEditing(null); setTitle(""); setCaption(""); setDescription("");
    setFile(null); setPreview(null); setCropSrc(null); setShowForm(false);
  };

  const openEdit = (achievement: Achievement) => {
    setEditing(achievement); setTitle(achievement.title); setCaption(achievement.caption || "");
    setDescription(achievement.description || ""); setFile(null); setPreview(achievement.photo_url);
    setShowForm(true);
  };

  const handleFile = (f: File) => {
    setCropSrc(URL.createObjectURL(f));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) { toast.error("Title is required."); return; }
    setLoading(true);

    let photo_url: string | null = editing?.photo_url || null;

    if (file) {
      const ext = file.name.split(".").pop();
      const path = `achievements/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("daan-media")
        .upload(path, file, { upsert: true, cacheControl: "31536000" });
      if (uploadError) {
        toast.error("Image upload failed.");
        setLoading(false);
        return;
      }
      const { data } = supabase.storage.from("daan-media").getPublicUrl(path);
      photo_url = data.publicUrl;
    }

    const { data: user } = await supabase.auth.getUser();
    const payload = { title, caption: caption || null, description: description || null, photo_url };
    const query = editing
      ? supabase.from("achievements").update(payload).eq("id", editing.id)
      : supabase.from("achievements").insert({ ...payload, created_by: user.user?.id });
    const { data, error } = await query.select().single();

    if (error) {
      toast.error("Failed to post achievement.");
    } else {
      toast.success(editing ? "Achievement updated!" : "Achievement posted!");
      setAchievements((prev) => editing ? prev.map((item) => item.id === data.id ? data : item) : [data, ...prev]);
      void revalidateTags(["achievements"]);
      const wasEditing = Boolean(editing);
      resetForm();
      if (!wasEditing) fetch("/api/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "New Achievement!", body: data.title, url: "/achievements" }) });
    }
    setLoading(false);
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin) { toast.error("Only admin can delete."); return; }
    if (!confirm("Delete this achievement?")) return;
    const { error } = await supabase.from("achievements").delete().eq("id", id);
    if (!error) {
      setAchievements((prev) => prev.filter((a) => a.id !== id));
      void revalidateTags(["achievements"]);
      toast.success("Deleted.");
    } else toast.error("Could not delete this achievement.");
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h2 className="font-fredoka font-700 text-navy text-2xl">Achievements</h2>
        <button onClick={() => { resetForm(); setShowForm(true); }} className="btn-cartoon btn-coral text-sm px-4 py-2">
          <Plus size={16} /> New Achievement
        </button>
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-navy/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="card-cartoon bg-white w-full max-w-lg p-6 relative my-4">
            <button onClick={resetForm} className="absolute top-4 right-4 text-navy/40 hover:text-navy">
              <X size={20} />
            </button>
            <h3 className="font-fredoka font-700 text-navy text-xl mb-5">{editing ? "Edit Achievement" : "Post Achievement"}</h3>
            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <div>
                <label className="font-nunito font-600 text-sm text-navy mb-1 block">Title *</label>
                <input required className="input-cartoon" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Achievement title" />
              </div>
              <div>
                <label className="font-nunito font-600 text-sm text-navy mb-1 block">Caption</label>
                <input className="input-cartoon" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Short caption" />
              </div>
              <div>
                <label className="font-nunito font-600 text-sm text-navy mb-1 block">Description</label>
                <textarea className="input-cartoon" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Full description..." />
              </div>
              <div>
                <label className="font-nunito font-600 text-sm text-navy mb-1 block">Photo</label>
                <label className="flex flex-col items-center justify-center w-full h-36 border-2 border-dashed border-navy rounded-lg cursor-pointer bg-cream hover:bg-yellow/30 transition-colors">
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="Preview" className="h-full w-full object-contain rounded-lg" />
                  ) : (
                    <div className="flex flex-col items-center">
                      <Upload size={28} className="text-navy/40 mb-2" />
                      <span className="font-nunito text-sm text-navy/50">Click to upload image</span>
                    </div>
                  )}
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                    if (e.target.files?.[0]) {
                      handleFile(e.target.files[0]);
                    }
                    e.target.value = "";
                  }} />
                </label>
              </div>
              <button type="submit" disabled={loading} className="btn-cartoon btn-coral w-full mt-2 disabled:opacity-60">
                {loading ? "Saving..." : editing ? "Save Changes" : "Post Achievement"}
              </button>
            </form>
          </div>
        </div>
      )}

      {cropSrc && (
        <ImageCropper
          imageSrc={cropSrc}
          aspect={16/9}
          maxDimension={1200}
          onCancel={() => setCropSrc(null)}
          onCropComplete={(blob) => {
            const type = blob.type || "image/jpeg";
            const ext = type === "image/webp" ? "webp" : "jpg";
            const f = new File([blob], `cropped.${ext}`, { type });
            setFile(f);
            setPreview(URL.createObjectURL(blob));
            setCropSrc(null);
          }}
        />
      )}

      {/* List */}
      <div className="flex flex-col gap-4">
        {achievements.length === 0 && (
          <div className="card-cartoon bg-white p-12 text-center">
            <Trophy size={40} className="text-navy/20 mx-auto mb-3" />
            <p className="font-nunito text-navy/50">No achievements yet. Post your first one!</p>
          </div>
        )}
        {achievements.map((a) => (
          <div key={a.id} className="card-cartoon bg-white p-4 flex items-center gap-4">
            <div className="w-16 h-16 border-2 border-navy rounded-lg overflow-hidden flex-shrink-0 bg-yellow flex items-center justify-center">
              {a.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.photo_url} alt={a.title} className="w-full h-full object-cover" />
              ) : (
                <Trophy size={24} className="text-navy/40" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-fredoka font-600 text-navy text-base truncate">{a.title}</h4>
              {a.caption && <p className="font-nunito text-sm text-coral truncate">{a.caption}</p>}
              <p className="font-nunito text-xs text-navy/40">{new Date(a.created_at).toLocaleDateString("en-IN")}</p>
            </div>
            {isAdmin && (
              <div className="flex gap-2">
                <button onClick={() => openEdit(a)} aria-label={`Edit ${a.title}`} className="btn-cartoon btn-white text-sm px-3 py-1.5 flex-shrink-0"><Pencil size={14} /></button>
                <button onClick={() => handleDelete(a.id)} aria-label={`Delete ${a.title}`} className="btn-cartoon bg-white text-red-500 border-red-400 shadow-[2px_2px_0_#ef4444] text-sm px-3 py-1.5 flex-shrink-0"><Trash2 size={14} /></button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
