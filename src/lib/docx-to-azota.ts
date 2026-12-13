import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import path from "path";
import crypto from "crypto";
import { wmfToSvg } from "./wmf-to-svg";
import { emfToPng } from "./emf-to-png";
import { uploadFile } from "./storage";
import { decodeDocxRunText, decodeDocxSymTag } from "./symbol-fonts";

export interface DocxAsset {
  type: "image" | "mathml" | "mathtype";
  url?: string;
  text?: string;
  mathml?: string;
  filename?: string;
}

export interface DocxConvertResult {
  title: string;
  markup: string;
  assets: Record<string, DocxAsset>;
}

type OrderedNode = Record<string, unknown> & {
  ":@"?: Record<string, string>;
};

const orderedParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
});

const relsParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
});

function getTagName(node: OrderedNode): string | null {
  for (const key of Object.keys(node)) {
    if (key !== ":@" && key !== "#text") return key;
  }
  return null;
}

function getChildren(node: OrderedNode, tag: string): OrderedNode[] {
  const val = node[tag];
  return Array.isArray(val) ? (val as OrderedNode[]) : [];
}

function getAttr(node: OrderedNode, attr: string): string | undefined {
  return node[":@"]?.[`@_${attr}`];
}

function findChild(children: OrderedNode[], tagName: string): OrderedNode | undefined {
  return children.find((c) => getTagName(c) === tagName);
}

function findAllDeep(nodes: OrderedNode[], tagName: string): OrderedNode[] {
  const results: OrderedNode[] = [];
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag) continue;
    if (tag === tagName) {
      results.push(node);
    }
    const children = getChildren(node, tag);
    if (children.length > 0) {
      results.push(...findAllDeep(children, tagName));
    }
  }
  return results;
}

function extractTextContent(nodes: OrderedNode[]): string {
  let out = "";
  for (const node of nodes) {
    if (typeof node["#text"] === "string") {
      out += node["#text"];
    }
    const tag = getTagName(node);
    if (tag) {
      out += extractTextContent(getChildren(node, tag));
    }
  }
  return out;
}

const OMML_PR_TAGS = new Set([
  "m:rPr",
  "m:fPr",
  "m:sSubPr",
  "m:sSupPr",
  "m:sSubSupPr",
  "m:sPrePr",
  "m:barPr",
  "m:accPr",
  "m:radPr",
  "m:dPr",
  "m:naryPr",
  "m:funcPr",
  "m:limLowPr",
  "m:limUppPr",
  "m:mPr",
  "m:eqArrPr",
  "m:boxPr",
  "m:groupChrPr",
  "m:borderBoxPr",
  "m:phantPr",
  "m:ctrlPr",
  "m:argPr",
  "w:rPr",
]);

