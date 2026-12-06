export const REPO_RELEASES_URL = 'https://github.com/vthiep2412/MultiTools/releases';
export const RELEASES_LATEST_URL = `${REPO_RELEASES_URL}/latest`;
export const RELEASE_ASSET_FILENAME = 'Multitools.crx';
export const RELEASE_ZIP_FILENAME = 'Multitools.zip';
export const UPDATE_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000;
export const UPDATE_CHECK_ALARM = 'extension-update-check';

const RELEASE_TAG_PATH_RE = /^\/vthiep2412\/MultiTools\/releases\/tag\/([^/?#]+)\/?$/i;
const RELEASES_INDEX_PATH_RE = /^\/vthiep2412\/MultiTools\/releases\/?$/i;
const VERSION_SEGMENT_RE = /^\d+(?:\.\d+){0,3}$/;

/**
 * Normalizes a release tag or version string (e.g. "v1.0.1") to a numeric dotted version.
 */
export function normalizeVersionTag(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^v/i, '');
  if (!VERSION_SEGMENT_RE.test(trimmed)) return null;
  const parts = trimmed.split('.').map(Number);
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 65535)) {
    return null;
  }
  return parts.join('.');
}

/**
 * Compares two version strings numerically. Returns 1 if a > b, -1 if a < b, 0 if equal, or null if invalid.
 */
export function compareVersions(a, b) {
  const normA = normalizeVersionTag(a);
  const normB = normalizeVersionTag(b);
  if (!normA || !normB) return null;

  const partsA = normA.split('.').map(Number);
  const partsB = normB.split('.').map(Number);
  const len = Math.max(partsA.length, partsB.length, 4);

  for (let i = 0; i < len; i += 1) {
    const valA = partsA[i] || 0;
    const valB = partsB[i] || 0;
    if (valA > valB) return 1;
    if (valA < valB) return -1;
  }
  return 0;
}

/**
 * Builds the direct release asset download URL for a specific tag and asset filename.
 */
export function buildReleaseAssetUrl(tagName, filename) {
  return `${REPO_RELEASES_URL}/download/${encodeURIComponent(tagName)}/${encodeURIComponent(filename)}`;
}

/**
 * Extracts release tag information from the final URL returned by GitHub's /releases/latest redirect.
 */
export function parseReleaseTagFromUrl(finalUrl) {
  let parsed;
  try {
    parsed = new URL(finalUrl);
  } catch {
    return { noReleases: false, tagName: null, version: null };
  }

  if (parsed.hostname.toLowerCase() !== 'github.com') {
    return { noReleases: false, tagName: null, version: null };
  }

  if (RELEASES_INDEX_PATH_RE.test(parsed.pathname)) {
    return { noReleases: true, tagName: null, version: null };
  }

  const match = parsed.pathname.match(RELEASE_TAG_PATH_RE);
  if (!match) {
    return { noReleases: false, tagName: null, version: null };
  }

  let tagName;
  try {
    tagName = decodeURIComponent(match[1]);
  } catch {
    tagName = match[1];
  }
  return {
    noReleases: false,
    tagName,
    version: normalizeVersionTag(tagName)
  };
}

/**
 * Checks GitHub Releases without using the rate-limited REST API by inspecting the /releases/latest redirect.
 */
export async function fetchLatestReleaseInfo({
  currentVersion,
  fetchImpl = fetch,
  timeoutMs = 12000
} = {}) {
  const normalizedCurrent = normalizeVersionTag(currentVersion);
  if (!normalizedCurrent) {
    throw new Error('Invalid current extension version.');
  }

  const checkedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response = await fetchImpl(RELEASES_LATEST_URL, {
      method: 'HEAD',
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal
    });

    if (response.status === 405 || response.status === 501) {
      response = await fetchImpl(RELEASES_LATEST_URL, {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store',
        signal: controller.signal
      });
    }

    if (response.body && typeof response.body.cancel === 'function') {
      response.body.cancel().catch(() => {});
    }

    if (!response.ok) {
      throw new Error(`Release check returned HTTP ${response.status}.`);
    }

    const parsed = parseReleaseTagFromUrl(response.url);
    if (parsed.noReleases) {
      return {
        status: 'no-releases',
        currentVersion: normalizedCurrent,
        latestVersion: null,
        tagName: null,
        updateAvailable: false,
        releaseUrl: REPO_RELEASES_URL,
        downloadUrl: null,
        crxUrl: null,
        zipUrl: null,
        checkedAt,
        error: null
      };
    }

    if (!parsed.version || !parsed.tagName) {
      throw new Error('Could not determine latest release version.');
    }

    const cmp = compareVersions(parsed.version, normalizedCurrent);
    if (cmp === null) {
      throw new Error('Could not compare release version.');
    }

    const updateAvailable = cmp > 0;
    const crxUrl = buildReleaseAssetUrl(parsed.tagName, RELEASE_ASSET_FILENAME);
    const zipUrl = buildReleaseAssetUrl(parsed.tagName, RELEASE_ZIP_FILENAME);
    return {
      status: updateAvailable ? 'update-available' : 'up-to-date',
      currentVersion: normalizedCurrent,
      latestVersion: parsed.version,
      tagName: parsed.tagName,
      updateAvailable,
      releaseUrl: `${REPO_RELEASES_URL}/tag/${encodeURIComponent(parsed.tagName)}`,
      downloadUrl: crxUrl,
      crxUrl,
      zipUrl,
      checkedAt,
      error: null
    };
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Update check timed out.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
