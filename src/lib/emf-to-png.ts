import zlib from "zlib";

/**
 * Pure TypeScript Enhanced Metafile (.emf) bitmap extractor to PNG.
 * Handles Word/MathType/GeoGebra/TikZ EMF graphics composed of EMR_STRETCHDIBITS
 * bitmap tiles (e.g. variation tables / "bảng biến thiên" in Vietnamese Math exams).
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbPng(width: number, height: number, rgb: Uint8Array): Buffer {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter: None
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), rowOff + 1);
  }

  const idat = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

interface DibTile {
  xDest: number;
  yDest: number;
  cxDest: number;
  cyDest: number;
  dwRop: number;
  biWidth: number;
  biHeight: number;
  biBitCount: number;
  palette: Array<[number, number, number]>;
  bits: Buffer;
}

export function emfToPng(buf: Buffer): Buffer | null {
  if (buf.length < 88) return null;
  const headerType = buf.readUInt32LE(0);
  if (headerType !== 1) return null; // EMR_HEADER

  const tiles: DibTile[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  let off = 0;
  while (off + 8 <= buf.length) {
    const rtype = buf.readUInt32LE(off);
    const rsize = buf.readUInt32LE(off + 4);
    if (rsize < 8 || off + rsize > buf.length) break;

    if (rtype === 81 && rsize >= 80) {
      // EMR_STRETCHDIBITS
      const xDest = buf.readInt32LE(off + 24);
      const yDest = buf.readInt32LE(off + 28);
      const offBmi = buf.readUInt32LE(off + 48);
      const cbBmi = buf.readUInt32LE(off + 52);
      const offBits = buf.readUInt32LE(off + 56);
      const cbBits = buf.readUInt32LE(off + 60);
      const dwRop = buf.readUInt32LE(off + 68);
      const cxDest = buf.readInt32LE(off + 72);
      const cyDest = buf.readInt32LE(off + 76);

      // Composite SRCAND (0x008800C6) and SRCCOPY (0x00CC0020); skip SRCPAINT mask (0x00EE0086) on white canvas
      const isDrawableRop = dwRop === 0x008800c6 || dwRop === 0x00cc0020;
      if (
        isDrawableRop &&
        cxDest > 0 &&
        cyDest > 0 &&
        cbBmi >= 40 &&
        off + offBmi + cbBmi <= buf.length &&
        off + offBits + cbBits <= buf.length
      ) {
        const bmiOff = off + offBmi;
        const biSize = buf.readUInt32LE(bmiOff);
        const biWidth = buf.readInt32LE(bmiOff + 4);
        const biHeight = buf.readInt32LE(bmiOff + 8);
        const biBitCount = buf.readUInt16LE(bmiOff + 14);
        const biCompression = buf.readUInt32LE(bmiOff + 16);

        if (
          biCompression === 0 &&
          biWidth > 0 &&
          Math.abs(biHeight) > 0 &&
          (biBitCount === 1 || biBitCount === 8 || biBitCount === 24 || biBitCount === 32)
        ) {
          const palette: Array<[number, number, number]> = [];
          if (biBitCount <= 8) {
            const palStart = bmiOff + biSize;
            const palEntries = Math.min(
              1 << biBitCount,
              Math.floor((cbBmi - biSize) / 4)
            );
            for (let i = 0; i < palEntries; i++) {
              const pOff = palStart + i * 4;
              palette.push([buf[pOff + 2], buf[pOff + 1], buf[pOff]]);
            }
          }

          tiles.push({
            xDest,
            yDest,
            cxDest,
            cyDest,
            dwRop,
            biWidth,
            biHeight,
            biBitCount,
            palette,
            bits: buf.subarray(off + offBits, off + offBits + cbBits),
          });

          minX = Math.min(minX, xDest);
          minY = Math.min(minY, yDest);
          maxX = Math.max(maxX, xDest + cxDest);
          maxY = Math.max(maxY, yDest + cyDest);
        }
      }
    }

    if (rtype === 14) break; // EMR_EOF
    off += rsize;
  }

  if (tiles.length === 0 || !Number.isFinite(minX)) return null;

  const srcW = Math.max(1, maxX - minX);
  const srcH = Math.max(1, maxY - minY);
  const MAX_DIM = 1400;
  const scale = Math.min(1, MAX_DIM / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  // White RGB canvas
  const rgb = new Uint8Array(outW * outH * 3);
  rgb.fill(255);

  for (const tile of tiles) {
    const absH = Math.abs(tile.biHeight);
    const topDown = tile.biHeight < 0;
    const rowStride = Math.floor((tile.biWidth * tile.biBitCount + 31) / 32) * 4;

    const dstX0 = Math.max(0, Math.floor((tile.xDest - minX) * scale));
    const dstY0 = Math.max(0, Math.floor((tile.yDest - minY) * scale));
    const dstX1 = Math.min(outW, Math.ceil((tile.xDest + tile.cxDest - minX) * scale));
    const dstY1 = Math.min(outH, Math.ceil((tile.yDest + tile.cyDest - minY) * scale));

    const spanX = Math.max(1, tile.cxDest * scale);
    const spanY = Math.max(1, tile.cyDest * scale);

    for (let dy = dstY0; dy < dstY1; dy++) {
      const sy = Math.min(absH - 1, Math.floor(((dy - (tile.yDest - minY) * scale) / spanY) * absH));
      const dibRow = topDown ? sy : absH - 1 - sy;
      const rowOff = dibRow * rowStride;
      if (rowOff < 0 || rowOff >= tile.bits.length) continue;

      for (let dx = dstX0; dx < dstX1; dx++) {
        const sx = Math.min(
          tile.biWidth - 1,
          Math.floor(((dx - (tile.xDest - minX) * scale) / spanX) * tile.biWidth)
        );
        let r = 255;
        let g = 255;
        let b = 255;

        if (tile.biBitCount === 1) {
          const byteVal = tile.bits[rowOff + (sx >> 3)] ?? 0;
          const bit = (byteVal >> (7 - (sx & 7))) & 1;
          const col = tile.palette[bit] || (bit ? [255, 255, 255] : [0, 0, 0]);
          r = col[0];
          g = col[1];
          b = col[2];
        } else if (tile.biBitCount === 8) {
          const idx = tile.bits[rowOff + sx] ?? 0;
          const col = tile.palette[idx] || [idx, idx, idx];
          r = col[0];
          g = col[1];
          b = col[2];
        } else if (tile.biBitCount === 24) {
          const p = rowOff + sx * 3;
          b = tile.bits[p] ?? 255;
          g = tile.bits[p + 1] ?? 255;
          r = tile.bits[p + 2] ?? 255;
        } else if (tile.biBitCount === 32) {
          const p = rowOff + sx * 4;
          b = tile.bits[p] ?? 255;
          g = tile.bits[p + 1] ?? 255;
          r = tile.bits[p + 2] ?? 255;
        }

        const outIdx = (dy * outW + dx) * 3;
        if (tile.dwRop === 0x008800c6) {
          // SRCAND: darken/AND on white canvas
          rgb[outIdx] &= r;
          rgb[outIdx + 1] &= g;
          rgb[outIdx + 2] &= b;
        } else {
          rgb[outIdx] = r;
          rgb[outIdx + 1] = g;
          rgb[outIdx + 2] = b;
        }
      }
    }
  }

  return encodeRgbPng(outW, outH, rgb);
}