function escapeXmlText(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function mapAccentChar(chr: string): string {
  switch (chr) {
    case "\u20D7":
    case "\u2192":
      return "→";
    case "\u20D6":
    case "\u2190":
      return "←";
    case "\u20E1":
    case "\u2194":
      return "↔";
    case "\u0302":
      return "^";
    case "\u0303":
      return "~";
    case "\u0304":
    case "\u0305":
    case "\u00AF":
      return "¯";
    case "\u0307":
      return "˙";
    case "\u0308":
      return "¨";
    default:
      return chr || "^";
  }
}

const UPRIGHT_GREEK = new Set(["Δ", "Ω", "Σ", "Π", "Φ", "Ψ", "Λ", "Θ", "Γ", "Ξ", "Υ"]);

function tokenizeMathRunToMathML(text: string, sty: string | undefined, isNormalText: boolean): string {
  if (!text) return "";
  if (isNormalText) {
    return `<mtext>${escapeXmlText(text)}</mtext>`;
  }

  let out = "";
  const tokenRegex = /(\d+(?:[.,]\d+)?)|(\s+)|([=+\-−×·÷~≈≤≥≠<>±∓→←↔|()[\]{}/:;!°%,∝∞∂∇∫∑∏√^_])|([^\s\d=+\-−×·÷~≈≤≥≠<>±∓→←↔|()[\]{}/:;!°%,∝∞∂∇∫∑∏√^_]+)/g;
  let m: RegExpExecArray | null;

  while ((m = tokenRegex.exec(text)) !== null) {
    if (m[1]) {
      out += `<mn>${escapeXmlText(m[1])}</mn>`;
    } else if (m[2]) {
      out += `<mspace width="0.18em"/>`;
    } else if (m[3]) {
      const op = m[3] === "-" ? "−" : m[3];
      out += `<mo>${escapeXmlText(op)}</mo>`;
    } else if (m[4]) {
      const letters = m[4];
      if (sty === "p") {
        out += `<mi mathvariant="normal">${escapeXmlText(letters)}</mi>`;
      } else if (sty === "b") {
        out += `<mi mathvariant="bold">${escapeXmlText(letters)}</mi>`;
      } else if (sty === "bi") {
        out += `<mi mathvariant="bold-italic">${escapeXmlText(letters)}</mi>`;
      } else {
        // Default Word OMML style: variables are italic.
        // In MathML Core, single-char <mi> renders italic while multi-char <mi> renders upright,
        // so split multi-letter variable runs (e.g. "pV", "nRT", "μm") into individual <mi> elements.
        for (const ch of Array.from(letters)) {
          if (UPRIGHT_GREEK.has(ch)) {
            out += `<mi mathvariant="normal">${escapeXmlText(ch)}</mi>`;
          } else {
            out += `<mi>${escapeXmlText(ch)}</mi>`;
          }
        }
      }
    }
  }

  return out;
}

function ommlNodesToMathML(nodes: OrderedNode[]): string {
  let out = "";
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag || OMML_PR_TAGS.has(tag)) continue;
    const children = getChildren(node, tag);

    if (tag === "m:r") {
      const rPr = findChild(children, "m:rPr");
      const rPrKids = rPr ? getChildren(rPr, "m:rPr") : [];
      const styNode = findChild(rPrKids, "m:sty");
      const sty = styNode ? getAttr(styNode, "m:val") : undefined;
      const isNormalText = Boolean(findChild(rPrKids, "m:nor"));

      let runText = "";
      for (const rc of children) {
        if (getTagName(rc) === "m:t") {
          runText += extractTextContent(getChildren(rc, "m:t"));
        }
      }
      out += tokenizeMathRunToMathML(runText, sty, isNormalText);
    } else if (tag === "m:f") {
      const fPr = findChild(children, "m:fPr");
      const fPrKids = fPr ? getChildren(fPr, "m:fPr") : [];
      const typeNode = findChild(fPrKids, "m:type");
      const fType = typeNode ? getAttr(typeNode, "m:val") : "bar";
      const num = findChild(children, "m:num");
      const den = findChild(children, "m:den");
      const numMl = num ? ommlNodesToMathML(getChildren(num, "m:num")) : "";
      const denMl = den ? ommlNodesToMathML(getChildren(den, "m:den")) : "";
      if (fType === "lin") {
        out += `<mrow><mrow>${numMl}</mrow><mo>/</mo><mrow>${denMl}</mrow></mrow>`;
      } else if (fType === "noBar") {
        out += `<mfrac linethickness="0"><mrow>${numMl}</mrow><mrow>${denMl}</mrow></mfrac>`;
      } else {
        out += `<mfrac><mrow>${numMl}</mrow><mrow>${denMl}</mrow></mfrac>`;
      }
    } else if (tag === "m:sSup") {
      const e = findChild(children, "m:e");
      const sup = findChild(children, "m:sup");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      const supMl = sup ? ommlNodesToMathML(getChildren(sup, "m:sup")) : "";
      out += `<msup><mrow>${eMl}</mrow><mrow>${supMl}</mrow></msup>`;
    } else if (tag === "m:sSub") {
      const e = findChild(children, "m:e");
      const sub = findChild(children, "m:sub");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      const subMl = sub ? ommlNodesToMathML(getChildren(sub, "m:sub")) : "";
      out += `<msub><mrow>${eMl}</mrow><mrow>${subMl}</mrow></msub>`;
    } else if (tag === "m:sSubSup") {
      const e = findChild(children, "m:e");
      const sub = findChild(children, "m:sub");
      const sup = findChild(children, "m:sup");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      const subMl = sub ? ommlNodesToMathML(getChildren(sub, "m:sub")) : "";
      const supMl = sup ? ommlNodesToMathML(getChildren(sup, "m:sup")) : "";
      out += `<msubsup><mrow>${eMl}</mrow><mrow>${subMl}</mrow><mrow>${supMl}</mrow></msubsup>`;
    } else if (tag === "m:sPre") {
      const e = findChild(children, "m:e");
      const sub = findChild(children, "m:sub");
      const sup = findChild(children, "m:sup");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      const subMl = sub ? ommlNodesToMathML(getChildren(sub, "m:sub")) : "";
      const supMl = sup ? ommlNodesToMathML(getChildren(sup, "m:sup")) : "";
      out += `<mmultiscripts><mrow>${eMl}</mrow><mprescripts/><mrow>${subMl}</mrow><mrow>${supMl}</mrow></mmultiscripts>`;
    } else if (tag === "m:bar") {
      const barPr = findChild(children, "m:barPr");
      const barPrKids = barPr ? getChildren(barPr, "m:barPr") : [];
      const posNode = findChild(barPrKids, "m:pos");
      const pos = posNode ? getAttr(posNode, "m:val") : "top";
      const e = findChild(children, "m:e");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      if (pos === "bot") {
        out += `<munder accentunder="true"><mrow>${eMl}</mrow><mo stretchy="true">_</mo></munder>`;
      } else {
        out += `<mover accent="true"><mrow>${eMl}</mrow><mo stretchy="true">¯</mo></mover>`;
      }
    } else if (tag === "m:acc") {
      const accPr = findChild(children, "m:accPr");
      const accPrKids = accPr ? getChildren(accPr, "m:accPr") : [];
      const chrNode = findChild(accPrKids, "m:chr");
      const chr = mapAccentChar(chrNode ? getAttr(chrNode, "m:val") || "^" : "^");
      const e = findChild(children, "m:e");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      out += `<mover accent="true"><mrow>${eMl}</mrow><mo stretchy="true">${escapeXmlText(chr)}</mo></mover>`;
    } else if (tag === "m:rad") {
      const radPr = findChild(children, "m:radPr");
      const radPrKids = radPr ? getChildren(radPr, "m:radPr") : [];
      const degHide = findChild(radPrKids, "m:degHide");
      const isDegHidden = degHide && getAttr(degHide, "m:val") !== "0";
      const deg = findChild(children, "m:deg");
      const e = findChild(children, "m:e");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      const degMl = !isDegHidden && deg ? ommlNodesToMathML(getChildren(deg, "m:deg")) : "";
      if (degMl) {
        out += `<mroot><mrow>${eMl}</mrow><mrow>${degMl}</mrow></mroot>`;
      } else {
        out += `<msqrt><mrow>${eMl}</mrow></msqrt>`;
      }
    } else if (tag === "m:d") {
      const dPr = findChild(children, "m:dPr");
      const dPrKids = dPr ? getChildren(dPr, "m:dPr") : [];
      const begNode = findChild(dPrKids, "m:begChr");
      const endNode = findChild(dPrKids, "m:endChr");
      const sepNode = findChild(dPrKids, "m:sepChr");
      const beg = begNode ? getAttr(begNode, "m:val") ?? "(" : "(";
      const end = endNode ? getAttr(endNode, "m:val") ?? ")" : ")";
      const sep = sepNode ? getAttr(sepNode, "m:val") ?? "|" : "|";
      const eNodes = children.filter((c) => getTagName(c) === "m:e");
      const inner = eNodes
        .map((en) => `<mrow>${ommlNodesToMathML(getChildren(en, "m:e"))}</mrow>`)
        .join(sep ? `<mo>${escapeXmlText(sep)}</mo>` : "");
      out += `<mrow>${beg ? `<mo>${escapeXmlText(beg)}</mo>` : ""}${inner}${
        end ? `<mo>${escapeXmlText(end)}</mo>` : ""
      }</mrow>`;
    } else if (tag === "m:nary") {
      const naryPr = findChild(children, "m:naryPr");
      const naryPrKids = naryPr ? getChildren(naryPr, "m:naryPr") : [];
      const chrNode = findChild(naryPrKids, "m:chr");
      const chr = chrNode ? getAttr(chrNode, "m:val") || "∫" : "∫";
      const sub = findChild(children, "m:sub");
      const sup = findChild(children, "m:sup");
      const e = findChild(children, "m:e");
      const subMl = sub ? ommlNodesToMathML(getChildren(sub, "m:sub")) : "";
      const supMl = sup ? ommlNodesToMathML(getChildren(sup, "m:sup")) : "";
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      let opMl = `<mo>${escapeXmlText(chr)}</mo>`;
      if (subMl && supMl) {
        opMl = `<msubsup>${opMl}<mrow>${subMl}</mrow><mrow>${supMl}</mrow></msubsup>`;
      } else if (subMl) {
        opMl = `<msub>${opMl}<mrow>${subMl}</mrow></msub>`;
      } else if (supMl) {
        opMl = `<msup>${opMl}<mrow>${supMl}</mrow></msup>`;
      }
      out += `<mrow>${opMl}<mrow>${eMl}</mrow></mrow>`;
    } else if (tag === "m:func") {
      const fName = findChild(children, "m:fName");
      const e = findChild(children, "m:e");
      const fMl = fName ? ommlNodesToMathML(getChildren(fName, "m:fName")) : "";
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      out += `<mrow><mrow>${fMl}</mrow><mrow>${eMl}</mrow></mrow>`;
    } else if (tag === "m:limLow" || tag === "m:limUpp") {
      const e = findChild(children, "m:e");
      const lim = findChild(children, "m:lim");
      const eMl = e ? ommlNodesToMathML(getChildren(e, "m:e")) : "";
      const limMl = lim ? ommlNodesToMathML(getChildren(lim, "m:lim")) : "";
      const mTag = tag === "m:limLow" ? "munder" : "mover";
      out += `<${mTag}><mrow>${eMl}</mrow><mrow>${limMl}</mrow></${mTag}>`;
    } else if (tag === "m:m") {
      const rows = children.filter((c) => getTagName(c) === "m:mr");
      const rowsMl = rows
        .map((mr) => {
          const cells = getChildren(mr, "m:mr").filter((c) => getTagName(c) === "m:e");
          return `<mtr>${cells
            .map((cell) => `<mtd>${ommlNodesToMathML(getChildren(cell, "m:e"))}</mtd>`)
            .join("")}</mtr>`;
        })
        .join("");
      out += `<mtable>${rowsMl}</mtable>`;
    } else if (tag === "m:eqArr") {
      const eNodes = children.filter((c) => getTagName(c) === "m:e");
      const rowsMl = eNodes
        .map((en) => `<mtr><mtd>${ommlNodesToMathML(getChildren(en, "m:e"))}</mtd></mtr>`)
        .join("");
      out += `<mtable>${rowsMl}</mtable>`;
    } else {
      out += ommlNodesToMathML(children);
    }
  }
  return out;
}

