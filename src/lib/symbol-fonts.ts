/**
 * Comprehensive legacy symbol font & Windows-1252 decoder for Vietnamese THPT (Grade 10-12)
 * Word (.docx) and MathType (.wmf) documents across all subjects:
 * Chemistry, Mathematics, Physics, Biology, Informatics, Geography, English.
 */

// Adobe Symbol / Euclid Symbol / SymbolMT (0x20 - 0xFE)
export const SYMBOL_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x21: "!",
  0x22: "∀",
  0x23: "#",
  0x24: "∃",
  0x25: "%",
  0x26: "&",
  0x27: "∋",
  0x28: "(",
  0x29: ")",
  0x2a: "∗",
  0x2b: "+",
  0x2c: ",",
  0x2d: "−",
  0x2e: ".",
  0x2f: "/",
  0x30: "0",
  0x31: "1",
  0x32: "2",
  0x33: "3",
  0x34: "4",
  0x35: "5",
  0x36: "6",
  0x37: "7",
  0x38: "8",
  0x39: "9",
  0x3a: ":",
  0x3b: ";",
  0x3c: "<",
  0x3d: "=",
  0x3e: ">",
  0x3f: "?",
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
  0x5b: "[",
  0x5c: "∴",
  0x5d: "]",
  0x5e: "⊥",
  0x5f: "_",
  0x60: "‾",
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
  0x7b: "{",
  0x7c: "|",
  0x7d: "}",
  0x7e: "∼",
  0xa0: " ",
  0xa1: "ϒ",
  0xa2: "′",
  0xa3: "≤",
  0xa4: "⁄",
  0xa5: "∞",
  0xa6: "ƒ",
  0xa7: "♣",
  0xa8: "♦",
  0xa9: "♥",
  0xaa: "♠",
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
  0xbf: "↵",
  0xc0: "ℵ",
  0xc1: "ℑ",
  0xc2: "ℜ",
  0xc3: "℘",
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
  0xd2: "®",
  0xd3: "©",
  0xd4: "™",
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
  0xe2: "®",
  0xe3: "©",
  0xe4: "™",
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

