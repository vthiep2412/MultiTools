import { describe, expect, test } from 'bun:test';
import {
  base64ToBytes,
  buildPngFilename,
  bytesToBase64,
  bytesToDataUrl
} from '../shared/image-export-utils.js';

describe('buildPngFilename', () => {
  test('converts webp, avif, and jpg filenames to .png cleanly', () => {
    expect(buildPngFilename('https://example.com/media/photo.webp?size=large#top')).toBe('photo.png');
    expect(buildPngFilename('https://cdn.example.com/assets/hero.banner.avif')).toBe('hero.banner.png');
    expect(buildPngFilename('https://example.com/pics/avatar.JPEG')).toBe('avatar.png');
  });

  test('sanitizes Windows-forbidden filename characters and edge inputs', () => {
    expect(buildPngFilename('https://example.com/img/bad%3Aname%2A%3F.webp')).toBe('bad_name__.png');
    expect(buildPngFilename('https://example.com/no-ext')).toBe('no-ext.png');
    expect(buildPngFilename('https://example.com/')).toBe('image.png');
    expect(buildPngFilename('blob:https://example.com/1234-5678')).toBe('image.png');
    expect(buildPngFilename('data:image/webp;base64,AAAA')).toBe('image.png');
    expect(buildPngFilename('')).toBe('image.png');
    expect(buildPngFilename('https://example.com/CON.webp')).toBe('_CON.png');
    expect(buildPngFilename('https://example.com/nul.backup.webp')).toBe('_nul.backup.png');
  });
});

describe('base64 and data URL helpers', () => {
  test('round-trips binary payloads without corruption', () => {
    const sample = new Uint8Array([0, 1, 127, 128, 255, 65, 66, 67]);
    const encoded = bytesToBase64(sample);
    expect(base64ToBytes(encoded)).toEqual(sample);
    expect(bytesToDataUrl(sample, 'image/png')).toBe(`data:image/png;base64,${encoded}`);
  });

  test('handles larger buffers cleanly across chunks', () => {
    const size = 90000;
    const large = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) {
      large[i] = i % 256;
    }
    const encoded = bytesToBase64(large);
    expect(base64ToBytes(encoded)).toEqual(large);
  });
});
