const IMGBB_API_KEY = process.env.IMGBB_API_KEY;

type ImgBBResponse = {
  success: boolean;
  data?: {
    id: string;
    url: string;
    display_url: string;
    delete_url: string;
  };
  error?: {
    message: string;
  };
};

export type UploadedImage = {
  id: string;
  url: string;
  displayUrl: string;
  deleteUrl: string;
};

export async function uploadImageToImgBB(
  imageBuffer: Buffer,
  fileName = "reloop-image.webp",
): Promise<UploadedImage> {
  if (!IMGBB_API_KEY) {
    throw new Error("IMGBB_API_KEY is missing from environment variables");
  }

  const formData = new URLSearchParams();

  formData.append("image", imageBuffer.toString("base64"));
  formData.append("name", fileName);

  const response = await fetch(
    `https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`,
    {
      method: "POST",
      body: formData,
    },
  );

  const result = (await response.json()) as ImgBBResponse;

  if (!response.ok || !result.success || !result.data) {
    throw new Error(result.error?.message || "Failed to upload image to ImgBB");
  }

  return {
    id: result.data.id,
    url: result.data.url,
    displayUrl: result.data.display_url,
    deleteUrl: result.data.delete_url,
  };
}
