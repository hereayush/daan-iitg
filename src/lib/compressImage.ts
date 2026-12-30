export async function compressImage(file: File, maxSize = 1280, quality = 0.8): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  const source = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    source.close();
    return file;
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();

  let blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/webp", quality)
  );
  // Fallback to JPEG if WebP encoding isn't supported in an older browser.
  if (!blob || blob.type !== "image/webp") {
    blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
  }
  if (!blob) return file;

  const isWebp = blob.type === "image/webp";
  const ext = isWebp ? "webp" : "jpg";
  const outType = isWebp ? "image/webp" : "image/jpeg";
  // Keep original if it is already smaller than the re-encoded version.
  if (scale === 1 && blob.size >= file.size) return file;
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.${ext}`, { type: outType });
}
