/**
 * Offline ISO/IEC 18004 byte-mode QR Code matrix generator and SVG renderer.
 * Standard QR lookup tables and algorithm adapted cleanly with zero dependencies.
 */

const ECC_LEVELS = {
  L: { ordinal: 0, formatBits: 1 },
  M: { ordinal: 1, formatBits: 0 },
  Q: { ordinal: 2, formatBits: 3 },
  H: { ordinal: 3, formatBits: 2 }
};

const ECC_CODEWORDS_PER_BLOCK = [
  [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
];

const NUM_ERROR_CORRECTION_BLOCKS = [
  [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
];

function appendBits(val, len, bits) {
  for (let i = len - 1; i >= 0; i -= 1) {
    bits.push((val >>> i) & 1);
  }
}

function getBit(value, index) {
  return ((value >>> index) & 1) !== 0;
}

function getNumRawDataModules(ver) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) {
      result -= 36;
    }
  }
  return result;
}

function getNumDataCodewords(ver, ecc) {
  return (
    Math.floor(getNumRawDataModules(ver) / 8) -
    ECC_CODEWORDS_PER_BLOCK[ecc.ordinal][ver] *
      NUM_ERROR_CORRECTION_BLOCKS[ecc.ordinal][ver]
  );
}

function getCharCountBits(ver) {
  if (ver <= 9) return 8;
  return 16;
}

function getAlignmentPositions(ver, size) {
  if (ver === 1) return [];
  const numAlign = Math.floor(ver / 7) + 2;
  const step = Math.floor((ver * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const positions = [6];
  for (let pos = size - 7; positions.length < numAlign; pos -= step) {
    positions.splice(1, 0, pos);
  }
  return positions;
}

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let val = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = val;
    GF_EXP[i + 255] = val;
    GF_LOG[val] = i;
    val <<= 1;
    if (val & 0x100) {
      val ^= 0x11d;
    }
  }
  GF_EXP[510] = GF_EXP[0];
  GF_EXP[511] = GF_EXP[1];
})();

function gfMultiply(x, y) {
  if (x === 0 || y === 0) return 0;
  return GF_EXP[GF_LOG[x] + GF_LOG[y]];
}

function computeRsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < result.length; j += 1) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) {
        result[j] ^= result[j + 1];
      }
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function computeRsRemainder(data, divisor) {
  const len = divisor.length;
  const result = new Uint8Array(len);
  for (const b of data) {
    const factor = b ^ result[0];
    for (let i = 0; i < len - 1; i += 1) {
      result[i] = result[i + 1] ^ gfMultiply(divisor[i], factor);
    }
    result[len - 1] = gfMultiply(divisor[len - 1], factor);
  }
  return Array.from(result);
}

function addEccAndInterleave(dataBytes, ver, ecc) {
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecc.ordinal][ver];
  const blockEccLen = ECC_CODEWORDS_PER_BLOCK[ecc.ordinal][ver];
  const rawCodewords = Math.floor(getNumRawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);

  const blocks = [];
  const rsDiv = computeRsDivisor(blockEccLen);
  for (let i = 0, offset = 0; i < numBlocks; i += 1) {
    const dataLen = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
    const dat = dataBytes.slice(offset, offset + dataLen);
    offset += dataLen;
    const eccBytes = computeRsRemainder(dat, rsDiv);
    if (i < numShortBlocks) {
      dat.push(0);
    }
    blocks.push(dat.concat(eccBytes));
  }

  const out = [];
  for (let i = 0; i < blocks[0].length; i += 1) {
    for (let j = 0; j < blocks.length; j += 1) {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) {
        out.push(blocks[j][i]);
      }
    }
  }
  return out;
}