// MathType MT Extra / Euclid Extra / MT Extra Tiger
// Includes chemical equilibrium harpoons (0x83 = ⇌, 0x84 = ⇋, 0x85 = ⇆, 0x86 = ⇄),
// geometry (∥, ⊥, ∠, △), physics (ℏ, ∮, Å, ℃), and number sets (ℝ, ℤ, ℕ, ℚ, ℂ).
export const MT_EXTRA_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x21: "′",
  0x22: "″",
  0x23: "↔",
  0x24: "∘",
  0x25: "∙",
  0x26: "⋅",
  0x28: "(",
  0x29: ")",
  0x2a: "∗",
  0x2b: "+",
  0x2c: ",",
  0x2d: "−",
  0x2e: ".",
  0x2f: "/",
  0x30: "′",
  0x31: "″",
  0x32: "‴",
  0x33: "⁗",
  0x3a: "∶",
  0x3b: ";",
  0x3c: "⟨",
  0x3d: "=",
  0x3e: "⟩",
  0x41: "∀",
  0x42: "∃",
  0x43: "∘",
  0x44: "△",
  0x45: "∇",
  0x46: "∮",
  0x47: "∯",
  0x48: "∰",
  0x49: "∩",
  0x4a: "∐",
  0x4b: "⋉",
  0x4c: "⋯",
  0x4d: "⋮",
  0x4e: "⋱",
  0x4f: "⋰",
  0x50: "∥",
  0x51: "∦",
  0x52: "⊥",
  0x53: "≅",
  0x54: "≃",
  0x55: "∪",
  0x56: "∨",
  0x57: "∧",
  0x58: "≍",
  0x59: "≉",
  0x5a: "≇",
  0x5b: "⟦",
  0x5c: "∖",
  0x5d: "⟧",
  0x5e: "̂",
  0x5f: "̲",
  0x60: "̀",
  0x61: "⏞",
  0x62: "⏟",
  0x63: "⌢",
  0x64: "⌣",
  0x65: "̇",
  0x66: "⌢",
  0x67: "̈",
  0x68: "ℏ",
  0x69: "ı",
  0x6a: "ȷ",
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
  0x78: "̃",
  0x79: "̄",
  0x7a: "⃗",
  0x7b: "⏞",
  0x7c: "|",
  0x7d: "⏟",
  0x7e: "∼",
  // Chemistry & Math arrows/harpoons (critical 0x80-0x9F range)
  0x80: "↽",
  0x81: "⇀",
  0x82: "⇁",
  0x83: "⇌", // Reversible equilibrium harpoons (mũi tên thuận nghịch Hóa học)
  0x84: "⇋", // Reverse equilibrium harpoons
  0x85: "⇆", // Left arrow over right arrow
  0x86: "⇄", // Right arrow over left arrow
  0x87: "↦", // Maps to (ánh xạ)
  0x88: "↪",
  0x89: "↩",
  0x8a: "↗",
  0x8b: "↘",
  0x8c: "↙",
  0x8d: "↖",
  0x8e: "⇝",
  0x8f: "⇌",
  0x90: "∝",
  0x91: "∞",
  0x92: "∟",
  0x93: "∡",
  0x94: "∢",
  0x95: "∥",
  0x96: "∦",
  0x97: "∧",
  0x98: "∨",
  0x99: "∩",
  0x9a: "∪",
  0x9b: "∫",
  0x9c: "∬",
  0x9d: "∭",
  0x9e: "∮",
  0x9f: "∴",
  // Number sets, physics & chemistry units, relations
  0xa0: " ",
  0xa1: "ℝ",
  0xa2: "ℤ",
  0xa3: "ℂ",
  0xa4: "ℚ",
  0xa5: "ℕ",
  0xa6: "ℙ",
  0xa7: "ℍ",
  0xa8: "Å",
  0xa9: "℃",
  0xaa: "℉",
  0xab: "↔",
  0xac: "←",
  0xad: "↑",
  0xae: "→",
  0xaf: "↓",
  0xb0: "°",
  0xb1: "±",
  0xb2: "∓",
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
  0xbf: "↵",
  0xc0: "≪",
  0xc1: "≫",
  0xc2: "≲",
  0xc3: "≳",
  0xc4: "⊕",
  0xc5: "⊗",
  0xc6: "∅",
  0xc7: "∈",
  0xc8: "∉",
  0xc9: "⊂",
  0xca: "⊃",
  0xcb: "⊆",
  0xcc: "⊇",
  0xcd: "⊄",
  0xce: "⊅",
  0xcf: "⊈",
  0xd0: "⊉",
  0xd1: "⊊",
  0xd2: "⊋",
  0xd3: "⊕",
  0xd4: "⊖",
  0xd5: "⊗",
  0xd6: "⊘",
  0xd7: "⊙",
  0xd8: "⊢",
  0xd9: "⊣",
  0xda: "⊤",
  0xdb: "⊥",
  0xdc: "⊨",
  0xdd: "⊬",
  0xde: "⇒",
  0xdf: "⇔",
  0xe0: "≜",
  0xe1: "≝",
  0xe2: "≟",
  0xe3: "≠",
  0xe4: "≡",
  0xe5: "≢",
  0xe6: "≤",
  0xe7: "≥",
  0xe8: "≦",
  0xe9: "≧",
  0xea: "≨",
  0xeb: "≩",
  0xec: "≪",
  0xed: "≫",
  0xee: "≺",
  0xef: "≻",
  0xf0: "⪯",
  0xf1: "⪰",
  0xf2: "∼",
  0xf3: "≃",
  0xf4: "≅",
  0xf5: "≈",
  0xf6: "≉",
  0xf7: "∝",
  0xf8: "∞",
  0xf9: "∠",
  0xfa: "△",
  0xfb: "□",
  0xfc: "◇",
  0xfd: "○",
  0xfe: "●",
  0xff: "★",
};

// Wingdings (commonly inserted via Word Insert -> Symbol)
export const WINGDINGS_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x6c: "●",
  0x6d: "○",
  0x6e: "■",
  0x6f: "□",
  0x70: "□",
  0x71: "❑",
  0x72: "❒",
  0x73: "◆",
  0x74: "◆",
  0x75: "❖",
  0x76: "❖",
  0x77: "◆",
  0x78: "⌧",
  0x79: "⍓",
  0x9f: "•",
  0xa1: "○",
  0xa2: "●",
  0xa4: "◎",
  0xa7: "▪",
  0xa8: "◻",
  0xaa: "✦",
  0xab: "★",
  0xac: "✶",
  0xae: "✹",
  0xb5: "✪",
  0xd8: "➢",
  0xdf: "←",
  0xe0: "→",
  0xe1: "↑",
  0xe2: "↓",
  0xe3: "↖",
  0xe4: "↗",
  0xe5: "↙",
  0xe6: "↘",
  0xe7: "←",
  0xe8: "→",
  0xe9: "↑",
  0xea: "↓",
  0xeb: "↖",
  0xec: "↗",
  0xed: "↙",
  0xee: "↘",
  0xef: "⇦",
  0xf0: "⇨",
  0xf1: "⇧",
  0xf2: "⇩",
  0xf3: "⬄",
  0xf4: "⇳",
  0xfb: "✗",
  0xfc: "✓",
  0xfd: "☒",
  0xfe: "☑",
};

