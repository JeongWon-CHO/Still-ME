import { byteLength } from 'base64-js';

export type EntryPhoto = {
  id: string;
  base64: string;
  width: number;
  height: number;
};

export type StoredEntryPhoto = Pick<EntryPhoto, 'id' | 'width' | 'height'>;

export const MAX_ENTRY_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 800 * 1024;
export const MAX_PHOTO_BASE64_LENGTH = 4 * Math.ceil(MAX_PHOTO_BYTES / 3);
export const emptyPhotos: EntryPhoto[] = [];

export function isValidPhotoData(data: string) {
  return (
    data.length > 0 &&
    data.length <= MAX_PHOTO_BASE64_LENGTH &&
    data.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(data) &&
    byteLength(data) <= MAX_PHOTO_BYTES
  );
}

export function photoSource(photo: EntryPhoto) {
  return { uri: 'data:image/jpeg;base64,' + photo.base64 };
}

export function previewRatio(photos: Pick<EntryPhoto, 'width' | 'height'>[]) {
  if (!photos.length) return 1;
  if (photos.length === 1) return photos[0].width / photos[0].height;
  if (photos.every(({ width, height }) => width < height)) return 3 / 4;
  if (photos.every(({ width, height }) => width > height)) return 4 / 3;
  return 1;
}

export function photoSummary(photos: StoredEntryPhoto[]) {
  return { photoCount: photos.length, photoRatio: previewRatio(photos) };
}
