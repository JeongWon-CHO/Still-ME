import { isDevelopmentApp } from '../auth/variant';
import { toByteArray } from 'base64-js';
import { supabase } from '../auth/supabase';
import {
  MAX_PHOTO_BYTES,
  type EntryPhoto,
  type StoredEntryPhoto,
} from './entryPhotos';

function bucket() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase.storage.from('journal-photos');
}

function photoPath(userId: string, date: string, id: string) {
  return userId + (isDevelopmentApp ? '/dev/' : '/') + date + '/' + id + '.jpg';
}

export async function uploadJournalPhoto(
  userId: string,
  date: string,
  photo: EntryPhoto,
) {
  const decoded = toByteArray(photo.base64);
  if (decoded.length > MAX_PHOTO_BYTES)
    throw new Error('Photo exceeds the storage limit');
  const bytes = new ArrayBuffer(decoded.length);
  new Uint8Array(bytes).set(decoded);
  const { error } = await bucket().upload(
    photoPath(userId, date, photo.id),
    bytes,
    {
      contentType: 'image/jpeg',
      cacheControl: '0',
      upsert: false,
    },
  );
  if (
    error &&
    !(
      'statusCode' in error &&
      (error.statusCode === '409' || error.statusCode === 'Duplicate')
    )
  ) {
    throw error;
  }
}

export async function downloadJournalPhoto(
  userId: string,
  date: string,
  photo: StoredEntryPhoto,
  signal: AbortSignal,
): Promise<EntryPhoto> {
  const { data, error } = await bucket().download(
    photoPath(userId, date, photo.id),
    {},
    { signal, cache: 'no-store' },
  );
  if (error) throw error;
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.includes(',')) {
        reject(new Error('Could not read photo'));
        return;
      }
      resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    };
    reader.readAsDataURL(data);
  });
  return { ...photo, base64 };
}

export async function removeJournalPhotos(
  userId: string,
  date: string,
  ids: string[],
) {
  if (!ids.length) return;
  const { error } = await bucket().remove(
    ids.map((id) => photoPath(userId, date, id)),
  );
  if (error) throw error;
}
