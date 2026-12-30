/**
 * Re-compresses and resizes existing images in the Supabase `daan-media` bucket
 * to WebP IN-PLACE (keeps exact paths, so NO database URL updates are needed)
 * and sets a 1-year immutable Cache-Control header (`max-age=31536000`).
 *
 * Uses `sharp` (already installed via Next.js) — zero extra installs.
 *
 * Usage (PowerShell):
 *   $env:NEXT_PUBLIC_SUPABASE_URL="https://<PROJECT_REF>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="<SERVICE_ROLE_KEY>"
 *   node scripts/optimize-existing-media.mjs --dry-run   # preview savings first
 *   node scripts/optimize-existing-media.mjs             # apply optimizations
 *
 * Never commit or paste service role keys into chat or source files.
 */

import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const BUCKET = "daan-media";
const CACHE_CONTROL = "31536000";
const DRY_RUN = process.argv.includes("--dry-run");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first.");
  process.exit(1);
}

const db = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function targetForPath(filePath) {
  if (filePath.startsWith("council/")) return { maxWidth: 600, quality: 80 };
  if (filePath.startsWith("achievements/") || filePath.startsWith("events/")) {
    return { maxWidth: 1200, quality: 78 };
  }
  return { maxWidth: 1280, quality: 78 };
}

async function listAllFiles(prefix = "") {
  const files = [];
  let offset = 0;
  const limit = 1000;

  while (true) {
    const { data, error } = await db.storage.from(BUCKET).list(prefix, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`Failed to list "${prefix}": ${error.message}`);
    if (!data || data.length === 0) break;

    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        files.push(...(await listAllFiles(fullPath)));
      } else {
        const mime = item.metadata?.mimetype || "";
        if (mime.startsWith("image/") && mime !== "image/gif" && mime !== "image/svg+xml") {
          files.push({
            path: fullPath,
            size: Number(item.metadata?.size || 0),
            mime,
          });
        }
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return files;
}

function fmtKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function main() {
  const files = await listAllFiles();
  console.log(
    `Found ${files.length} image(s) in "${BUCKET}"${DRY_RUN ? " (DRY RUN — no files will be modified)" : ""}.`
  );

  let totalBefore = 0;
  let totalAfter = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (const file of files) {
    try {
      const { data: blob, error: dlErr } = await db.storage.from(BUCKET).download(file.path);
      if (dlErr || !blob) throw new Error(dlErr?.message || "Empty download");

      const original = Buffer.from(await blob.arrayBuffer());
      const { maxWidth, quality } = targetForPath(file.path);

      const optimized = await sharp(original)
        .rotate() // Respect EXIF orientation
        .resize({ width: maxWidth, height: maxWidth, fit: "inside", withoutEnlargement: true })
        .webp({ quality, effort: 4 })
        .toBuffer();

      totalBefore += original.length;

      // Keep original if already WebP and smaller (still update cacheControl when not dry-run).
      const useOptimized = optimized.length < original.length;
      const output = useOptimized ? optimized : original;
      const outputType = useOptimized ? "image/webp" : file.mime;
      totalAfter += output.length;

      const pct = original.length
        ? (((original.length - output.length) / original.length) * 100).toFixed(0)
        : "0";

      if (!useOptimized && file.mime === "image/webp") {
        skipped++;
        console.log(`[skip] ${file.path} already compact (${fmtKB(original.length)})`);
        continue;
      }

      if (DRY_RUN) {
        updated++;
        console.log(
          `[dry]  ${file.path}: ${fmtKB(original.length)} -> ${fmtKB(output.length)} (-${pct}%)`
        );
        continue;
      }

      const { error: ulErr } = await db.storage.from(BUCKET).upload(file.path, output, {
        contentType: outputType,
        cacheControl: CACHE_CONTROL,
        upsert: true,
      });
      if (ulErr) throw new Error(ulErr.message);

      updated++;
      console.log(
        `[done] ${file.path}: ${fmtKB(original.length)} -> ${fmtKB(output.length)} (-${pct}%)`
      );
    } catch (err) {
      failed++;
      console.error(`[fail] ${file.path}:`, err instanceof Error ? err.message : err);
    }
  }

  const savedMB = ((totalBefore - totalAfter) / (1024 * 1024)).toFixed(2);
  console.log(
    `\nSummary: ${(totalBefore / (1024 * 1024)).toFixed(2)} MB -> ${(
      totalAfter /
      (1024 * 1024)
    ).toFixed(2)} MB (saved ${savedMB} MB)`
  );
  console.log(`Updated: ${updated}, Skipped: ${skipped}, Failed: ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Optimization failed:", err);
  process.exit(1);
});
