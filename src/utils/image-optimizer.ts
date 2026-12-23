import sharp from "sharp";

type ImageOptimizationOptions = {
  width?: number;
  height?: number;
  quality?: number;
};

export async function optimizeImage(
  imageBuffer: Buffer,
  options: ImageOptimizationOptions = {},
): Promise<Buffer> {
  const { width = 1200, height = 1200, quality = 78 } = options;

  return sharp(imageBuffer)
    .rotate()
    .resize({
      width,
      height,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({
      quality,
      effort: 4,
    })
    .toBuffer();
}