// Wingdings 2 (checkmarks, crosses, shapes, circled numbers)
export const WINGDINGS2_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x4f: "✗",
  0x50: "✓",
  0x51: "☒",
  0x52: "☑",
  0x53: "☒",
  0x54: "✗",
  0x55: "✕",
  0x56: "✖",
  0x69: "①",
  0x6a: "②",
  0x6b: "③",
  0x6c: "④",
  0x6d: "⑤",
  0x6e: "⑥",
  0x6f: "⑦",
  0x70: "⑧",
  0x71: "⑨",
  0x72: "⑩",
  0x97: "●",
  0x98: "○",
  0xa2: "■",
  0xa3: "□",
  0xb2: "◆",
  0xb3: "◇",
  0xc0: "△",
  0xc1: "▲",
};

// Wingdings 3 (arrows & harpoons used in Chemistry/Physics/Math diagrams)
export const WINGDINGS3_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x21: "←",
  0x22: "→",
  0x23: "↑",
  0x24: "↓",
  0x25: "↖",
  0x26: "↗",
  0x27: "↙",
  0x28: "↘",
  0x29: "↔",
  0x2a: "↕",
  0x2b: "⇄",
  0x2c: "⇆",
  0x2d: "⇅",
  0x2e: "⇵",
  0x2f: "⇌",
  0x30: "⇋",
  0x31: "↼",
  0x32: "⇀",
  0x33: "↽",
  0x34: "⇁",
  0x5f: "←",
  0x60: "→",
  0x61: "↑",
  0x62: "↓",
  0x63: "↔",
  0x64: "↕",
  0x65: "↖",
  0x66: "↗",
  0x67: "↙",
  0x68: "↘",
  0x70: "▲",
  0x71: "▼",
  0x72: "△",
  0x73: "▽",
  0x74: "◄",
  0x75: "►",
  0x76: "◁",
  0x77: "▷",
  0x80: "←",
  0x81: "→",
  0x82: "↑",
  0x83: "↓",
  0x84: "↔",
  0x85: "↕",
  0x86: "⇌",
  0x87: "⇄",
  0x88: "⇒",
  0x89: "⇐",
  0x8a: "⇔",
};

// Webdings (common arrows, shapes, checkmarks)
export const WEBDINGS_FONT_MAP: Record<number, string> = {
  0x20: " ",
  0x33: "◀",
  0x34: "▶",
  0x35: "▲",
  0x36: "▼",
  0x61: "✓",
  0x63: "■",
  0x67: "■",
  0x6e: "●",
  0x72: "✗",
};

// Euclid Math Two (blackboard bold letters for Algebra number sets)
export const EUCLID_MATH_TWO_MAP: Record<number, string> = {
  0x43: "ℂ",
  0x48: "ℍ",
  0x4e: "ℕ",
  0x50: "ℙ",
  0x51: "ℚ",
  0x52: "ℝ",
  0x5a: "ℤ",
};

// Windows-1252 characters in 0x80-0x9F (so Times New Roman / Arial / Calibri never emit C1 control boxes)
export const WIN1252_EXTRA_MAP: Record<number, string> = {
  0x80: "€",
  0x82: "‚",
  0x83: "ƒ",
  0x84: "„",
  0x85: "…",
  0x86: "†",
  0x87: "‡",
  0x88: "ˆ",
  0x89: "‰",
  0x8a: "Š",
  0x8b: "‹",
  0x8c: "Œ",
  0x8e: "Ž",
  0x91: "‘",
  0x92: "’",
  0x93: "“",
  0x94: "”",
  0x95: "•",
  0x96: "–",
  0x97: "—",
  0x98: "˜",
  0x99: "™",
  0x9a: "š",
  0x9b: "›",
  0x9c: "œ",
  0x9e: "ž",
  0x9f: "Ÿ",
};

