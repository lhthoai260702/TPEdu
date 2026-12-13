/**
 * Pure TypeScript Windows Metafile (.wmf) to SVG vector converter
 * tailored for MathType / Word OLE mathematical, chemistry, physics & THPT equations.
 */

import {
  decodeSymbolBytes,
  isMtExtraFont,
  isSpecialSymbolFont,
  isSymbolFont,
} from "./symbol-fonts";

const MATH_FONT_STACK =
  "Cambria Math, STIX Two Math, STIXGeneral, Apple Symbols, Segoe UI Symbol, DejaVu Sans, Times New Roman, serif";

function decodeWmfText(bytes: Buffer, fontFace: string): string {
  return decodeSymbolBytes(bytes, fontFace);
}

/**
 * Renders crisp vector SVG chemical equilibrium / bidirectional arrows:
 * - "harpoons-rl" (⇌, MT Extra 0x83): top harpoon pointing right, bottom harpoon pointing left
 * - "harpoons-lr" (⇋, MT Extra 0x84): top harpoon pointing left, bottom harpoon pointing right
 * - "arrows-lr"   (⇆, MT Extra 0x85): top arrow pointing left, bottom arrow pointing right
 * - "arrows-rl"   (⇄, MT Extra 0x86): top arrow pointing right, bottom arrow pointing left
 */