function ommlToMathML(nodes: OrderedNode[]): string {
  const inner = ommlNodesToMathML(nodes).trim();
  if (!inner) return "";
  return `<math xmlns="http://www.w3.org/1998/Math/MathML" display="inline">${inner}</math>`;
}

/**
 * Convert Word OMML (m:oMath) node tree into readable math fallback string
 */
function ommlToReadableText(nodes: OrderedNode[]): string {
  let out = "";
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag || OMML_PR_TAGS.has(tag)) continue;
    const children = getChildren(node, tag);

    if (tag === "m:t") {
      out += extractTextContent(children);
    } else if (tag === "m:f") {
      const num = findChild(children, "m:num");
      const den = findChild(children, "m:den");
      const numText = num ? ommlToReadableText(getChildren(num, "m:num")) : "";
      const denText = den ? ommlToReadableText(getChildren(den, "m:den")) : "";
      out += `(${numText})/(${denText})`;
    } else if (tag === "m:sSup") {
      const e = findChild(children, "m:e");
      const sup = findChild(children, "m:sup");
      const eText = e ? ommlToReadableText(getChildren(e, "m:e")) : "";
      const supText = sup ? ommlToReadableText(getChildren(sup, "m:sup")) : "";
      out += `${eText}^(${supText})`;
    } else if (tag === "m:sSub") {
      const e = findChild(children, "m:e");
      const sub = findChild(children, "m:sub");
      const eText = e ? ommlToReadableText(getChildren(e, "m:e")) : "";
      const subText = sub ? ommlToReadableText(getChildren(sub, "m:sub")) : "";
      out += `${eText}_(${subText})`;
    } else if (tag === "m:sSubSup") {
      const e = findChild(children, "m:e");
      const sub = findChild(children, "m:sub");
      const sup = findChild(children, "m:sup");
      const eText = e ? ommlToReadableText(getChildren(e, "m:e")) : "";
      const subText = sub ? ommlToReadableText(getChildren(sub, "m:sub")) : "";
      const supText = sup ? ommlToReadableText(getChildren(sup, "m:sup")) : "";
      out += `${eText}_(${subText})^(${supText})`;
    } else if (tag === "m:bar") {
      const e = findChild(children, "m:e");
      const eText = e ? ommlToReadableText(getChildren(e, "m:e")) : "";
      out += `overline(${eText})`;
    } else if (tag === "m:rad") {
      const e = findChild(children, "m:e");
      const eText = e ? ommlToReadableText(getChildren(e, "m:e")) : "";
      out += `√(${eText})`;
    } else if (tag === "m:d") {
      const dPr = findChild(children, "m:dPr");
      const dPrKids = dPr ? getChildren(dPr, "m:dPr") : [];
      const begNode = findChild(dPrKids, "m:begChr");
      const endNode = findChild(dPrKids, "m:endChr");
      const beg = begNode ? getAttr(begNode, "m:val") ?? "(" : "(";
      const end = endNode ? getAttr(endNode, "m:val") ?? ")" : ")";
      const eNodes = children.filter((c) => getTagName(c) === "m:e");
      out += `${beg}${eNodes.map((en) => ommlToReadableText(getChildren(en, "m:e"))).join(", ")}${end}`;
    } else {
      out += ommlToReadableText(children);
    }
  }
  return out.trim();
}