export function isMtExtraFont(fontFace: string): boolean {
  return /mt\s*extra|euclid\s*extra/i.test(fontFace);
}

export function isSymbolFont(fontFace: string): boolean {
  return !isMtExtraFont(fontFace) && /symbol/i.test(fontFace);
}

export function isSpecialSymbolFont(fontFace: string): boolean {
  return /mt\s*extra|euclid\s*extra|symbol|wingdings|webdings|euclid\s*math/i.test(fontFace);
}

/**
 * Decodes a single byte (0x00-0xFF) according to its legacy font encoding.
 */
export function decodeSymbolByte(code: number, fontFace: string): string {
  if (code === 0) return "";
  const face = fontFace || "";

  if (isMtExtraFont(face)) {
    if (MT_EXTRA_FONT_MAP[code] !== undefined) return MT_EXTRA_FONT_MAP[code];
    if (SYMBOL_FONT_MAP[code] !== undefined) return SYMBOL_FONT_MAP[code];
  } else if (/wingdings\s*3/i.test(face)) {
    if (WINGDINGS3_FONT_MAP[code] !== undefined) return WINGDINGS3_FONT_MAP[code];
  } else if (/wingdings\s*2/i.test(face)) {
    if (WINGDINGS2_FONT_MAP[code] !== undefined) return WINGDINGS2_FONT_MAP[code];
  } else if (/wingdings/i.test(face)) {
    if (WINGDINGS_FONT_MAP[code] !== undefined) return WINGDINGS_FONT_MAP[code];
  } else if (/webdings/i.test(face)) {
    if (WEBDINGS_FONT_MAP[code] !== undefined) return WEBDINGS_FONT_MAP[code];
  } else if (/euclid\s*math\s*two/i.test(face)) {
    if (EUCLID_MATH_TWO_MAP[code] !== undefined) return EUCLID_MATH_TWO_MAP[code];
  } else if (/symbol/i.test(face)) {
    if (SYMBOL_FONT_MAP[code] !== undefined) return SYMBOL_FONT_MAP[code];
    if (MT_EXTRA_FONT_MAP[code] !== undefined) return MT_EXTRA_FONT_MAP[code];
  }

  // Standard Windows-1252 text fonts (Times New Roman, Arial, Calibri, Cambria, Palatino...)
  if (code >= 0x80 && code <= 0x9f) {
    return WIN1252_EXTRA_MAP[code] ?? "";
  }
  return String.fromCharCode(code);
}

/**
 * Decodes a WMF byte buffer using the active font face.
 */
export function decodeSymbolBytes(bytes: Buffer, fontFace: string): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes[i];
    if (code === 0) break;
    out += decodeSymbolByte(code, fontFace);
  }
  return out;
}

/**
 * Decodes a Word `<w:sym w:font="..." w:char="..."/>` element to Unicode.
 */
export function decodeDocxSymTag(fontFace: string, charHex: string): string {
  const cp = parseInt(charHex, 16);
  if (!Number.isFinite(cp) || cp <= 0) return "";
  // Word encodes legacy symbol font slots in PUA U+F000-U+F0FF
  if (cp >= 0xf000 && cp <= 0xf0ff) {
    return decodeSymbolByte(cp & 0xff, fontFace || "Symbol");
  }
  if (cp <= 0xff && isSpecialSymbolFont(fontFace)) {
    return decodeSymbolByte(cp, fontFace);
  }
  return String.fromCodePoint(cp);
}

/**
 * Decodes text inside a Word `<w:t>` run when its font is a legacy symbol font
 * or when it contains PUA U+F000-U+F0FF symbol characters.
 */
export function decodeDocxRunText(text: string, fontFace?: string): string {
  if (!text) return "";
  const face = fontFace || "";
  const specialFont = isSpecialSymbolFont(face);

  // Fast path: standard font with no PUA U+F000-U+F0FF characters
  if (!specialFont && !/[\uF000-\uF0FF]/.test(text)) {
    return text;
  }

  let out = "";
  for (let i = 0; i < text.length; i++) {
    const cp = text.charCodeAt(i);
    if (cp >= 0xf000 && cp <= 0xf0ff) {
      out += decodeSymbolByte(cp & 0xff, specialFont ? face : "Symbol");
    } else if (specialFont && cp <= 0xff) {
      out += decodeSymbolByte(cp, face);
    } else {
      out += text[i];
    }
  }
  return out;
}
