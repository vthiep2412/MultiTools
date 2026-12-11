/**
 * Pure utilities for converting images to PNG filenames and data URLs.
 */

const KNOWN_IMAGE_EXT_RE = /\.(?:webp|avif|jpe?g|png|gif|bmp|ico|svg|tiff?|jfif|pjpeg|pjp)$/i;
const UNSAFE_FILENAME_CHARS_RE = /[<>:"/\\|?*\x00-\x1f]/g;
const BASE64_CHUNK_SIZE = 0x8000;

/**
 * Derives a Windows-safe `.png` filename from an image URL.
 */
export function buildPngFilename(srcUrl) {
  if (typeof srcUrl !== 'string' || !srcUrl.trim()) {
    return 'image.png';
  }

  let parsed;
  try {
    parsed = new URL(srcUrl.trim());
  } catch {
    return 'image.png';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return 'image.png';
  }

  const rawSegment = parsed.pathname.split('/').filter(Boolean).pop() || '';
  if (!rawSegment) {
    return 'image.png';
  }

  let decoded = rawSegment;
  try {
    decoded = decodeURIComponent(rawSegment);
  } catch {
    // Keep original segment when percent-encoding is malformed.
  }

  const stripped = decoded.replace(KNOWN_IMAGE_EXT_RE, '');
  const sanitized = stripped
    .replace(UNSAFE_FILENAME_CHARS_RE, '_')
    .replace(/[\s.]+$/g, '')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);

  let baseName = sanitized || 'image';
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(baseName)) {
    baseName = `_${baseName}`;
  }

  return `${baseName}.png`;
}

/**
 * Encodes a Uint8Array or ArrayBuffer into a base64 string without exceeding call-stack limits.
 */
export function bytesToBase64(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  if (bytes.length === 0) return '';

  const chunks = [];
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
    chunks.push(String.fromCharCode.apply(null, slice));
  }
  return btoa(chunks.join(''));
}

/**
 * Decodes a base64 string into a Uint8Array.
 */
export function base64ToBytes(base64) {
  const binary = atob(String(base64 || ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Wraps binary bytes into a base64 `data:` URL for safe MV3 download handoff.
 */
export function bytesToDataUrl(input, mimeType = 'image/png') {
  const b64 = bytesToBase64(input);
  return `data:${mimeType};base64,${b64}`;
}