function getMaskInvert(mask, x, y) {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    case 7:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function finderPenaltyAddHistory(runLength, history, size) {
  if (history[0] === 0) {
    runLength += size;
  }
  history[6] = history[5];
  history[5] = history[4];
  history[4] = history[3];
  history[3] = history[2];
  history[2] = history[1];
  history[1] = history[0];
  history[0] = runLength;
}

function finderPenaltyCountPatterns(history) {
  const n = history[1];
  const core =
    n > 0 &&
    history[2] === n &&
    history[3] === n * 3 &&
    history[4] === n &&
    history[5] === n;
  return (
    (core && history[0] >= n * 4 && history[6] >= n ? 1 : 0) +
    (core && history[6] >= n * 4 && history[0] >= n ? 1 : 0)
  );
}

function computePenaltyScore(modules, size) {
  let result = 0;

  for (let y = 0; y < size; y += 1) {
    let runColor = false;
    let runX = 0;
    const history = [0, 0, 0, 0, 0, 0, 0];
    for (let x = 0; x < size; x += 1) {
      if (modules[y][x] === runColor) {
        runX += 1;
        if (runX === 5) result += 3;
        else if (runX > 5) result += 1;
      } else {
        finderPenaltyAddHistory(runX, history, size);
        if (!runColor) {
          result += finderPenaltyCountPatterns(history) * 40;
        }
        runColor = modules[y][x];
        runX = 1;
      }
    }
    if (runColor) {
      finderPenaltyAddHistory(runX, history, size);
      runX = 0;
    }
    finderPenaltyAddHistory(runX + size, history, size);
    result += finderPenaltyCountPatterns(history) * 40;
  }

  for (let x = 0; x < size; x += 1) {
    let runColor = false;
    let runY = 0;
    const history = [0, 0, 0, 0, 0, 0, 0];
    for (let y = 0; y < size; y += 1) {
      if (modules[y][x] === runColor) {
        runY += 1;
        if (runY === 5) result += 3;
        else if (runY > 5) result += 1;
      } else {
        finderPenaltyAddHistory(runY, history, size);
        if (!runColor) {
          result += finderPenaltyCountPatterns(history) * 40;
        }
        runColor = modules[y][x];
        runY = 1;
      }
    }
    if (runColor) {
      finderPenaltyAddHistory(runY, history, size);
      runY = 0;
    }
    finderPenaltyAddHistory(runY + size, history, size);
    result += finderPenaltyCountPatterns(history) * 40;
  }

  let dark = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (modules[y][x]) dark += 1;
      if (y < size - 1 && x < size - 1) {
        const c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) {
          result += 3;
        }
      }
    }
  }

  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  return result + k * 10;
}

/**
 * Encodes a UTF-8 string into an ISO/IEC 18004 QR Code matrix.
 * Automatically selects the smallest version (1-40) that fits the payload.
 */
