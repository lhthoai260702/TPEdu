import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import path from "path";
import crypto from "crypto";
import { wmfToSvg } from "./wmf-to-svg";
import { uploadFile } from "./storage";

export interface DocxAsset {
  type: "image" | "mathml" | "mathtype";
  url?: string;
  text?: string;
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

/**
 * Convert Word OMML (m:oMath) node tree into readable math string
 */
function ommlToReadableText(nodes: OrderedNode[]): string {
  let out = "";
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag) continue;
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
    } else if (tag === "m:rad") {
      const e = findChild(children, "m:e");
      const eText = e ? ommlToReadableText(getChildren(e, "m:e")) : "";
      out += `√(${eText})`;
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
  const savedMediaCache = new Map<string, { url: string; filename: string }>();
  const inflightMedia = new Map<string, Promise<{ url: string; filename: string } | null>>();

  const INLINE_SVG_MAX_BYTES = 16 * 1024;

  async function saveMediaByNormalized(normalized: string): Promise<{ url: string; filename: string } | null> {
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
      } else {
        url = await uploadFile(`docx/${batchId}/${filename}`, fileBuf);
      }

      const info = { url, filename };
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

  async function saveMediaByRelId(rId: string): Promise<{ url: string; filename: string } | null> {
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

  async function processRun(runNode: OrderedNode, segments: Segment[]) {
    const children = getChildren(runNode, "w:r");
    const rPr = findChild(children, "w:rPr");
    const flags = extractRunFlags(rPr);
    const flagsKey = flags.join("");

    for (const child of children) {
      const tag = getTagName(child);
      if (!tag || tag === "w:rPr") continue;

      if (tag === "w:t") {
        const text = extractTextContent(getChildren(child, "w:t"));
        if (text) {
          segments.push({ kind: "text", text, flagsKey });
        }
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
          const readable = ommlToReadableText(getChildren(mNode, "m:oMath"));
          assets[key] = {
            type: "mathml",
            text: readable || "∑",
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
