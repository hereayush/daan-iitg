export const createImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", (error) => reject(error));
    image.setAttribute("crossOrigin", "anonymous");
    image.src = url;
  });

export async function getCroppedImg(
  imageSrc: string,
  pixelCrop: { x: number; y: number; width: number; height: number },
  rotation = 0,
  maxDimension = 1200,
  quality = 0.82
): Promise<Blob | null> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return null;
  }

  canvas.width = image.width;
  canvas.height = image.height;

  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.translate(-canvas.width / 2, -canvas.height / 2);

  ctx.drawImage(image, 0, 0);

  const croppedCanvas = document.createElement("canvas");
  const croppedCtx = croppedCanvas.getContext("2d");

  if (!croppedCtx) {
    return null;
  }

  // Keep uploads sharp while resizing to fit their actual display slot.
  const scale = Math.min(1, maxDimension / Math.max(pixelCrop.width, pixelCrop.height));
  croppedCanvas.width = Math.max(1, Math.round(pixelCrop.width * scale));
  croppedCanvas.height = Math.max(1, Math.round(pixelCrop.height * scale));

  croppedCtx.drawImage(
    canvas,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    croppedCanvas.width,
    croppedCanvas.height
  );

  const webpBlob = await new Promise<Blob | null>((resolve) =>
    croppedCanvas.toBlob((file) => resolve(file), "image/webp", quality)
  );
  if (webpBlob && webpBlob.type === "image/webp") return webpBlob;

  return new Promise((resolve) => {
    croppedCanvas.toBlob((file) => resolve(file), "image/jpeg", quality);
  });
}