export function encodeQrMatrix(text, eccName = 'M') {
  const input = String(text ?? '');
  if (!input) {
    throw new Error('Cannot encode an empty value.');
  }

  const utf8Bytes = Array.from(new TextEncoder().encode(input));
  const candidates = eccName === 'M' ? [ECC_LEVELS.M, ECC_LEVELS.L] : [ECC_LEVELS[eccName] || ECC_LEVELS.L];

  let chosenVersion = -1;
  let chosenEcc = null;

  for (const ecc of candidates) {
    for (let ver = 1; ver <= 40; ver += 1) {
      const neededBits = 4 + getCharCountBits(ver) + utf8Bytes.length * 8;
      const capacityBits = getNumDataCodewords(ver, ecc) * 8;
      if (neededBits <= capacityBits) {
        chosenVersion = ver;
        chosenEcc = ecc;
        break;
      }
    }
    if (chosenVersion !== -1) break;
  }

  if (chosenVersion === -1 || !chosenEcc) {
    throw new Error('Text exceeds maximum QR Code capacity.');
  }

  const bb = [];
  appendBits(0b0100, 4, bb);
  appendBits(utf8Bytes.length, getCharCountBits(chosenVersion), bb);
  for (const b of utf8Bytes) {
    appendBits(b, 8, bb);
  }

  const dataCapacityBits = getNumDataCodewords(chosenVersion, chosenEcc) * 8;
  appendBits(0, Math.min(4, dataCapacityBits - bb.length), bb);
  appendBits(0, (8 - (bb.length % 8)) % 8, bb);
  for (let padByte = 0xec; bb.length < dataCapacityBits; padByte ^= 0xec ^ 0x11) {
    appendBits(padByte, 8, bb);
  }

  const dataCodewords = new Array(bb.length / 8).fill(0);
  for (let i = 0; i < bb.length; i += 1) {
    dataCodewords[i >>> 3] |= bb[i] << (7 - (i & 7));
  }

  const allCodewords = addEccAndInterleave(dataCodewords, chosenVersion, chosenEcc);
  const size = chosenVersion * 4 + 17;
  const modules = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunction = Array.from({ length: size }, () => Array(size).fill(false));

  const setFn = (x, y, dark) => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  for (let i = 0; i < size; i += 1) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  const drawFinder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const xx = cx + dx;
        const yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) {
          setFn(xx, yy, dist !== 2 && dist !== 4);
        }
      }
    }
  };

  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  const alignPos = getAlignmentPositions(chosenVersion, size);
  for (let i = 0; i < alignPos.length; i += 1) {
    for (let j = 0; j < alignPos.length; j += 1) {
      const isCorner =
        (i === 0 && j === 0) ||
        (i === 0 && j === alignPos.length - 1) ||
        (i === alignPos.length - 1 && j === 0);
      if (isCorner) continue;
      const cx = alignPos[i];
      const cy = alignPos[j];
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  const drawFormat = (mask) => {
    const data = (chosenEcc.formatBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i += 1) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    const bits = ((data << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i += 1) setFn(8, i, getBit(bits, i));
    setFn(8, 7, getBit(bits, 6));
    setFn(8, 8, getBit(bits, 7));
    setFn(7, 8, getBit(bits, 8));
    for (let i = 9; i < 15; i += 1) setFn(14 - i, 8, getBit(bits, i));

    for (let i = 0; i < 8; i += 1) setFn(size - 1 - i, 8, getBit(bits, i));
    for (let i = 8; i < 15; i += 1) setFn(8, size - 15 + i, getBit(bits, i));
    setFn(8, size - 8, true);
  };

  drawFormat(0);

  if (chosenVersion >= 7) {
    let rem = chosenVersion;
    for (let i = 0; i < 12; i += 1) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    const bits = (chosenVersion << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const dark = getBit(bits, i);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < allCodewords.length * 8) {
          modules[y][x] = getBit(allCodewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex += 1;
        }
      }
    }
  }

  const applyMask = (mask) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!isFunction[y][x] && getMaskInvert(mask, x, y)) {
          modules[y][x] = !modules[y][x];
        }
      }
    }
  };

  let bestMask = 0;
  let minPenalty = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(mask);
    drawFormat(mask);
    const score = computePenaltyScore(modules, size);
    if (score < minPenalty) {
      minPenalty = score;
      bestMask = mask;
    }
    applyMask(mask);
  }

  applyMask(bestMask);
  drawFormat(bestMask);

  return {
    version: chosenVersion,
    size,
    modules
  };
}

/**
 * Renders a QR matrix cleanly as a crisp SVG element.
 */
export function createQrSvgElement(matrix, quietZone = 2) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const total = matrix.size + quietZone * 2;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');

  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', String(total));
  bg.setAttribute('height', String(total));
  bg.setAttribute('fill', '#ffffff');
  svg.appendChild(bg);

  let d = '';
  for (let y = 0; y < matrix.size; y += 1) {
    for (let x = 0; x < matrix.size; x += 1) {
      if (matrix.modules[y][x]) {
        d += `M${x + quietZone},${y + quietZone}h1v1h-1z`;
      }
    }
  }

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#111318');
  svg.appendChild(path);
  return svg;
}
