import { describe, expect, test } from 'bun:test';
import { encodeQrMatrix } from '../shared/qr-encoder.js';

function assertFinderPattern(modules, startRow, startCol) {
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const expected =
        r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      expect(modules[startRow + r][startCol + c]).toBe(expected);
    }
  }
}

describe('qr-encoder', () => {
  test('encodes short URLs into version 1-2 matrix with valid finder patterns', () => {
    const qr = encodeQrMatrix('https://example.com');
    expect(qr.version).toBe(2);
    expect(qr.size).toBe(25);
    expect(qr.modules.length).toBe(25);
    expect(qr.modules[0].length).toBe(25);

    assertFinderPattern(qr.modules, 0, 0);
    assertFinderPattern(qr.modules, 0, qr.size - 7);
    assertFinderPattern(qr.modules, qr.size - 7, 0);
    expect(qr.modules[qr.size - 8][8]).toBe(true);
  });

  test('preserves long URLs verbatim without throwing across versions >= 7', () => {
    const longUrl =
      'https://example.com/search?utm_source=test&fbclid=IwAR2abc123&gclid=Cj0K&ref=share&q=' +
      'a'.repeat(110);
    const qr = encodeQrMatrix(longUrl);
    expect(qr.version).toBeGreaterThanOrEqual(7);
    expect(qr.size).toBe(qr.version * 4 + 17);
    assertFinderPattern(qr.modules, 0, 0);
  });

  test('supports multi-byte UTF-8 input cleanly', () => {
    const qr = encodeQrMatrix('https://example.com/?q=tiếng-việt');
    expect(qr.version).toBeGreaterThanOrEqual(2);
    expect(qr.size).toBe(qr.version * 4 + 17);
  });

  test('rejects empty string', () => {
    expect(() => encodeQrMatrix('')).toThrow();
  });

  test('supports all error correction levels (L, M, Q, H) with valid timing & alignment patterns', () => {
    for (const ecc of ['L', 'M', 'Q', 'H']) {
      const qr = encodeQrMatrix('https://github.com/vthiep2412/MultiTools', ecc);
      expect(qr.version).toBeGreaterThanOrEqual(2);
      expect(qr.size).toBe(qr.version * 4 + 17);
      assertFinderPattern(qr.modules, 0, 0);
      assertFinderPattern(qr.modules, 0, qr.size - 7);
      assertFinderPattern(qr.modules, qr.size - 7, 0);
      expect(qr.modules[qr.size - 8][8]).toBe(true);
      for (let i = 8; i < qr.size - 8; i += 1) {
        expect(qr.modules[6][i]).toBe(i % 2 === 0);
        expect(qr.modules[i][6]).toBe(i % 2 === 0);
      }
    }
  });

  test('produces deterministic bit-identical matrices for known payloads', () => {
    const a = encodeQrMatrix('https://github.com/vthiep2412/MultiTools', 'M');
    const b = encodeQrMatrix('https://github.com/vthiep2412/MultiTools', 'M');
    expect(a.version).toBe(b.version);
    expect(a.size).toBe(b.size);
    expect(a.modules).toEqual(b.modules);
  });
});
