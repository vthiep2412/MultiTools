/**
 * Punycode (RFC 3492) decoder and Unicode/Bidi domain spoofing inspector.
 */

const BASE = 36;
const TMIN = 1;
const TMAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

const BIDI_CONTROL_REGEX = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const RTL_SCRIPT_REGEX = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const NON_ASCII_REGEX = /[^\x00-\x7F]/;

function adapt(delta, numPoints, firstTime) {
  let d = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  d += Math.floor(d / numPoints);
  let k = 0;
  while (d > ((BASE - TMIN) * TMAX) >> 1) {
    d = Math.floor(d / (BASE - TMIN));
    k += BASE;
  }
  return Math.floor(k + ((BASE - TMIN + 1) * d) / (d + SKEW));
}

function decodeDigit(codePoint) {
  if (codePoint >= 0x30 && codePoint <= 0x39) return codePoint - 0x30 + 26;
  if (codePoint >= 0x41 && codePoint <= 0x5a) return codePoint - 0x41;
  if (codePoint >= 0x61 && codePoint <= 0x7a) return codePoint - 0x61;
  return BASE;
}

export function decodePunycodeLabel(label) {
  if (!label || !label.toLowerCase().startsWith('xn--')) {
    return label;
  }

  const encoded = label.slice(4);
  const output = [];
  let n = INITIAL_N;
  let i = 0;
  let bias = INITIAL_BIAS;

  const basicEnd = encoded.lastIndexOf('-');
  if (basicEnd >= 0) {
    for (let j = 0; j < basicEnd; j += 1) {
      const code = encoded.charCodeAt(j);
      if (code >= 0x80) return label;
      output.push(code);
    }
  }

  let index = basicEnd >= 0 ? basicEnd + 1 : 0;
  while (index < encoded.length) {
    const oldi = i;
    let w = 1;
    let k = BASE;

    while (true) {
      if (index >= encoded.length) return label;
      const digit = decodeDigit(encoded.charCodeAt(index));
      index += 1;
      if (digit >= BASE) return label;

      i += digit * w;
      const t = k <= bias ? TMIN : k >= bias + TMAX ? TMAX : k - bias;
      if (digit < t) break;

      w *= BASE - t;
      k += BASE;
    }

    const outLen = output.length + 1;
    bias = adapt(i - oldi, outLen, oldi === 0);
    n += Math.floor(i / outLen);
    i %= outLen;

    if (n > 0x10ffff) return label;
    output.splice(i, 0, n);
    i += 1;
  }

  try {
    return String.fromCodePoint(...output);
  } catch {
    return label;
  }
}

export function decodePunycodeHostname(hostname) {
  return hostname
    .split('.')
    .map((label) => decodePunycodeLabel(label))
    .join('.');
}

function safeDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function stripBidiControls(text) {
  return text.replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
}

/**
 * Inspects an http/https URL for Punycode (xn--), non-ASCII hostnames, or RTL/Bidi spoofing.
 */
export function inspectUrlDomain(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { suspicious: false, currentDomain: '', actualDomain: '', reasons: [] };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { suspicious: false, currentDomain: '', actualDomain: '', reasons: [] };
  }

  const actualDomain = parsed.hostname.toLowerCase();
  const decodedHost = decodePunycodeHostname(actualDomain);
  const decodedUrlText = safeDecodeURIComponent(rawUrl);

  const reasons = [];
  if (actualDomain.split('.').some((label) => label.startsWith('xn--'))) {
    reasons.push('Punycode (IDN) domain');
  }
  if (NON_ASCII_REGEX.test(actualDomain) || NON_ASCII_REGEX.test(decodedHost)) {
    reasons.push('Non-ASCII Unicode characters in domain');
  }
  if (BIDI_CONTROL_REGEX.test(decodedUrlText) || RTL_SCRIPT_REGEX.test(decodedHost)) {
    reasons.push('Right-to-left or bidirectional Unicode detected');
  }

  return {
    suspicious: reasons.length > 0,
    currentDomain: stripBidiControls(decodedHost),
    actualDomain,
    reasons
  };
}