function extractRunFlags(rPrNode: OrderedNode | undefined): string[] {
  if (!rPrNode) return [];
  const children = getChildren(rPrNode, "w:rPr");
  const flags: string[] = [];

  const bNode = findChild(children, "w:b");
  if (bNode) {
    const val = getAttr(bNode, "w:val");
    if (val !== "0" && val !== "false") flags.push("!b");
  }

  const iNode = findChild(children, "w:i");
  if (iNode) {
    const val = getAttr(iNode, "w:val");
    if (val !== "0" && val !== "false") flags.push("!i");
  }

  const uNode = findChild(children, "w:u");
  if (uNode) {
    const val = getAttr(uNode, "w:val");
    if (val && val !== "none") flags.push("!u");
  }

  const vertNode = findChild(children, "w:vertAlign");
  if (vertNode) {
    const val = getAttr(vertNode, "w:val");
    if (val === "subscript") flags.push("!sub");
    else if (val === "superscript") flags.push("!sup");
  }

  const hlNode = findChild(children, "w:highlight");
  if (hlNode) {
    const val = getAttr(hlNode, "w:val");
    if (val && val !== "none") flags.push("!hl");
  }

  const colorNode = findChild(children, "w:color");
  if (colorNode) {
    const val = (getAttr(colorNode, "w:val") || "").toUpperCase();
    if (val && val !== "AUTO" && val !== "000000" && val !== "FFFFFF") {
      flags.push("!cl");
    }
  }

  return flags;
}

