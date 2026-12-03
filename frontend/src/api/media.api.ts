import { apiPost } from '@/api/client';

export interface MediaUploadResult {
  url?: string;
  secure_url?: string;
  public_id?: string;
}

export const mediaApi = {
  uploadImage: async (
    base64Data: string,
    folder: string = 'pujacircle'
  ): Promise<string> => {
    const response = await apiPost<MediaUploadResult>('/media/upload', {
      file: base64Data,
      image: base64Data,
      folder,
    });

    const uploadedUrl = response?.data?.secure_url || response?.data?.url;
    if (!uploadedUrl) {
      throw new Error(response?.message || 'Could not complete the picture upload. Please try again.');
    }

    return uploadedUrl;
  },
};