function renderEquilibriumArrowSvg(
  x1: number,
  x2: number,
  midY: number,
  fontSize: number,
  color: string,
  variant: "harpoons-rl" | "harpoons-lr" | "arrows-lr" | "arrows-rl"
): string {
  const sw = Math.max(12, Math.round(fontSize * 0.048));
  const gap = Math.max(24, Math.round(fontSize * 0.11));
  const headLen = Math.max(38, Math.round(fontSize * 0.22));
  const headH = Math.max(28, Math.round(fontSize * 0.14));
  const topY = midY - gap;
  const botY = midY + gap;
  const startX = x1 + Math.round(sw * 0.6);
  const endX = Math.max(startX + headLen + 20, x2 - Math.round(sw * 0.6));

  const parts: string[] = [
    `<line x1="${startX}" y1="${topY}" x2="${endX}" y2="${topY}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" />`,
    `<line x1="${startX}" y1="${botY}" x2="${endX}" y2="${botY}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" />`,
  ];

  if (variant === "harpoons-rl") {
    // Top harpoon pointing right (barb upward)
    parts.push(
      `<polyline points="${endX - headLen},${topY - headH} ${endX},${topY}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
    // Bottom harpoon pointing left (barb downward)
    parts.push(
      `<polyline points="${startX + headLen},${botY + headH} ${startX},${botY}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  } else if (variant === "harpoons-lr") {
    // Top harpoon pointing left (barb upward)
    parts.push(
      `<polyline points="${startX + headLen},${topY - headH} ${startX},${topY}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
    // Bottom harpoon pointing right (barb downward)
    parts.push(
      `<polyline points="${endX - headLen},${botY + headH} ${endX},${botY}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  } else if (variant === "arrows-rl") {
    const halfH = Math.round(headH * 0.72);
    parts.push(
      `<polyline points="${endX - headLen},${topY - halfH} ${endX},${topY} ${endX - headLen},${topY + halfH}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
    parts.push(
      `<polyline points="${startX + headLen},${botY - halfH} ${startX},${botY} ${startX + headLen},${botY + halfH}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  } else {
    const halfH = Math.round(headH * 0.72);
    parts.push(
      `<polyline points="${startX + headLen},${topY - halfH} ${startX},${topY} ${startX + headLen},${topY + halfH}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
    parts.push(
      `<polyline points="${endX - headLen},${botY - halfH} ${endX},${botY} ${endX - headLen},${botY + halfH}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  }

  return parts.join("");
}

function renderVectorArrowSvg(
  x1: number,
  x2: number,
  midY: number,
  fontSize: number,
  color: string,
  leftHead: boolean,
  rightHead: boolean
): string {
  const sw = Math.max(12, Math.round(fontSize * 0.046));
  const headLen = Math.max(40, Math.round(fontSize * 0.22));
  const headHalfH = Math.max(28, Math.round(fontSize * 0.135));
  const lineStart = leftHead ? Math.min(x2, x1 + Math.round(sw * 0.8)) : x1;
  const lineEnd = rightHead ? Math.max(x1, x2 - Math.round(sw * 0.8)) : x2;

  const parts: string[] = [
    `<line x1="${lineStart}" y1="${midY}" x2="${lineEnd}" y2="${midY}" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" />`,
  ];

  if (rightHead) {
    const tipX = x2;
    const baseX = Math.max(x1, tipX - headLen);
    parts.push(
      `<polyline points="${baseX},${midY - headHalfH} ${tipX},${midY} ${baseX},${
        midY + headHalfH
      }" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  }
  if (leftHead) {
    const tipX = x1;
    const baseX = Math.min(x2, tipX + headLen);
    parts.push(
      `<polyline points="${baseX},${midY - headHalfH} ${tipX},${midY} ${baseX},${
        midY + headHalfH
      }" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
    );
  }

  return parts.join("");
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colorRefToHex(buf: Buffer, off: number): string {
  const r = buf[off] ?? 0;
  const g = buf[off + 1] ?? 0;
  const b = buf[off + 2] ?? 0;
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b
    .toString(16)
    .padStart(2, "0")}`;
}

interface GdiFont {
  kind: "font";
  size: number;
  weight: number;
  italic: boolean;
  underline: boolean;
  face: string;
}

interface GdiPen {
  kind: "pen";
  style: number;
  width: number;
  color: string;
}

interface GdiBrush {
  kind: "brush";
  style: number;
  color: string;
}

type GdiObject = GdiFont | GdiPen | GdiBrush | null;

export function wmfToSvg(buf: Buffer): string {
  let off = 0;
  let inch = 1440;
  let bboxLeft = 0;
  let bboxTop = 0;
  let bboxRight = 0;
  let bboxBottom = 0;
  let hasPlaceable = false;

  // Aldus Placeable Metafile Header (22 bytes)
  if (buf.length >= 22 && buf.readUInt32LE(0) === 0x9ac6cdd7) {
    hasPlaceable = true;
    bboxLeft = buf.readInt16LE(6);
    bboxTop = buf.readInt16LE(8);
    bboxRight = buf.readInt16LE(10);
    bboxBottom = buf.readInt16LE(12);
    inch = buf.readUInt16LE(14) || 1440;
    off = 22;
  }

  // Standard WMF Header (18 bytes)
  if (off + 18 > buf.length) {
    return "";
  }
  off += 18;

  let winOrgX = bboxLeft;
  let winOrgY = bboxTop;
  let winExtX = hasPlaceable ? bboxRight - bboxLeft : 1000;
  let winExtY = hasPlaceable ? bboxBottom - bboxTop : 400;

  const objects: GdiObject[] = [];
  const addObject = (obj: GdiObject) => {
    const emptyIdx = objects.findIndex((o) => o === null);
    if (emptyIdx !== -1) objects[emptyIdx] = obj;
    else objects.push(obj);
  };

  let curFont: GdiFont = {
    kind: "font",
    size: 240,
    weight: 400,
    italic: false,
    underline: false,
    face: "Times New Roman",
  };
  let curPen: GdiPen = { kind: "pen", style: 0, width: 15, color: "#000000" };
  let curBrush: GdiBrush = { kind: "brush", style: 1, color: "none" };
  let textColor = "#0f172a";
  let textAlign = 0;
  let curX = 0;
  let curY = 0;

  const elements: string[] = [];

  while (off + 6 <= buf.length) {
    const sizeWords = buf.readUInt32LE(off);
    const fn = buf.readUInt16LE(off + 4);
    if (sizeWords < 3 || fn === 0 || off + sizeWords * 2 > buf.length) break;
    const p = off + 6;

    switch (fn) {
      case 0x020b: {
        // META_SETWINDOWORG
        winOrgY = buf.readInt16LE(p);
        winOrgX = buf.readInt16LE(p + 2);
        break;
      }
      case 0x020c: {
        // META_SETWINDOWEXT
        winExtY = buf.readInt16LE(p);
        winExtX = buf.readInt16LE(p + 2);
        break;
      }
      case 0x0209: {
        // META_SETTEXTCOLOR
        textColor = colorRefToHex(buf, p);
        break;
      }
      case 0x012e: {
        // META_SETTEXTALIGN
        textAlign = buf.readUInt16LE(p);
        break;
      }
      case 0x02fa: {
        // META_CREATEPENINDIRECT
        const style = buf.readUInt16LE(p);
        const width = Math.max(buf.readInt16LE(p + 2), 12);
        const color = colorRefToHex(buf, p + 6);
        addObject({ kind: "pen", style, width, color });
        break;
      }
      case 0x02fc: {
        // META_CREATEBRUSHINDIRECT
        const style = buf.readUInt16LE(p);
        const color = colorRefToHex(buf, p + 2);
        addObject({ kind: "brush", style, color });
        break;
      }
      case 0x02fb: {
        // META_CREATEFONTINDIRECT
        const rawHeight = buf.readInt16LE(p);
        const weight = buf.readInt16LE(p + 8);
        const italic = buf[p + 10] !== 0;
        const underline = buf[p + 11] !== 0;
        const faceRaw = buf.subarray(p + 18, off + sizeWords * 2).toString("latin1");
        const face = faceRaw.split("\0")[0].trim() || "Times New Roman";
        addObject({
          kind: "font",
          size: Math.abs(rawHeight) || 240,
          weight: weight || 400,
          italic,
          underline,
          face,
        });
        break;
      }
      case 0x012d: {
        // META_SELECTOBJECT
        const idx = buf.readUInt16LE(p);
        const obj = objects[idx];
        if (obj) {
          if (obj.kind === "font") curFont = obj;
          else if (obj.kind === "pen") curPen = obj;
          else if (obj.kind === "brush") curBrush = obj;
        }
        break;
      }
      case 0x01f0: {
        // META_DELETEOBJECT
        const idx = buf.readUInt16LE(p);
        if (idx < objects.length) objects[idx] = null;
        break;
      }
      case 0x0214: {
        // META_MOVETO
        curY = buf.readInt16LE(p);
        curX = buf.readInt16LE(p + 2);
        break;
      }
      case 0x0213: {
        // META_LINETO
        const y = buf.readInt16LE(p);
        const x = buf.readInt16LE(p + 2);
        if (curPen.style !== 5) {
          elements.push(
            `<line x1="${curX}" y1="${curY}" x2="${x}" y2="${y}" stroke="${curPen.color}" stroke-width="${curPen.width}" stroke-linecap="round" />`
          );
        }
        curX = x;
        curY = y;
        break;
      }
      case 0x0325:
      case 0x0324: {
        // META_POLYLINE / META_POLYGON
        const count = buf.readInt16LE(p);
        const pts: string[] = [];
        for (let i = 0; i < count; i++) {
          const px = buf.readInt16LE(p + 2 + i * 4);
          const py = buf.readInt16LE(p + 4 + i * 4);
          pts.push(`${px},${py}`);
        }
        const tag = fn === 0x0324 ? "polygon" : "polyline";
        const fill = fn === 0x0324 && curBrush.style === 0 ? curBrush.color : "none";
        const stroke = curPen.style !== 5 ? curPen.color : "none";
        elements.push(
          `<${tag} points="${pts.join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="${curPen.width}" />`
        );
        break;
      }
      case 0x041b: {
        // META_RECTANGLE
        const bottom = buf.readInt16LE(p);
        const right = buf.readInt16LE(p + 2);
        const top = buf.readInt16LE(p + 4);
        const left = buf.readInt16LE(p + 6);
        const fill = curBrush.style === 0 ? curBrush.color : "none";
        const stroke = curPen.style !== 5 ? curPen.color : "none";
        elements.push(
          `<rect x="${Math.min(left, right)}" y="${Math.min(top, bottom)}" width="${Math.abs(
            right - left
          )}" height="${Math.abs(bottom - top)}" fill="${fill}" stroke="${stroke}" stroke-width="${
            curPen.width
          }" />`
        );
        break;
      }
      case 0x0a32: {
        // META_EXTTEXTOUT
        const rawY = buf.readInt16LE(p);
        const rawX = buf.readInt16LE(p + 2);
        const useCp = (textAlign & 0x0001) !== 0;
        const x = useCp ? curX : rawX;
        const y = useCp ? curY : rawY;
        const len = buf.readInt16LE(p + 4);
        const options = buf.readUInt16LE(p + 6);
        let textOff = p + 8;
        if (options & 0x0006) {
          textOff += 8; // optional clip/opaque rectangle
        }
        if (len > 0 && textOff + len <= off + sizeWords * 2) {
          const rawBytes = buf.subarray(textOff, textOff + len);
          const txt = decodeWmfText(rawBytes, curFont.face);
          const paddedLen = len + (len % 2);
          const dxOff = textOff + paddedLen;
          const recordEnd = off + sizeWords * 2;
          const hasDx = dxOff + len * 2 <= recordEnd;

          if (txt) {
            const isMtExtra = isMtExtraFont(curFont.face);
            const isSymbol = isSymbolFont(curFont.face);
            const isBaseline = (textAlign & 0x18) === 0x18;
            const baselineAttr = isBaseline ? "" : ` dominant-baseline="text-before-edge"`;
            const anchor =
              (textAlign & 0x06) === 0x06
                ? ' text-anchor="middle"'
                : (textAlign & 0x02) === 0x02
                ? ' text-anchor="end"'
                : "";
            const fontStyle = curFont.italic ? ' font-style="italic"' : "";
            const fontWeight = curFont.weight >= 600 ? ' font-weight="bold"' : "";
            const fontFamily = isSpecialSymbolFont(curFont.face)
              ? MATH_FONT_STACK
              : "Times New Roman, Georgia, serif";
            const fontSize = Math.round(curFont.size * 0.92);
            const arrowMidY = isBaseline
              ? Math.round(y - curFont.size * 0.27)
              : Math.round(y + curFont.size * 0.55);

            const eqVariant = (code: number) =>
              code === 0x83 || code === 0x8f
                ? "harpoons-rl"
                : code === 0x84
                ? "harpoons-lr"
                : code === 0x85
                ? "arrows-lr"
                : code === 0x86
                ? "arrows-rl"
                : null;

            if (hasDx) {
              let cx = x;
              for (let i = 0; i < txt.length; i++) {
                const code = rawBytes[i];
                // Render crisp vector chemical equilibrium / bidirectional arrows for MT Extra 0x83-0x86
                const eqVar = isMtExtra ? eqVariant(code) : null;
                if (eqVar) {
                  const dx = buf.readInt16LE(dxOff + i * 2);
                  const maxViewX = winOrgX + (Math.abs(winExtX) || 1000) - Math.max(40, Math.round(curFont.size * 0.1));
                  const desiredEnd = cx + Math.max(dx > 0 ? dx : Math.round(curFont.size * 1.1), Math.round(curFont.size * 0.95));
                  const clampedEnd = Math.min(desiredEnd, maxViewX);
                  elements.push(
                    renderEquilibriumArrowSvg(cx, clampedEnd, arrowMidY, curFont.size, textColor, eqVar)
                  );
                  cx += dx;
                  continue;
                }

                // Detect MathType Symbol extended arrow runs:
                // e.g. [0xbe]+ 0xae (long ->), 0xac [0xbe]+ (long <-), 0xac [0xbe]+ 0xae (long <->), or [0xbe]+
                if (
                  isSymbol &&
                  (code === 0xbe ||
                    (code === 0xac && i + 1 < rawBytes.length && rawBytes[i + 1] === 0xbe))
                ) {
                  const startX = cx;
                  let leftHead = false;
                  let rightHead = false;
                  let j = i;
                  let lastCharX = cx;

                  if (rawBytes[j] === 0xac) {
                    leftHead = true;
                    lastCharX = cx;
                    cx += buf.readInt16LE(dxOff + j * 2);
                    j++;
                  }
                  while (j < txt.length && rawBytes[j] === 0xbe) {
                    lastCharX = cx;
                    cx += buf.readInt16LE(dxOff + j * 2);
                    j++;
                  }
                  if (j < txt.length && rawBytes[j] === 0xae) {
                    rightHead = true;
                    lastCharX = cx;
                    cx += buf.readInt16LE(dxOff + j * 2);
                    j++;
                  }

                  const lastGlyphWidth = rightHead
                    ? curFont.size * 0.92
                    : curFont.size * 0.52;
                  const endX = Math.max(startX + 40, Math.round(lastCharX + lastGlyphWidth));
                  elements.push(
                    renderVectorArrowSvg(
                      startX,
                      endX,
                      arrowMidY,
                      curFont.size,
                      textColor,
                      leftHead,
                      rightHead
                    )
                  );
                  i = j - 1;
                  continue;
                }

                const ch = txt[i];
                const dx = buf.readInt16LE(dxOff + i * 2);
                if (ch !== " ") {
                  elements.push(
                    `<text x="${cx}" y="${y}" font-size="${fontSize}" font-family="${fontFamily}" fill="${textColor}"${fontStyle}${fontWeight}${baselineAttr}>${escapeXml(
                      ch
                    )}</text>`
                  );
                }
                cx += dx;
              }
              if (useCp) curX = cx;
            } else if (isMtExtra && rawBytes.length === 1 && eqVariant(rawBytes[0])) {
              const eqVar = eqVariant(rawBytes[0])!;
              const maxViewX = winOrgX + (Math.abs(winExtX) || 1000) - Math.max(40, Math.round(curFont.size * 0.1));
              const clampedEnd = Math.min(x + Math.round(curFont.size * 1.15), maxViewX);
              elements.push(
                renderEquilibriumArrowSvg(x, clampedEnd, arrowMidY, curFont.size, textColor, eqVar)
              );
              if (useCp) curX = clampedEnd;
            } else {
              elements.push(
                `<text x="${x}" y="${y}" font-size="${fontSize}" font-family="${fontFamily}" fill="${textColor}"${fontStyle}${fontWeight}${anchor}${baselineAttr}>${escapeXml(
                  txt
                )}</text>`
              );
              if (useCp) {
                curX += Math.round(txt.length * curFont.size * 0.52);
              }
            }
          }
        }
        break;
      }
      case 0x0521: {
        // META_TEXTOUT
        const len = buf.readInt16LE(p);
        const paddedLen = len + (len % 2);
        const txt = decodeWmfText(buf.subarray(p + 2, p + 2 + len), curFont.face);
        const y = buf.readInt16LE(p + 2 + paddedLen);
        const x = buf.readInt16LE(p + 4 + paddedLen);
        if (txt) {
          const fontFamily = isSpecialSymbolFont(curFont.face)
            ? MATH_FONT_STACK
            : "Times New Roman, Georgia, serif";
          elements.push(
            `<text x="${x}" y="${y}" font-size="${Math.round(
              curFont.size * 0.92
            )}" font-family="${fontFamily}" fill="${textColor}">${escapeXml(
              txt
            )}</text>`
          );
        }
        break;
      }
      default:
        break;
    }

    off += sizeWords * 2;
  }

  const vw = Math.abs(winExtX) || 1000;
  const vh = Math.abs(winExtY) || 400;
  // Convert twips/logical units to crisp CSS px (~96 dpi)
  const pxW = Math.max(16, Math.round((vw / inch) * 105));
  const pxH = Math.max(16, Math.round((vh / inch) * 105));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${winOrgX} ${winOrgY} ${vw} ${vh}" width="${pxW}" height="${pxH}">${elements.join(
    ""
  )}</svg>`;
}
