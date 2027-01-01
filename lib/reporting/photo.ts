/**
 * Report photo checks that do not trust the browser.
 *
 * The upload's declared MIME type and file name are client claims. The type is decided from the
 * file's first bytes, and the stored object name is built from server-side ids only.
 *
 * Kept dependency-free so the test suite can load it directly.
 */
export type PhotoType = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'jpg' | 'png' | 'webp' };

export const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
export const REPORT_PHOTO_BUCKET = 'report-photos';

const starts = (bytes: Uint8Array, signature: number[], offset = 0) =>
  bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

/** JPEG, PNG or WebP by signature; anything else (including SVG and HTML) is rejected. */
export function sniffPhotoType(bytes: Uint8Array): PhotoType | null {
  if (starts(bytes, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', extension: 'jpg' };
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: 'image/png', extension: 'png' };
  if (starts(bytes, [0x52, 0x49, 0x46, 0x46]) && starts(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return { mime: 'image/webp', extension: 'webp' };
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * `<company id>/<request id>.<ext>` — one folder per company, one object per report.
 * Returns null unless both ids are UUIDs, so a path can never be steered by input.
 */
export function reportPhotoPath(companyId: string, requestId: string, type: PhotoType): string | null {
  if (!UUID.test(companyId) || !UUID.test(requestId)) return null;
  return `${companyId.toLowerCase()}/${requestId.toLowerCase()}.${type.extension}`;
}
