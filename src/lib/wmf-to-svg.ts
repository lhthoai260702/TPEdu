/**
 * Pure TypeScript Windows Metafile (.wmf) to SVG vector converter
 * tailored for MathType / Word OLE mathematical equations.
 */

const SYMBOL_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x22: "∀",
  0x24: "∃",
  0x27: "∋",
  0x2a: "∗",
  0x2b: "+",
  0x2d: "−",
  0x3d: "=",
  0x40: "≅",
  0x41: "Α",
  0x42: "Β",
  0x43: "Χ",
  0x44: "Δ",
  0x45: "Ε",
  0x46: "Φ",
  0x47: "Γ",
  0x48: "Η",
  0x49: "Ι",
  0x4a: "ϑ",
  0x4b: "Κ",
  0x4c: "Λ",
  0x4d: "Μ",
  0x4e: "Ν",
  0x4f: "Ο",
  0x50: "Π",
  0x51: "Θ",
  0x52: "Ρ",
  0x53: "Σ",
  0x54: "Τ",
  0x55: "Υ",
  0x56: "ς",
  0x57: "Ω",
  0x58: "Ξ",
  0x59: "Ψ",
  0x5a: "Ζ",
  0x5c: "∴",
  0x5e: "⊥",
  0x61: "α",
  0x62: "β",
  0x63: "χ",
  0x64: "δ",
  0x65: "ε",
  0x66: "φ",
  0x67: "γ",
  0x68: "η",
  0x69: "ι",
  0x6a: "ϕ",
  0x6b: "κ",
  0x6c: "λ",
  0x6d: "μ",
  0x6e: "ν",
  0x6f: "ο",
  0x70: "π",
  0x71: "θ",
  0x72: "ρ",
  0x73: "σ",
  0x74: "τ",
  0x75: "υ",
  0x76: "ϖ",
  0x77: "ω",
  0x78: "ξ",
  0x79: "ψ",
  0x7a: "ζ",
  0x7e: "∼",
  0xa1: "ϒ",
  0xa2: "′",
  0xa3: "≤",
  0xa4: "⁄",
  0xa5: "∞",
  0xa6: "ƒ",
  0xab: "↔",
  0xac: "←",
  0xad: "↑",
  0xae: "→",
  0xaf: "↓",
  0xb0: "°",
  0xb1: "±",
  0xb2: "″",
  0xb3: "≥",
  0xb4: "×",
  0xb5: "∝",
  0xb6: "∂",
  0xb7: "·",
  0xb8: "÷",
  0xb9: "≠",
  0xba: "≡",
  0xbb: "≈",
  0xbc: "…",
  0xbd: "│",
  0xbe: "─",
  0xc0: "ℵ",
  0xc1: "ℑ",
  0xc2: "ℜ",
  0xc4: "⊗",
  0xc5: "⊕",
  0xc6: "∅",
  0xc7: "∩",
  0xc8: "∪",
  0xc9: "⊃",
  0xca: "⊇",
  0xcb: "⊄",
  0xcc: "⊂",
  0xcd: "⊆",
  0xce: "∈",
  0xcf: "∉",
  0xd0: "∠",
  0xd1: "∇",
  0xd5: "∏",
  0xd6: "√",
  0xd7: "⋅",
  0xd8: "¬",
  0xd9: "∧",
  0xda: "∨",
  0xdb: "⇔",
  0xdc: "⇐",
  0xdd: "⇑",
  0xde: "⇒",
  0xdf: "⇓",
  0xe0: "◊",
  0xe1: "⟨",
  0xe5: "∑",
  0xe6: "⎛",
  0xe7: "⎜",
  0xe8: "⎝",
  0xe9: "⎡",
  0xea: "⎢",
  0xeb: "⎣",
  0xec: "⎧",
  0xed: "⎨",
  0xee: "⎩",
  0xef: "⎪",
  0xf1: "⟩",
  0xf2: "∫",
  0xf3: "⌠",
  0xf4: "⎮",
  0xf5: "⌡",
  0xf6: "⎞",
  0xf7: "⎟",
  0xf8: "⎠",
  0xf9: "⎤",
  0xfa: "⎥",
  0xfb: "⎦",
  0xfc: "⎫",
  0xfd: "⎬",
  0xfe: "⎭",
};

const MT_EXTRA_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x23: "↔",
  0x3c: "⟨",
  0x3e: "⟩",
  0x43: "∘",
  0x44: "△",
  0x49: "∩",
  0x4c: "⋯",
  0x4d: "⋮",
  0x4e: "⋱",
  0x4f: "⋰",
  0x55: "∪",
  0x61: "⏞",
  0x62: "⏟",
  0x63: "⌢",
  0x64: "⌣",
  0x66: "⌢",
  0x68: "ℏ",
  0x6b: "∠",
  0x6c: "ℓ",
  0x6d: "⋯",
  0x6e: "⋮",
  0x6f: "⋱",
  0x70: "↔",
  0x71: "←",
  0x72: "→",
  0x73: "↔",
  0x74: "←",
  0x75: "─",
  0x76: "─",
  0x77: "→",
  0x7a: "⃗",
  0xa1: "ℝ",
  0xa2: "ℤ",
  0xa3: "ℂ",
  0xa4: "ℚ",
  0xa5: "ℕ",
};

function decodeWmfText(bytes: Buffer, fontFace: string): string {
  const isMtExtra = /mt\s*extra|euclid\s*extra/i.test(fontFace);
  const isSymbol = !isMtExtra && /symbol/i.test(fontFace);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes[i];
    if (code === 0) break;
    if (isMtExtra && MT_EXTRA_FONT_MAP[code] !== undefined) {
      out += MT_EXTRA_FONT_MAP[code];
    } else if (isSymbol && SYMBOL_FONT_MAP[code] !== undefined) {
      out += SYMBOL_FONT_MAP[code];
    } else if (code === 0x2d && isSymbol) {
      out += "−";
    } else {
      out += String.fromCharCode(code);
    }
  }
  return out;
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
            const isMtExtra = /mt\s*extra|euclid\s*extra/i.test(curFont.face);
            const isSymbol = !isMtExtra && /symbol/i.test(curFont.face);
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
            const fontFamily = /symbol|extra/i.test(curFont.face)
              ? "Times New Roman, STIXGeneral, Cambria Math, serif"
              : "Times New Roman, Georgia, serif";
            const fontSize = Math.round(curFont.size * 0.92);
            const arrowMidY = isBaseline
              ? Math.round(y - curFont.size * 0.27)
              : Math.round(y + curFont.size * 0.55);

            if (hasDx) {
              let cx = x;
              for (let i = 0; i < txt.length; i++) {
                const code = rawBytes[i];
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
          elements.push(
            `<text x="${x}" y="${y}" font-size="${Math.round(
              curFont.size * 0.92
            )}" font-family="Times New Roman, Georgia, serif" fill="${textColor}">${escapeXml(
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
