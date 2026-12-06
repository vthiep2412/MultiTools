import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(import.meta.dir, '..');
const DEFAULT_PEM_PATH = path.resolve(ROOT_DIR, '..', 'multitools.pem');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const ZIP_PATH = path.join(DIST_DIR, 'Multitools.zip');
const CRX_PATH = path.join(DIST_DIR, 'Multitools.crx');

const RUNTIME_FILES = ['manifest.json', 'background.js'];
const RUNTIME_DIRS = [
  'content',
  'icons',
  'offscreen',
  'popup',
  'protection',
  'settings',
  'shared'
];

function encodeVarint(value) {
  const bytes = [];
  let v = value >>> 0;
  while (v >= 0x80) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return Buffer.from(bytes);
}

function encodeLengthDelimitedField(fieldNumber, payload) {
  const tag = encodeVarint((fieldNumber << 3) | 2);
  const len = encodeVarint(payload.length);
  return Buffer.concat([tag, len, payload]);
}

export function deriveExtensionId(spkiDer) {
  const digest = crypto.createHash('sha256').update(spkiDer).digest().subarray(0, 16);
  return Array.from(digest)
    .map((b) => String.fromCharCode(97 + (b >> 4)) + String.fromCharCode(97 + (b & 15)))
    .join('');
}

export function buildCrx3Buffer(zipBuffer, privateKeyPem) {
  const privateKeyObj = crypto.createPrivateKey(privateKeyPem);
  const publicKeyDer = crypto
    .createPublicKey(privateKeyObj)
    .export({ type: 'spki', format: 'der' });

  const crxId = crypto.createHash('sha256').update(publicKeyDer).digest().subarray(0, 16);
  const signedData = encodeLengthDelimitedField(1, crxId);

  const prefix = Buffer.from('CRX3 SignedData\x00', 'ascii');
  const signedLen = Buffer.alloc(4);
  signedLen.writeUInt32LE(signedData.length, 0);

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(prefix);
  signer.update(signedLen);
  signer.update(signedData);
  signer.update(zipBuffer);
  const signature = signer.sign(privateKeyObj);

  const proof = Buffer.concat([
    encodeLengthDelimitedField(1, publicKeyDer),
    encodeLengthDelimitedField(2, signature)
  ]);

  const header = Buffer.concat([
    encodeLengthDelimitedField(2, proof),
    encodeLengthDelimitedField(10000, signedData)
  ]);

  const magic = Buffer.from('Cr24', 'ascii');
  const version = Buffer.alloc(4);
  version.writeUInt32LE(3, 0);
  const headerSize = Buffer.alloc(4);
  headerSize.writeUInt32LE(header.length, 0);

  return {
    crxBuffer: Buffer.concat([magic, version, headerSize, header, zipBuffer]),
    publicKeyDer,
    extensionId: deriveExtensionId(publicKeyDer)
  };
}

function parseArgs(argv) {
  const idx = argv.indexOf('--key');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  if (process.env.MULTITOOLS_PEM_PATH) {
    return path.resolve(process.env.MULTITOOLS_PEM_PATH);
  }
  return DEFAULT_PEM_PATH;
}

function main() {
  const pemPath = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(pemPath)) {
    throw new Error(`Signing key not found: ${pemPath}`);
  }

  const normalizedPem = path.resolve(pemPath);
  const packedRoots = [...RUNTIME_FILES, ...RUNTIME_DIRS].map((entry) => path.resolve(ROOT_DIR, entry));
  const isInsidePackedRoot = packedRoots.some((root) => {
    const rel = path.relative(root, normalizedPem);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  });
  if (isInsidePackedRoot) {
    throw new Error(`Signing key must be stored outside packaged runtime directories: ${pemPath}`);
  }

  const privateKeyPem = fs.readFileSync(pemPath, 'utf8');
  const publicKeyDer = crypto
    .createPublicKey(crypto.createPrivateKey(privateKeyPem))
    .export({ type: 'spki', format: 'der' });

  const manifestPath = path.join(ROOT_DIR, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const expectedKeyBase64 = publicKeyDer.toString('base64');
  if (manifest.key && manifest.key !== expectedKeyBase64) {
    throw new Error('manifest.json "key" does not match the provided .pem signing key.');
  }

  fs.mkdirSync(DIST_DIR, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(DIST_DIR, '.pack-'));
  const tempZipPath = path.join(tempDir, 'Multitools.zip');
  const entries = [...RUNTIME_FILES, ...RUNTIME_DIRS];
  try {
    if (process.platform === 'win32') {
      execFileSync('tar.exe', ['--format=zip', '-cf', tempZipPath, ...entries], {
        cwd: ROOT_DIR,
        stdio: 'inherit'
      });
    } else {
      execFileSync('zip', ['-r', '-q', tempZipPath, ...entries], {
        cwd: ROOT_DIR,
        stdio: 'inherit'
      });
    }
    fs.renameSync(tempZipPath, ZIP_PATH);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  const zipBuffer = fs.readFileSync(ZIP_PATH);
  const { crxBuffer, extensionId } = buildCrx3Buffer(zipBuffer, privateKeyPem);
  fs.writeFileSync(CRX_PATH, crxBuffer);

  console.log(`Packed v${manifest.version}`);
  console.log(`Extension ID: ${extensionId}`);
  console.log(`ZIP: ${ZIP_PATH} (${zipBuffer.length} bytes)`);
  console.log(`CRX: ${CRX_PATH} (${crxBuffer.length} bytes)`);
}

if (import.meta.main) {
  main();
}