interface Segment {
  kind: "text" | "raw";
  text: string;
  flagsKey: string;
}

function serializeSegments(segments: Segment[]): string {
  // Merge consecutive text segments with identical flagsKey
  const merged: Segment[] = [];
  for (const seg of segments) {
    const prev = merged[merged.length - 1];
    if (seg.kind === "text" && prev && prev.kind === "text" && prev.flagsKey === seg.flagsKey) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }

  let line = "";
  for (const seg of merged) {
    if (seg.kind === "raw" || !seg.flagsKey) {
      line += seg.text;
    } else if (!seg.text.trim() && seg.text.length > 0) {
      // Avoid wrapping pure whitespace in formatting tags
      line += seg.text;
    } else {
      line += `[${seg.flagsKey}:$${seg.text}$]`;
    }
  }
  return line;
}

export async function convertDocxToAzota(
  buffer: Buffer,
  originalFilename = "de-thi.docx"
): Promise<DocxConvertResult> {
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("Tệp .docx không hợp lệ (không tìm thấy word/document.xml).");
  }

  // Parse relationships (rId -> Target)
  const relMap = new Map<string, string>();
  const relsFile = zip.file("word/_rels/document.xml.rels");
  if (relsFile) {
    const relsXml = await relsFile.async("string");
    const relsObj = relsParser.parse(relsXml);
    const relList = relsObj?.Relationships?.Relationship;
    const arr = Array.isArray(relList) ? relList : relList ? [relList] : [];
    for (const r of arr) {
      if (r["@_Id"] && r["@_Target"]) {
        relMap.set(r["@_Id"], r["@_Target"]);
      }
    }
  }

  // Prepare upload folder for extracted images
  const batchId = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const savedMediaCache = new Map<
    string,
    { url: string; filename: string; isInlineMath: boolean }
  >();
  const inflightMedia = new Map<
    string,
    Promise<{ url: string; filename: string; isInlineMath: boolean } | null>
  >();

  const INLINE_SVG_MAX_BYTES = 16 * 1024;

  async function saveMediaByNormalized(
    normalized: string
  ): Promise<{ url: string; filename: string; isInlineMath: boolean } | null> {
    if (savedMediaCache.has(normalized)) {
      return savedMediaCache.get(normalized)!;
    }
    if (inflightMedia.has(normalized)) {
      return inflightMedia.get(normalized)!;
    }

    const mediaFile = zip.file(normalized);
    if (!mediaFile) return null;

    const promise = (async () => {
      const ext = (path.extname(normalized) || ".png").toLowerCase();
      const base = path.basename(normalized, path.extname(normalized)).replace(/[^a-zA-Z0-9_-]/g, "_");
      const fileBuf = await mediaFile.async("nodebuffer");

      let filename = `${base}${ext}`;
      let url: string;
      const isInlineMath = ext === ".wmf";
      if (ext === ".wmf") {
        const svg = wmfToSvg(fileBuf);
        if (svg) {
          filename = `${base}.svg`;
          const svgBuf = Buffer.from(svg, "utf8");
          if (svgBuf.length <= INLINE_SVG_MAX_BYTES) {
            // Inline small math formula SVGs as data URLs (0ms upload, instant render)
            url = `data:image/svg+xml;base64,${svgBuf.toString("base64")}`;
          } else {
            url = await uploadFile(`docx/${batchId}/${filename}`, svg, "image/svg+xml");
          }
        } else {
          url = await uploadFile(`docx/${batchId}/${filename}`, fileBuf);
        }
      } else if (ext === ".emf") {
        const pngBuf = emfToPng(fileBuf);
        if (pngBuf) {
          filename = `${base}.png`;
          url = await uploadFile(`docx/${batchId}/${filename}`, pngBuf, "image/png");
        } else {
          url = await uploadFile(`docx/${batchId}/${filename}`, fileBuf);
        }
      } else {
        url = await uploadFile(`docx/${batchId}/${filename}`, fileBuf);
      }

      const info = { url, filename, isInlineMath };
      savedMediaCache.set(normalized, info);
      return info;
    })();

    inflightMedia.set(normalized, promise);
    try {
      return await promise;
    } finally {
      inflightMedia.delete(normalized);
    }
  }

  async function saveMediaByRelId(
    rId: string
  ): Promise<{ url: string; filename: string; isInlineMath: boolean } | null> {
    const target = relMap.get(rId);
    if (!target) return null;
    const normalized = target.startsWith("/") ? target.slice(1) : `word/${target.replace(/^\.\//, "")}`;
    return saveMediaByNormalized(normalized);
  }

  const docXml = await docXmlFile.async("string");
  if (docXml.length > 30 * 1024 * 1024) {
    throw new Error("Nội dung XML trong tệp Word vượt quá giới hạn an toàn (30MB).");
  }

  // Pre-upload all media files referenced in document.xml in parallel (concurrency = 10)
  // so paragraph traversal hits savedMediaCache in 0ms instead of awaiting sequentially.
  const referencedMediaPaths = new Set<string>();
  const rIdMatches = docXml.matchAll(/r:(?:embed|id)="([^"]+)"/g);
  for (const m of rIdMatches) {
    const target = relMap.get(m[1]);
    if (!target) continue;
    const normalized = target.startsWith("/") ? target.slice(1) : `word/${target.replace(/^\.\//, "")}`;
    if (normalized.startsWith("word/media/") && zip.file(normalized)) {
      referencedMediaPaths.add(normalized);
    }
  }
  const mediaQueue = Array.from(referencedMediaPaths);
  const UPLOAD_CONCURRENCY = 10;
  for (let i = 0; i < mediaQueue.length; i += UPLOAD_CONCURRENCY) {
    await Promise.all(mediaQueue.slice(i, i + UPLOAD_CONCURRENCY).map((p) => saveMediaByNormalized(p)));
  }

  const parsedDoc = orderedParser.parse(docXml) as OrderedNode[];
  const docRoot = parsedDoc.find((n) => getTagName(n) === "w:document");
  const bodyNode = docRoot ? findChild(getChildren(docRoot, "w:document"), "w:body") : undefined;
  if (!bodyNode) {
    throw new Error("Không tìm thấy nội dung trong tệp Word.");
  }

  let assetCounter = 0;
  const assets: Record<string, DocxAsset> = {};

  function extractRunFont(rPrNode: OrderedNode | undefined): string {
    if (!rPrNode) return "";
    const rPrChildren = getChildren(rPrNode, "w:rPr");
    const rFonts = findChild(rPrChildren, "w:rFonts");
    if (!rFonts) return "";
    return (
      getAttr(rFonts, "w:ascii") ||
      getAttr(rFonts, "w:hAnsi") ||
      getAttr(rFonts, "w:cs") ||
      ""
    );
  }

  async function processRun(runNode: OrderedNode, segments: Segment[]) {
    const children = getChildren(runNode, "w:r");
    const rPr = findChild(children, "w:rPr");
    const flags = extractRunFlags(rPr);
    const flagsKey = flags.join("");
    const runFont = extractRunFont(rPr);

    for (const child of children) {
      const tag = getTagName(child);
      if (!tag || tag === "w:rPr") continue;

      if (tag === "w:t") {
        const rawText = extractTextContent(getChildren(child, "w:t"));
        const text = decodeDocxRunText(rawText, runFont);
        if (text) {
          segments.push({ kind: "text", text, flagsKey });
        }
      } else if (tag === "w:sym") {
        const symFont = getAttr(child, "w:font") || runFont || "Symbol";
        const symChar = getAttr(child, "w:char") || "";
        const decoded = decodeDocxSymTag(symFont, symChar);
        if (decoded) {
          segments.push({ kind: "text", text: decoded, flagsKey });
        }
      } else if (tag === "w:noBreakHyphen") {
        segments.push({ kind: "text", text: "-", flagsKey });
      } else if (tag === "w:tab") {
        segments.push({ kind: "raw", text: "\t", flagsKey: "" });
      } else if (tag === "w:br" || tag === "w:cr") {
        segments.push({ kind: "raw", text: "\n", flagsKey: "" });
      } else if (tag === "w:object") {
        // MathType / OLE equation object
        assetCounter += 1;
        const key = `mathtype_${assetCounter}`;
        const imagedataNodes = findAllDeep(getChildren(child, "w:object"), "v:imagedata");
        let mediaInfo: { url: string; filename: string } | null = null;
        for (const imgNode of imagedataNodes) {
          const rId = getAttr(imgNode, "r:id");
          if (rId) {
            mediaInfo = await saveMediaByRelId(rId);
            if (mediaInfo) break;
          }
        }
        assets[key] = {
          type: "mathtype",
          url: mediaInfo?.url,
          filename: mediaInfo?.filename,
          text: "[Công thức MathType]",
        };
        segments.push({ kind: "raw", text: `[!m:$${key}$]`, flagsKey: "" });
      } else if (tag === "w:drawing" || tag === "w:pict" || tag === "mc:AlternateContent") {
        // For mc:AlternateContent, prefer mc:Choice to avoid duplicating the same image from mc:Fallback
        let searchNodes = getChildren(child, tag);
        if (tag === "mc:AlternateContent") {
          const choice = findChild(searchNodes, "mc:Choice");
          const fallback = findChild(searchNodes, "mc:Fallback");
          searchNodes = choice
            ? getChildren(choice, "mc:Choice")
            : fallback
            ? getChildren(fallback, "mc:Fallback")
            : searchNodes;
        }

        const blips = findAllDeep(searchNodes, "a:blip");
        const vImgs = findAllDeep(searchNodes, "v:imagedata");
        const rIds: string[] = [];

        for (const b of blips) {
          const rId = getAttr(b, "r:embed") || getAttr(b, "r:link");
          if (rId && !rIds.includes(rId)) rIds.push(rId);
        }
        if (rIds.length === 0) {
          for (const v of vImgs) {
            const rId = getAttr(v, "r:id");
            if (rId && !rIds.includes(rId)) rIds.push(rId);
          }
        }

        for (const rId of rIds) {
          const mediaInfo = await saveMediaByRelId(rId);
          if (mediaInfo) {
            assetCounter += 1;
            if (mediaInfo.isInlineMath) {
              // Inline WMF formula wrapped in w:pict or w:drawing -> render inline as MathType
              const key = `mathtype_${assetCounter}`;
              assets[key] = {
                type: "mathtype",
                url: mediaInfo.url,
                filename: mediaInfo.filename,
                text: "[Công thức MathType]",
              };
              segments.push({ kind: "raw", text: `[!m:$${key}$]`, flagsKey: "" });
            } else {
              const key = `img_${assetCounter}`;
              assets[key] = {
                type: "image",
                url: mediaInfo.url,
                filename: mediaInfo.filename,
              };
              segments.push({ kind: "raw", text: `[img:$${key}$]`, flagsKey: "" });
            }
          }
        }
      }
    }
  }

  async function processParagraph(pNode: OrderedNode): Promise<string> {
    const children = getChildren(pNode, "w:p");
    const segments: Segment[] = [];

    for (const child of children) {
      const tag = getTagName(child);
      if (!tag) continue;

      if (tag === "w:r") {
        await processRun(child, segments);
      } else if (tag === "w:hyperlink" || tag === "w:smartTag" || tag === "w:ins") {
        const innerRuns = findAllDeep(getChildren(child, tag), "w:r");
        for (const r of innerRuns) {
          await processRun(r, segments);
        }
      } else if (tag === "m:oMathPara" || tag === "m:oMath") {
        const mathNodes =
          tag === "m:oMath" ? [child] : findAllDeep(getChildren(child, tag), "m:oMath");
        for (const mNode of mathNodes) {
          assetCounter += 1;
          const key = `mathml_${assetCounter}`;
          const mChildren = getChildren(mNode, "m:oMath");
          const readable = ommlToReadableText(mChildren);
          const mathml = ommlToMathML(mChildren);
          assets[key] = {
            type: "mathml",
            text: readable || "∑",
            ...(mathml ? { mathml } : {}),
          };
          segments.push({ kind: "raw", text: `[!m:$${key}$]`, flagsKey: "" });
        }
      }
    }

    return serializeSegments(segments);
  }

  function stripTagsSimple(s: string): string {
    return s.replace(/\[(?:![a-z]+)+:\$([\s\S]*?)\$\]/g, "$1").trim();
  }

  async function processTable(tblNode: OrderedNode): Promise<string[]> {
    const rows = getChildren(tblNode, "w:tbl").filter((c) => getTagName(c) === "w:tr");
    const rawGrid: string[][] = [];

    for (const row of rows) {
      const cells = getChildren(row, "w:tr").filter((c) => getTagName(c) === "w:tc");
      const rowCells: string[] = [];
      for (const cell of cells) {
        const cellLines: string[] = [];
        for (const cellChild of getChildren(cell, "w:tc")) {
          const tag = getTagName(cellChild);
          if (tag === "w:p") {
            const text = await processParagraph(cellChild);
            if (text.trim()) cellLines.push(text);
          }
        }
        rowCells.push(cellLines.join("\n"));
      }
      rawGrid.push(rowCells);
    }

    if (rawGrid.length >= 2) {
      const header = rawGrid[0].map((c) => stripTagsSimple(c).toLowerCase());

      // Case 1: Answer key table with 2-column groups: Câu | Đáp án | Câu | Đáp án ...
      if (header[0] === "câu" && header[1]?.includes("đáp án")) {
        const pairs: Array<{ num: number; ans: string }> = [];
        for (let r = 1; r < rawGrid.length; r++) {
          const row = rawGrid[r].map(stripTagsSimple);
          for (let c = 0; c + 1 < row.length; c += 2) {
            const num = Number(row[c]);
            const ans = row[c + 1];
            if (!Number.isNaN(num) && num > 0 && ans) {
              pairs.push({ num, ans });
            }
          }
        }
        if (pairs.length > 0) {
          pairs.sort((a, b) => a.num - b.num);
          return pairs.map((p) => `Câu ${p.num}. ${p.ans}`);
        }
      }

      // Case 2: True/False answer key table: Câu | Lệnh hỏi | Đáp án (Đ/S) | Câu | Lệnh hỏi | Đáp án (Đ/S)
      if (header[0] === "câu" && header[1]?.includes("lệnh hỏi")) {
        const numGroups = Math.floor(header.length / 3);
        const activeNums: number[] = new Array(numGroups).fill(0);
        const tfMap = new Map<number, string[]>();

        for (let r = 1; r < rawGrid.length; r++) {
          const row = rawGrid[r].map(stripTagsSimple);
          for (let g = 0; g < numGroups; g++) {
            const base = g * 3;
            const c0 = row[base] || "";
            const c1 = row[base + 1] || "";
            const c2 = row[base + 2] || "";
            const maybeNum = Number(c0);
            if (c0 && !Number.isNaN(maybeNum) && maybeNum > 0) {
              activeNums[g] = maybeNum;
            }
            const curNum = activeNums[g];
            if (curNum > 0 && c1 && c2) {
              if (!tfMap.has(curNum)) tfMap.set(curNum, []);
              tfMap.get(curNum)!.push(`${c1} ${c2}`);
            }
          }
        }

        if (tfMap.size > 0) {
          return [...tfMap.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([num, items]) => `Câu ${num}. ${items.join("  ")}`);
        }
      }
    }

    // Case 3: Rich data table (e.g. Geography climate/hydrology tables, History timelines, Biology experiment tables)
    const maxCols = rawGrid.reduce((m, r) => Math.max(m, r.length), 0);
    const looksLikeOptionLayout = rawGrid.some((row) =>
      row.some((c) => /^[A-D][.)]\s+/i.test(stripTagsSimple(c)))
    );
    if (rawGrid.length >= 2 && maxCols >= 2 && !looksLikeOptionLayout) {
      const tableLines: string[] = ["[[TBL]]"];
      for (const rowCells of rawGrid) {
        const padded = [...rowCells];
        while (padded.length < maxCols) padded.push("");
        const serializedRow = padded
          .map((cell) =>
            cell
              .replace(/\n+/g, " ")
              .replace(/\|\|/g, "|")
              .trim()
          )
          .join(" || ");
        tableLines.push(serializedRow);
      }
      tableLines.push("[[/TBL]]");
      return tableLines;
    }

    const lines: string[] = [];
    for (const rowCells of rawGrid) {
      const joined = rowCells.filter((t) => t.trim()).join("\t");
      if (joined.trim()) {
        lines.push(joined);
      }
    }
    return lines;
  }

  const lines: string[] = [];
  for (const node of getChildren(bodyNode, "w:body")) {
    const tag = getTagName(node);
    if (tag === "w:p") {
      const line = await processParagraph(node);
      if (line.trim() !== "") {
        lines.push(line);
      }
    } else if (tag === "w:tbl") {
      const tblLines = await processTable(node);
      lines.push(...tblLines);
    }
  }

  const cleanTitle = originalFilename.replace(/\.docx$/i, "").trim() || "Đề thi mới";

  return {
    title: cleanTitle,
    markup: lines.join("\n"),
    assets,
  };
}
