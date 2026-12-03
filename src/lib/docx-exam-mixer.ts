import JSZip from "jszip";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import * as XLSX from "xlsx";
import crypto from "crypto";
import fs from "fs";
import path from "path";

export type MixPartType = "multiple_choice" | "true_false" | "short_answer" | "essay";

export type ExamMixFormat = "grade_12" | "grade_10_11" | "english";

export interface ExamMixMetadata {
  department: string; // Sở/ Phòng GD
  school: string; // Trường
  examName: string; // Kì kiểm tra
  academicYear?: string; // Năm học (tùy chọn)
  subject: string; // Môn học
  duration: string; // Thời gian (vd: "45" hoặc "45 phút")
  examCodes: string[]; // Danh sách mã đề cần trộn (vd: ["101", "102", "103", "104"])
  format?: ExamMixFormat; // Định dạng đề: "grade_12" (QM 2025) hoặc "grade_10_11" (có Tự luận)
}

export interface ParsedQuestionPreview {
  partIndex: number;
  partType: MixPartType;
  number: number;
  stemPreview: string;
  optionsPreview?: Array<{ label: string; text: string; isCorrect: boolean }>;
  answerSummary: string;
  hasWarning: boolean;
  warningMessage?: string;
}

export interface ParsedPartPreview {
  index: number;
  title: string;
  type: MixPartType;
  shuffleMode: number; // 0, 1, 2, 3
  questionCount: number;
}

export interface ParsedExamPreview {
  parts: ParsedPartPreview[];
  questions: ParsedQuestionPreview[];
  totalQuestions: number;
  counts: {
    multiple_choice: number;
    true_false: number;
    short_answer: number;
    essay: number;
  };
  detectedFormat: ExamMixFormat;
  warnings: string[];
}

type OrderedNode = Record<string, unknown> & {
  ":@"?: Record<string, string>;
};

const xmlParserOptions = {
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
};

const xmlParser = new XMLParser(xmlParserOptions);

const xmlBuilder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  preserveOrder: true,
  suppressEmptyNode: true,
  format: false,
});

function cloneDeep<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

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

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parseXmlFragment(xml: string): OrderedNode[] {
  return xmlParser.parse(xml) as OrderedNode[];
}

function parseSingleNode(xml: string): OrderedNode {
  const arr = parseXmlFragment(xml);
  return arr[0];
}

interface RunStyleMarks {
  bold: boolean;
  underline: boolean;
  highlight: boolean;
  color: string | null; // uppercase hex without #, null if auto/000000/FFFFFF
}

function inspectRPrMarks(rPrNode: OrderedNode | undefined): RunStyleMarks {
  if (!rPrNode) {
    return { bold: false, underline: false, highlight: false, color: null };
  }
  const kids = getChildren(rPrNode, "w:rPr");
  let bold = false;
  let underline = false;
  let highlight = false;
  let color: string | null = null;

  const bNode = findChild(kids, "w:b");
  if (bNode) {
    const v = getAttr(bNode, "w:val");
    if (v !== "0" && v !== "false") bold = true;
  }

  const uNode = findChild(kids, "w:u");
  if (uNode) {
    const v = getAttr(uNode, "w:val");
    if (v && v !== "none") underline = true;
  }

  const hlNode = findChild(kids, "w:highlight");
  if (hlNode) {
    const v = getAttr(hlNode, "w:val");
    if (v && v !== "none") highlight = true;
  }

  const cNode = findChild(kids, "w:color");
  if (cNode) {
    const v = (getAttr(cNode, "w:val") || "").replace(/^#/, "").toUpperCase();
    if (v && v !== "AUTO" && v !== "000000" && v !== "FFFFFF") {
      color = v;
    }
  }

  return { bold, underline, highlight, color };
}

function isRedHex(hex: string | null): boolean {
  if (!hex || hex.length !== 6) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  return r >= 150 && g <= 80 && b <= 80;
}

/**
 * Virtual token stream representing every inline character/tab/break/object in a w:p.
 * Allows regex matching & slicing across arbitrary Word run boundaries while
 * preserving 100% of formatting, subscripts, superscripts, OMML, images & MathType objects.
 */
interface InlineToken {
  kind: "char" | "tab" | "br" | "run_opaque" | "para_opaque";
  ch: string; // single char in virtualText ('\uFFFC' for opaque nodes)
  rPr?: OrderedNode;
  rPrKey: string;
  opaqueNode?: OrderedNode;
}

interface ParagraphStream {
  pPr?: OrderedNode;
  tokens: InlineToken[];
  virtualText: string;
}

function extractTextFromNode(nodes: OrderedNode[]): string {
  let out = "";
  for (const n of nodes) {
    if (typeof n["#text"] === "string") {
      out += n["#text"];
    }
    const tag = getTagName(n);
    if (tag) {
      out += extractTextFromNode(getChildren(n, tag));
    }
  }
  return out;
}

function collectRunTokens(runNode: OrderedNode, tokens: InlineToken[]): void {
  const children = getChildren(runNode, "w:r");
  const rPr = findChild(children, "w:rPr");
  const rPrKey = rPr ? JSON.stringify(rPr) : "";

  for (const child of children) {
    const tag = getTagName(child);
    if (!tag || tag === "w:rPr" || tag === "w:lastRenderedPageBreak") continue;

    if (tag === "w:t") {
      const txt = extractTextFromNode(getChildren(child, "w:t"));
      for (let i = 0; i < txt.length; i++) {
        tokens.push({
          kind: "char",
          ch: txt[i],
          rPr,
          rPrKey,
        });
      }
    } else if (tag === "w:tab") {
      tokens.push({
        kind: "tab",
        ch: "\t",
        rPr,
        rPrKey,
      });
    } else if (tag === "w:br" || tag === "w:cr") {
      tokens.push({
        kind: "br",
        ch: "\n",
        rPr,
        rPrKey,
        opaqueNode: cloneDeep(child),
      });
    } else if (tag === "w:noBreakHyphen") {
      tokens.push({
        kind: "char",
        ch: "-",
        rPr,
        rPrKey,
      });
    } else {
      // w:object, w:drawing, w:pict, mc:AlternateContent, w:sym, etc.
      tokens.push({
        kind: "run_opaque",
        ch: "\uFFFC",
        rPr,
        rPrKey,
        opaqueNode: cloneDeep(child),
      });
    }
  }
}

function buildParagraphStream(pNode: OrderedNode): ParagraphStream {
  const children = getChildren(pNode, "w:p");
  const pPr = findChild(children, "w:pPr");
  const tokens: InlineToken[] = [];

  for (const child of children) {
    const tag = getTagName(child);
    if (!tag) continue;
    if (
      tag === "w:pPr" ||
      tag === "w:bookmarkStart" ||
      tag === "w:bookmarkEnd" ||
      tag === "w:proofErr" ||
      tag === "w:permStart" ||
      tag === "w:permEnd"
    ) {
      continue;
    }

    if (tag === "w:r") {
      collectRunTokens(child, tokens);
    } else if (tag === "w:hyperlink" || tag === "w:smartTag" || tag === "w:ins") {
      const inner = getChildren(child, tag);
      for (const sub of inner) {
        const subTag = getTagName(sub);
        if (subTag === "w:r") {
          collectRunTokens(sub, tokens);
        } else if (subTag === "m:oMath" || subTag === "m:oMathPara") {
          tokens.push({
            kind: "para_opaque",
            ch: "\uFFFC",
            rPrKey: "",
            opaqueNode: cloneDeep(sub),
          });
        }
      }
    } else if (tag === "m:oMath" || tag === "m:oMathPara") {
      tokens.push({
        kind: "para_opaque",
        ch: "\uFFFC",
        rPrKey: "",
        opaqueNode: cloneDeep(child),
      });
    }
  }

  const virtualText = tokens.map((t) => t.ch).join("");
  return { pPr: pPr ? cloneDeep(pPr) : undefined, tokens, virtualText };
}

function getStreamMarksInRange(tokens: InlineToken[], start: number, end: number): RunStyleMarks {
  let bold = false;
  let underline = false;
  let highlight = false;
  let color: string | null = null;

  for (let i = Math.max(0, start); i < Math.min(tokens.length, end); i++) {
    const tok = tokens[i];
    if (tok.kind !== "char") continue;
    if (!tok.ch.trim()) continue;
    const m = inspectRPrMarks(tok.rPr);
    if (m.bold) bold = true;
    if (m.underline) underline = true;
    if (m.highlight) highlight = true;
    if (m.color && !color) color = m.color;
  }

  return { bold, underline, highlight, color };
}

/**
 * Clean an rPr node for student-printable output:
 * - Times New Roman 12pt (sz=24), black color (000000)
 * - Removes w:highlight, w:shd
 * - Preserves bold, italic, vertAlign (sub/sup), strike, underline (in body content)
 */
function normalizeRPrForOutput(rPr: OrderedNode | undefined): OrderedNode {
  const kept: OrderedNode[] = [];
  if (rPr) {
    for (const child of getChildren(rPr, "w:rPr")) {
      const tag = getTagName(child);
      if (!tag) continue;
      if (
        tag === "w:rFonts" ||
        tag === "w:sz" ||
        tag === "w:szCs" ||
        tag === "w:color" ||
        tag === "w:highlight" ||
        tag === "w:shd" ||
        tag === "w:rStyle" ||
        tag === "w:lang"
      ) {
        continue;
      }
      kept.push(cloneDeep(child));
    }
  }

  return {
    "w:rPr": [
      {
        "w:rFonts": [],
        ":@": {
          "@_w:ascii": "Times New Roman",
          "@_w:hAnsi": "Times New Roman",
          "@_w:cs": "Times New Roman",
        },
      },
      ...kept,
      { "w:color": [], ":@": { "@_w:val": "000000" } },
      { "w:sz": [], ":@": { "@_w:val": "24" } },
      { "w:szCs": [], ":@": { "@_w:val": "24" } },
    ],
  };
}

function trimTokens(tokens: InlineToken[]): InlineToken[] {
  let start = 0;
  let end = tokens.length;

  while (start < end) {
    const t = tokens[start];
    if (t.kind === "tab" || (t.kind === "char" && /[\s\u00a0]/.test(t.ch))) {
      start++;
    } else {
      break;
    }
  }
  while (end > start) {
    const t = tokens[end - 1];
    if (t.kind === "tab" || (t.kind === "char" && /[\s\u00a0]/.test(t.ch))) {
      end--;
    } else {
      break;
    }
  }

  return tokens.slice(start, end);
}

function tokensToInlineNodes(tokens: InlineToken[]): OrderedNode[] {
  const nodes: OrderedNode[] = [];
  let textBuf = "";
  let currentRPr: OrderedNode | undefined;
  let currentKey: string | null = null;

  function flushText() {
    if (!textBuf) return;
    const tNode: OrderedNode = {
      "w:t": [{ "#text": textBuf }],
      ":@": { "@_xml:space": "preserve" },
    };
    nodes.push({
      "w:r": [normalizeRPrForOutput(currentRPr), tNode],
    });
    textBuf = "";
    currentKey = null;
  }

  for (const tok of tokens) {
    if (tok.kind === "char") {
      if (currentKey !== null && currentKey === tok.rPrKey) {
        textBuf += tok.ch;
      } else {
        flushText();
        textBuf = tok.ch;
        currentRPr = tok.rPr;
        currentKey = tok.rPrKey;
      }
    } else if (tok.kind === "tab") {
      flushText();
      nodes.push({
        "w:r": [normalizeRPrForOutput(tok.rPr), { "w:tab": [] }],
      });
    } else if (tok.kind === "br") {
      flushText();
      nodes.push({
        "w:r": [
          normalizeRPrForOutput(tok.rPr),
          tok.opaqueNode ? cloneDeep(tok.opaqueNode) : { "w:br": [] },
        ],
      });
    } else if (tok.kind === "run_opaque" && tok.opaqueNode) {
      flushText();
      nodes.push({
        "w:r": [normalizeRPrForOutput(tok.rPr), cloneDeep(tok.opaqueNode)],
      });
    } else if (tok.kind === "para_opaque" && tok.opaqueNode) {
      flushText();
      nodes.push(cloneDeep(tok.opaqueNode));
    }
  }

  flushText();
  return nodes;
}

function tokensPlainText(tokens: InlineToken[]): string {
  let out = "";
  for (const t of tokens) {
    if (t.kind === "char") out += t.ch;
    else if (t.kind === "tab") out += " ";
    else if (t.kind === "br") out += " ";
    else if (t.kind === "para_opaque" && t.opaqueNode) {
      const txt = extractTextFromNode([t.opaqueNode]).trim();
      out += txt || "[Công thức]";
    } else {
      out += "[Hình]";
    }
  }
  return out.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function tokensHasOpaqueMedia(tokens: InlineToken[]): boolean {
  return tokens.some((t) => t.kind === "run_opaque" || t.kind === "para_opaque" || t.kind === "br");
}

function normalizeNodeTreeForOutput(node: OrderedNode): OrderedNode {
  const cloned = cloneDeep(node);
  const tag = getTagName(cloned);
  if (!tag) return cloned;

  if (tag === "w:p") {
    const stream = buildParagraphStream(cloned);
    const pChildren: OrderedNode[] = [];
    if (stream.pPr) {
      // Keep original alignment/indent/spacing, strip proof/rsid noise
      const cleanedPPrChildren = getChildren(stream.pPr, "w:pPr").filter((c) => {
        const ct = getTagName(c);
        return ct !== "w:rPr";
      });
      if (cleanedPPrChildren.length > 0) {
        pChildren.push({ "w:pPr": cleanedPPrChildren });
      }
    }
    pChildren.push(...tokensToInlineNodes(stream.tokens));
    return { "w:p": pChildren };
  }

  if (tag === "w:tbl") {
    // Recursively clean paragraphs inside table cells while keeping table borders & structure intact
    const cleanInside = (n: OrderedNode): OrderedNode => {
      const t = getTagName(n);
      if (!t) return n;
      if (t === "w:p") return normalizeNodeTreeForOutput(n);
      const kids = getChildren(n, t);
      if (kids.length === 0) return n;
      const filtered = kids
        .filter((k) => {
          const kt = getTagName(k);
          return kt !== "w:bookmarkStart" && kt !== "w:bookmarkEnd" && kt !== "w:proofErr";
        })
        .map(cleanInside);
      return { ...n, [t]: filtered };
    };
    return cleanInside(cloned);
  }

  return cloned;
}

interface ParsedOption {
  originalLabel: string; // "A".."D" or "a".."d"
  firstLineTokens: InlineToken[];
  extraNodes: OrderedNode[]; // rare multi-paragraph option continuation
  labelMarks: RunStyleMarks;
  contentMarks: RunStyleMarks;
  hasStarPrefix: boolean;
  isCorrect: boolean;
  plainText: string;
}

interface ParsedQuestion {
  originalNumber: number;
  partType: MixPartType;
  firstStemTokens: InlineToken[];
  firstStemPPr?: OrderedNode;
  extraStemNodes: OrderedNode[]; // subsequent w:p / w:tbl before options
  options: ParsedOption[];
  correctMcIndex: number; // 0..3 or -1 if unknown
  tfAnswers: Array<"D" | "S">; // length 4 for true_false
  shortAnswer: string; // for short_answer
  isMatchingAnswerOnly?: boolean; // e.g. <#g0> "Question 37. A" with shared A/B/C/D options in introNodes
  warning?: string;
}

interface ParsedPart {
  index: number;
  type: MixPartType;
  shuffleMode: number; // 0=none, 1=q only, 2=opt only, 3=q+opt
  headerNode: OrderedNode | null;
  introNodes: OrderedNode[]; // instruction / reading passage / shared options before questions
  isGroupOnly?: boolean; // true for English <gN> groups without PHẦN header
  titleText: string;
  questions: ParsedQuestion[];
}

interface ParsedDocument {
  zip: JSZip;
  docRootAttrs: Record<string, string>;
  sectPrNode: OrderedNode | null;
  parts: ParsedPart[];
  questionLabelPrefix: "Câu" | "Question";
  continuousNumbering: boolean;
  warnings: string[];
}

function detectPartType(headerText: string): MixPartType {
  const lower = headerText.toLowerCase();
  if (lower.includes("tự luận")) {
    return "essay";
  }
  if (lower.includes("đúng sai") || lower.includes("đúng/sai") || lower.includes("đúng - sai")) {
    return "true_false";
  }
  if (lower.includes("trả lời ngắn") || lower.includes("điền khuyết")) {
    return "short_answer";
  }
  if (lower.includes("nhiều phương án") || lower.includes("chọn một")) {
    return "multiple_choice";
  }
  const m = headerText.match(/PHẦN\s+(IV|III|II|I|\d+)/i);
  const code = (m?.[1] || "I").toUpperCase();
  if (code === "IV" || code === "4") return "essay";
  if (code === "II" || code === "2") return "true_false";
  if (code === "III" || code === "3") return "short_answer";
  return "multiple_choice";
}

function defaultShuffleModeForPart(type: MixPartType): number {
  if (type === "essay") return 0;
  return type === "short_answer" ? 1 : 3;
}

interface McLabelMatch {
  letter: string;
  matchStart: number; // start of delimiter before letter
  labelStart: number; // start of the letter itself
  labelEnd: number; // end of "A." (before trailing space)
  contentStart: number; // after "A. "
  hasStar: boolean;
}

/**
 * Find A., B., C., D. option markers inside a single paragraph's virtual text.
 * Supports:
 * - Single option per line: "\tA. content"
 * - 2 options per line: "\tA. content1\tB. content2"
 * - 4 options per line: "\tA. c1\tB. c2   C. c3   D. c4"
 * Enforces sequential letter progression from `expectedNextIdx` (0=A..3=D) so
 * stray capital letters inside prose are not misclassified.
 */
function findMcLabelsInParagraph(virtualText: string, expectedNextIdx: number): McLabelMatch[] {
  const letters = ["A", "B", "C", "D"];
  if (expectedNextIdx >= 4) return [];

  // Must start with the expected next letter (after optional whitespace/tabs and optional * or #)
  const expectedLetter = letters[expectedNextIdx];
  const startRe = new RegExp(
    `^[\\s\\u00a0\\t]*([*#])?(${expectedLetter})\\.(?=[\\s\\u00a0\\t]|$|\\uFFFC|[a-zA-Z0-9"'(\\[])`
  );
  const startMatch = startRe.exec(virtualText);
  if (!startMatch) return [];

  const matches: McLabelMatch[] = [];
  const starOffset = startMatch[1] ? 1 : 0;
  const letterPos = startMatch[0].length - 2; // position of letter before "."
  let afterDot = startMatch[0].length;
  while (afterDot < virtualText.length && /[\s\u00a0\t]/.test(virtualText[afterDot])) {
    afterDot++;
  }

  matches.push({
    letter: expectedLetter,
    matchStart: 0,
    labelStart: letterPos,
    labelEnd: letterPos + 2,
    contentStart: afterDot,
    hasStar: starOffset > 0,
  });

  // Search for subsequent sequential letters on the SAME line (preceded by tab or 2+ spaces)
  let searchFrom = afterDot;
  for (let nextIdx = expectedNextIdx + 1; nextIdx < 4; nextIdx++) {
    const nextLetter = letters[nextIdx];
    const sub = virtualText.slice(searchFrom);
    // Delimiter: tab (with optional spaces) OR 2+ spaces (regular or NBSP)
    const nextRe = new RegExp(
      `(?:\\t[ \\u00a0]*|[ \\u00a0]{2,})([*#])?(${nextLetter})\\.(?=[\\s\\u00a0\\t]|$|\\uFFFC|[a-zA-Z0-9"'(\\[])`
    );
    const m = nextRe.exec(sub);
    if (!m) break;

    const absMatchStart = searchFrom + m.index;
    const absEndOfDot = absMatchStart + m[0].length;
    const absLetterPos = absEndOfDot - 2;
    let absContentStart = absEndOfDot;
    while (absContentStart < virtualText.length && /[\s\u00a0\t]/.test(virtualText[absContentStart])) {
      absContentStart++;
    }

    matches.push({
      letter: nextLetter,
      matchStart: absMatchStart,
      labelStart: absLetterPos,
      labelEnd: absEndOfDot,
      contentStart: absContentStart,
      hasStar: Boolean(m[1]),
    });

    searchFrom = absContentStart;
  }

  return matches;
}

function hasNumPr(pNode: OrderedNode): boolean {
  const children = getChildren(pNode, "w:p");
  const pPr = findChild(children, "w:pPr");
  if (!pPr) return false;
  return Boolean(findChild(getChildren(pPr, "w:pPr"), "w:numPr"));
}

function parseMultipleChoiceQuestion(
  originalNumber: number,
  bodyNodes: OrderedNode[]
): ParsedQuestion {
  const firstNode = bodyNodes[0];
  const firstStream = buildParagraphStream(firstNode);
  const qMatch = firstStream.virtualText.match(
    /^[\s\u00a0\t]*(?:Câu|Question)\s+\d+\s*[:.)][\s\u00a0\t]*/i
  );
  const stemStartIdx = qMatch ? qMatch[0].length : 0;
  const remainingFirstTokens = firstStream.tokens.slice(stemStartIdx);
  const remainingFirstText = firstStream.virtualText.slice(stemStartIdx);

  // Case A: Matching / shared-bank question like "<#g0>" -> "Question 37. A"
  const matchingAnsOnly = remainingFirstText.replace(/\u00a0/g, " ").trim().match(/^([A-D])$/i);
  if (matchingAnsOnly && bodyNodes.length === 1) {
    const letters = ["A", "B", "C", "D"];
    const ansLetter = matchingAnsOnly[1].toUpperCase();
    const correctIdx = letters.indexOf(ansLetter);
    return {
      originalNumber,
      partType: "multiple_choice",
      firstStemTokens: [],
      firstStemPPr: firstStream.pPr,
      extraStemNodes: [],
      options: [],
      correctMcIndex: correctIdx,
      tfAnswers: [],
      shortAnswer: "",
      isMatchingAnswerOnly: true,
    };
  }

  let firstStemTokens = trimTokens(remainingFirstTokens);
  const extraStemNodes: OrderedNode[] = [];
  const options: ParsedOption[] = [];

  // Case B: Inline options right on the same paragraph as "Question 1. A. ... B. ... C. ... D. ..."
  const inlineFirstLabels = findMcLabelsInParagraph(remainingFirstText, 0);
  if (inlineFirstLabels.length > 0) {
    firstStemTokens = [];
    for (let mIdx = 0; mIdx < inlineFirstLabels.length; mIdx++) {
      const cur = inlineFirstLabels[mIdx];
      const next = inlineFirstLabels[mIdx + 1];
      const sliceEnd = next ? next.matchStart : remainingFirstTokens.length;
      const optTokens = trimTokens(remainingFirstTokens.slice(cur.contentStart, sliceEnd));
      const labelMarks = getStreamMarksInRange(remainingFirstTokens, cur.labelStart, cur.labelEnd);
      const contentMarks = getStreamMarksInRange(remainingFirstTokens, cur.contentStart, sliceEnd);

      options.push({
        originalLabel: cur.letter,
        firstLineTokens: optTokens,
        extraNodes: [],
        labelMarks,
        contentMarks,
        hasStarPrefix: cur.hasStar,
        isCorrect: false,
        plainText: tokensPlainText(optTokens),
      });
    }
  }

  let autoNumCount = 0;
  const mcLetters = ["A", "B", "C", "D"];

  for (let i = 1; i < bodyNodes.length; i++) {
    const node = bodyNodes[i];
    const tag = getTagName(node);

    if (tag !== "w:p") {
      if (options.length === 0) {
        extraStemNodes.push(cloneDeep(node));
      } else {
        options[options.length - 1].extraNodes.push(cloneDeep(node));
      }
      continue;
    }

    const stream = buildParagraphStream(node);
    if (!stream.virtualText.trim() && !tokensHasOpaqueMedia(stream.tokens)) {
      continue;
    }

    const labelMatches = findMcLabelsInParagraph(stream.virtualText, options.length);
    if (labelMatches.length > 0) {
      for (let mIdx = 0; mIdx < labelMatches.length; mIdx++) {
        const cur = labelMatches[mIdx];
        const next = labelMatches[mIdx + 1];
        const sliceEnd = next ? next.matchStart : stream.tokens.length;
        const optTokens = trimTokens(stream.tokens.slice(cur.contentStart, sliceEnd));
        const labelMarks = getStreamMarksInRange(stream.tokens, cur.labelStart, cur.labelEnd);
        const contentMarks = getStreamMarksInRange(stream.tokens, cur.contentStart, sliceEnd);

        options.push({
          originalLabel: cur.letter,
          firstLineTokens: optTokens,
          extraNodes: [],
          labelMarks,
          contentMarks,
          hasStarPrefix: cur.hasStar,
          isCorrect: false,
          plainText: tokensPlainText(optTokens),
        });
      }
    } else if (hasNumPr(node) && options.length < 4) {
      // Word auto-numbered list option (e.g. A., B., C., D. via w:numPr), possibly with a second literal option after TAB (e.g. "\tC. ...")
      const autoLabel = mcLetters[autoNumCount] || mcLetters[options.length] || "A";
      autoNumCount += 1;

      const trailingLiteralRe =
        /(?:\t[ \u00a0]*|[ \u00a0]{2,})([*#])?([B-D])\.(?=[\s\u00a0\t]|$|\uFFFC|[a-zA-Z0-9"'(\[])/;
      const trailingMatch = trailingLiteralRe.exec(stream.virtualText);

      if (trailingMatch) {
        const firstSliceEnd = trailingMatch.index;
        const firstOptTokens = trimTokens(stream.tokens.slice(0, firstSliceEnd));
        const firstContentMarks = getStreamMarksInRange(stream.tokens, 0, firstSliceEnd);
        options.push({
          originalLabel: autoLabel,
          firstLineTokens: firstOptTokens,
          extraNodes: [],
          labelMarks: { bold: false, underline: false, highlight: false, color: null },
          contentMarks: firstContentMarks,
          hasStarPrefix: false,
          isCorrect: false,
          plainText: tokensPlainText(firstOptTokens),
        });

        const secondLetter = trailingMatch[2];
        const absEndOfDot = trailingMatch.index + trailingMatch[0].length;
        const absLetterPos = absEndOfDot - 2;
        let absContentStart = absEndOfDot;
        while (
          absContentStart < stream.virtualText.length &&
          /[\s\u00a0\t]/.test(stream.virtualText[absContentStart])
        ) {
          absContentStart++;
        }
        const secondOptTokens = trimTokens(stream.tokens.slice(absContentStart));
        const secondLabelMarks = getStreamMarksInRange(stream.tokens, absLetterPos, absEndOfDot);
        const secondContentMarks = getStreamMarksInRange(
          stream.tokens,
          absContentStart,
          stream.tokens.length
        );
        options.push({
          originalLabel: secondLetter,
          firstLineTokens: secondOptTokens,
          extraNodes: [],
          labelMarks: secondLabelMarks,
          contentMarks: secondContentMarks,
          hasStarPrefix: Boolean(trailingMatch[1]),
          isCorrect: false,
          plainText: tokensPlainText(secondOptTokens),
        });
      } else {
        const optTokens = trimTokens(stream.tokens);
        const contentMarks = getStreamMarksInRange(stream.tokens, 0, stream.tokens.length);
        options.push({
          originalLabel: autoLabel,
          firstLineTokens: optTokens,
          extraNodes: [],
          labelMarks: { bold: false, underline: false, highlight: false, color: null },
          contentMarks,
          hasStarPrefix: false,
          isCorrect: false,
          plainText: tokensPlainText(optTokens),
        });
      }
    } else if (options.length === 0) {
      extraStemNodes.push(cloneDeep(node));
    } else {
      // Continuation paragraph of the last option
      options[options.length - 1].extraNodes.push(cloneDeep(node));
    }
  }

  // If mixed auto-numbered + literal options came in A, C, B, D order (e.g. 2-column numPr layout), sort to A, B, C, D
  if (autoNumCount > 0 && options.length === 4) {
    const labelSet = new Set(options.map((o) => o.originalLabel));
    if (labelSet.size === 4 && mcLetters.every((l) => labelSet.has(l))) {
      options.sort(
        (a, b) => mcLetters.indexOf(a.originalLabel) - mcLetters.indexOf(b.originalLabel)
      );
    }
  }

  // Detect which option is correct:
  // 1. Underlined label (standard McMix/SmartTest/YoungMix convention)
  let correctIdx = options.findIndex((o) => o.labelMarks.underline);
  // 2. Underlined content (if label wasn't underlined)
  if (correctIdx === -1) {
    const uContent = options
      .map((o, idx) => (o.contentMarks.underline ? idx : -1))
      .filter((idx) => idx >= 0);
    if (uContent.length === 1) correctIdx = uContent[0];
  }
  // 3. Highlighted label or content
  if (correctIdx === -1) {
    correctIdx = options.findIndex((o) => o.labelMarks.highlight || o.contentMarks.highlight);
  }
  // 4. Star/Hash prefix (*A. or #A.)
  if (correctIdx === -1) {
    correctIdx = options.findIndex((o) => o.hasStarPrefix);
  }
  // 5. Exactly ONE red-colored option (only when others aren't colored)
  if (correctIdx === -1) {
    const redIndices = options
      .map((o, idx) => (isRedHex(o.labelMarks.color) || isRedHex(o.contentMarks.color) ? idx : -1))
      .filter((idx) => idx >= 0);
    const nonBlackIndices = options
      .map((o, idx) => (o.labelMarks.color || o.contentMarks.color ? idx : -1))
      .filter((idx) => idx >= 0);
    if (redIndices.length === 1 && nonBlackIndices.length === 1) {
      correctIdx = redIndices[0];
    } else if (nonBlackIndices.length === 1) {
      correctIdx = nonBlackIndices[0];
    }
  }

  if (correctIdx >= 0 && options[correctIdx]) {
    options[correctIdx].isCorrect = true;
  }

  let warning: string | undefined;
  if (options.length !== 4) {
    warning = `Phần I - Câu ${originalNumber}: phát hiện ${options.length} phương án (cần 4 phương án A, B, C, D).`;
  } else if (correctIdx === -1) {
    warning = `Phần I - Câu ${originalNumber}: chưa nhận diện được đáp án đúng (hãy gạch chân nhãn A./B./C./D.).`;
  }

  return {
    originalNumber,
    partType: "multiple_choice",
    firstStemTokens,
    firstStemPPr: firstStream.pPr,
    extraStemNodes,
    options,
    correctMcIndex: correctIdx,
    tfAnswers: [],
    shortAnswer: "",
    warning,
  };
}

function parseTrueFalseQuestion(
  originalNumber: number,
  bodyNodes: OrderedNode[]
): ParsedQuestion {
  const firstNode = bodyNodes[0];
  const firstStream = buildParagraphStream(firstNode);
  const qMatch = firstStream.virtualText.match(/^[\s\u00a0\t]*Câu\s+\d+\s*[:.)][\s\u00a0\t]*/i);
  const stemStartIdx = qMatch ? qMatch[0].length : 0;
  const firstStemTokens = trimTokens(firstStream.tokens.slice(stemStartIdx));

  const extraStemNodes: OrderedNode[] = [];
  const options: ParsedOption[] = [];
  const tfLetters = ["a", "b", "c", "d"];

  for (let i = 1; i < bodyNodes.length; i++) {
    const node = bodyNodes[i];
    const tag = getTagName(node);

    if (tag !== "w:p") {
      if (options.length === 0) {
        extraStemNodes.push(cloneDeep(node));
      } else {
        options[options.length - 1].extraNodes.push(cloneDeep(node));
      }
      continue;
    }

    const stream = buildParagraphStream(node);
    if (!stream.virtualText.trim() && !tokensHasOpaqueMedia(stream.tokens)) {
      continue;
    }

    const expectedLetter = tfLetters[options.length];
    const tfRe = expectedLetter
      ? new RegExp(`^[\\s\\u00a0\\t]*([*#])?(${expectedLetter})[).][\\s\\u00a0\\t]*`, "i")
      : null;
    const tfMatch = tfRe ? tfRe.exec(stream.virtualText) : null;

    if (tfMatch) {
      const hasStar = Boolean(tfMatch[1]);
      // Locate the exact letter and closing ')' / '.'
      const rawPrefix = tfMatch[0];
      const trimmedPrefix = rawPrefix.replace(/[\s\u00a0\t]+$/, "");
      const labelEnd = trimmedPrefix.length;
      const labelStart = Math.max(0, labelEnd - 2);
      const contentStart = rawPrefix.length;

      const labelMarks = getStreamMarksInRange(stream.tokens, labelStart, labelEnd);
      const contentMarks = getStreamMarksInRange(stream.tokens, contentStart, stream.tokens.length);
      const optTokens = trimTokens(stream.tokens.slice(contentStart));

      options.push({
        originalLabel: expectedLetter,
        firstLineTokens: optTokens,
        extraNodes: [],
        labelMarks,
        contentMarks,
        hasStarPrefix: hasStar,
        isCorrect: false,
        plainText: tokensPlainText(optTokens),
      });
    } else if (options.length === 0) {
      extraStemNodes.push(cloneDeep(node));
    } else {
      options[options.length - 1].extraNodes.push(cloneDeep(node));
    }
  }

  // Detect True ("D") vs False ("S") for each sub-item:
  // Primary: label underline, highlight, or star prefix
  const hasAnyPrimaryMark = options.some(
    (o) => o.labelMarks.underline || o.labelMarks.highlight || o.hasStarPrefix
  );

  const tfAnswers: Array<"D" | "S"> = options.map((o) => {
    let isTrue = false;
    if (hasAnyPrimaryMark) {
      isTrue = o.labelMarks.underline || o.labelMarks.highlight || o.hasStarPrefix;
    } else {
      // Fallback: if some labels are red/colored and some are black
      const anyBlack = options.some((x) => !x.labelMarks.color);
      if (anyBlack) {
        isTrue = Boolean(o.labelMarks.color);
      }
    }
    o.isCorrect = isTrue;
    return isTrue ? "D" : "S";
  });

  let warning: string | undefined;
  if (options.length !== 4) {
    warning = `Phần II - Câu ${originalNumber}: phát hiện ${options.length} ý (cần 4 ý a, b, c, d).`;
  }

  return {
    originalNumber,
    partType: "true_false",
    firstStemTokens,
    firstStemPPr: firstStream.pPr,
    extraStemNodes,
    options,
    correctMcIndex: -1,
    tfAnswers,
    shortAnswer: "",
    warning,
  };
}

function parseShortAnswerQuestion(
  originalNumber: number,
  bodyNodes: OrderedNode[]
): ParsedQuestion {
  const firstNode = bodyNodes[0];
  const firstStream = buildParagraphStream(firstNode);
  const qMatch = firstStream.virtualText.match(/^[\s\u00a0\t]*Câu\s+\d+\s*[:.)][\s\u00a0\t]*/i);
  const stemStartIdx = qMatch ? qMatch[0].length : 0;
  const firstStemTokens = trimTokens(firstStream.tokens.slice(stemStartIdx));

  const extraStemNodes: OrderedNode[] = [];
  let shortAnswer = "";

  // Answer line pattern: "A. 24", "A. 3,1", "Đáp án: 24", "KQ: 0,27", "Key: 4"
  const answerRe = /^[\s\u00a0\t]*(?:A\.|Đáp\s*án\s*[:.]|Key\s*[:.]|KQ\s*[:.])[\s\u00a0\t]*(.+?)[\s\u00a0\t]*$/i;

  for (let i = 1; i < bodyNodes.length; i++) {
    const node = bodyNodes[i];
    const tag = getTagName(node);

    if (tag === "w:p") {
      const stream = buildParagraphStream(node);
      const txt = stream.virtualText.replace(/\u00a0/g, " ").trim();
      if (!txt && !tokensHasOpaqueMedia(stream.tokens)) continue;

      const m = answerRe.exec(stream.virtualText.replace(/\u00a0/g, " "));
      if (m && m[1]?.trim()) {
        shortAnswer = m[1].trim();
        // Do NOT include the answer line in student stem nodes
        continue;
      }
    }

    extraStemNodes.push(cloneDeep(node));
  }

  let warning: string | undefined;
  if (!shortAnswer) {
    warning = `Phần III - Câu ${originalNumber}: chưa tìm thấy dòng đáp án (vd: A. 24 hoặc Đáp án: 24).`;
  }

  return {
    originalNumber,
    partType: "short_answer",
    firstStemTokens,
    firstStemPPr: firstStream.pPr,
    extraStemNodes,
    options: [],
    correctMcIndex: -1,
    tfAnswers: [],
    shortAnswer,
    warning,
  };
}

function parseEssayQuestion(
  originalNumber: number,
  bodyNodes: OrderedNode[]
): ParsedQuestion {
  const firstNode = bodyNodes[0];
  const firstStream = buildParagraphStream(firstNode);
  const qMatch = firstStream.virtualText.match(/^[\s\u00a0\t]*Câu\s+\d+\s*[:.)][\s\u00a0\t]*/i);
  const stemStartIdx = qMatch ? qMatch[0].length : 0;
  const firstStemTokens = trimTokens(firstStream.tokens.slice(stemStartIdx));

  const extraStemNodes: OrderedNode[] = [];
  for (let i = 1; i < bodyNodes.length; i++) {
    const node = bodyNodes[i];
    const tag = getTagName(node);
    if (tag === "w:p") {
      const stream = buildParagraphStream(node);
      const txt = stream.virtualText.replace(/\u00a0/g, " ").trim();
      if (!txt && !tokensHasOpaqueMedia(stream.tokens)) continue;
    }
    extraStemNodes.push(cloneDeep(node));
  }

  return {
    originalNumber,
    partType: "essay",
    firstStemTokens,
    firstStemPPr: firstStream.pPr,
    extraStemNodes,
    options: [],
    correctMcIndex: -1,
    tfAnswers: [],
    shortAnswer: "",
  };
}

async function parseSourceDocx(buffer: Buffer): Promise<ParsedDocument> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("File .docx không hợp lệ (không tìm thấy word/document.xml).");
  }

  const docXml = await docFile.async("string");
  if (docXml.length > 30 * 1024 * 1024) {
    throw new Error("Nội dung XML trong tệp Word vượt quá giới hạn an toàn (30MB).");
  }
  const parsed = xmlParser.parse(docXml) as OrderedNode[];
  const docRoot = parsed.find((n) => getTagName(n) === "w:document");
  if (!docRoot) {
    throw new Error("Không tìm thấy thẻ w:document trong file Word.");
  }

  const docRootAttrs = docRoot[":@"] ? { ...docRoot[":@"] } : {};
  const bodyNode = findChild(getChildren(docRoot, "w:document"), "w:body");
  if (!bodyNode) {
    throw new Error("Không tìm thấy nội dung (w:body) trong file Word.");
  }

  const bodyItems = getChildren(bodyNode, "w:body");
  let sectPrNode: OrderedNode | null = null;

  const parts: ParsedPart[] = [];
  let currentPart: ParsedPart | null = null;
  let pendingShuffleMode: number | null = null;
  let pendingGroupOpened = false;
  let pendingIntroNodes: OrderedNode[] = [];
  let pendingIntroTitle = "";
  let englishQuestionCount = 0;
  let vietnameseQuestionCount = 0;

  let currentQNumber: number | null = null;
  let currentQNodes: OrderedNode[] = [];

  function flushQuestion() {
    if (currentQNumber === null || currentQNodes.length === 0) {
      currentQNumber = null;
      currentQNodes = [];
      return;
    }
    if (!currentPart || pendingGroupOpened) {
      const partIdx = parts.length + 1;
      currentPart = {
        index: partIdx,
        type: "multiple_choice",
        shuffleMode: pendingShuffleMode ?? 3,
        headerNode: null,
        introNodes: pendingIntroNodes,
        isGroupOnly: true,
        titleText:
          pendingIntroTitle ||
          (englishQuestionCount > vietnameseQuestionCount
            ? `Group ${partIdx}`
            : `Nhóm ${partIdx}`),
        questions: [],
      };
      parts.push(currentPart);
      pendingShuffleMode = null;
      pendingGroupOpened = false;
      pendingIntroNodes = [];
      pendingIntroTitle = "";
    }

    let q: ParsedQuestion;
    if (currentPart.type === "multiple_choice") {
      q = parseMultipleChoiceQuestion(currentQNumber, currentQNodes);
    } else if (currentPart.type === "true_false") {
      q = parseTrueFalseQuestion(currentQNumber, currentQNodes);
    } else if (currentPart.type === "essay") {
      q = parseEssayQuestion(currentQNumber, currentQNodes);
    } else {
      q = parseShortAnswerQuestion(currentQNumber, currentQNodes);
    }

    currentPart.questions.push(q);
    currentQNumber = null;
    currentQNodes = [];
  }

  for (const item of bodyItems) {
    const tag = getTagName(item);
    if (!tag) continue;

    if (tag === "w:sectPr") {
      sectPrNode = cloneDeep(item);
      continue;
    }

    if (tag === "w:bookmarkStart" || tag === "w:bookmarkEnd") {
      continue;
    }

    if (tag === "w:p") {
      const stream = buildParagraphStream(item);
      const plain = stream.virtualText.replace(/\u00a0/g, " ").trim();

      // Skip empty paragraphs outside questions
      if (!plain && !tokensHasOpaqueMedia(stream.tokens)) {
        continue;
      }

      // Check end-of-exam marker
      if (/^[-–—*\s]*HẾT[-–—*\s]*$/i.test(plain) || /^[-–—*\s]*THE\s+END[-–—*\s]*$/i.test(plain)) {
        flushQuestion();
        break;
      }

      // Check standalone Answer Key section at the end
      if (/^(?:BẢNG\s+)?ĐÁP\s+ÁN\b/i.test(plain) && parts.length > 0) {
        flushQuestion();
        break;
      }

      // Check shuffle group directive <g0>..<g4> or <#g0>..<#g3>
      const gMatch = plain.match(/^<(#)?g([0-4])>$/i);
      if (gMatch) {
        flushQuestion();
        const modeNum = Number(gMatch[2]);
        pendingShuffleMode = modeNum === 4 ? 0 : modeNum;
        pendingGroupOpened = true;
        pendingIntroNodes = [];
        pendingIntroTitle = "";
        continue;
      }

      // Check PHẦN header
      if (/^PHẦN\s+(IV|III|II|I|\d+)\b/i.test(plain)) {
        flushQuestion();
        const partType = detectPartType(plain);
        const shuffleMode = pendingShuffleMode ?? defaultShuffleModeForPart(partType);
        pendingShuffleMode = null;
        pendingGroupOpened = false;
        currentPart = {
          index: parts.length + 1,
          type: partType,
          shuffleMode,
          headerNode: cloneDeep(item),
          introNodes: pendingIntroNodes,
          isGroupOnly: false,
          titleText: plain,
          questions: [],
        };
        pendingIntroNodes = [];
        pendingIntroTitle = "";
        parts.push(currentPart);
        continue;
      }

      // Check Câu N: / Câu N. / Question N: / Question N.
      const qMatch = plain.match(/^(Câu|Question)\s+(\d+)\s*[:.)]/i);
      if (qMatch) {
        flushQuestion();
        if (qMatch[1].toLowerCase() === "question") {
          englishQuestionCount += 1;
        } else {
          vietnameseQuestionCount += 1;
        }
        currentQNumber = Number(qMatch[2]);
        currentQNodes = [cloneDeep(item)];
        continue;
      }

      // Inside an active question -> append
      if (currentQNumber !== null) {
        currentQNodes.push(cloneDeep(item));
      } else if (pendingGroupOpened) {
        // Instruction / reading passage / shared options between <gN> and first Question
        pendingIntroNodes.push(cloneDeep(item));
        if (!pendingIntroTitle && plain) {
          pendingIntroTitle = plain.length > 90 ? `${plain.slice(0, 87)}...` : plain;
        }
      }
    } else if (tag === "w:tbl") {
      // Attach tables inside a question OR inside a group's intro passage
      if (currentQNumber !== null) {
        currentQNodes.push(cloneDeep(item));
      } else if (pendingGroupOpened) {
        pendingIntroNodes.push(cloneDeep(item));
      }
    }
  }

  flushQuestion();

  const warnings: string[] = [];
  if (parts.length === 0 || parts.every((p) => p.questions.length === 0)) {
    throw new Error(
      "Không tìm thấy câu hỏi nào trong file Word. Vui lòng kiểm tra định dạng (PHẦN I / Câu 1: ... hoặc Question 1. ...)."
    );
  }

  for (const p of parts) {
    for (const q of p.questions) {
      if (q.warning) warnings.push(q.warning);
    }
  }

  const questionLabelPrefix: "Câu" | "Question" =
    englishQuestionCount > vietnameseQuestionCount ? "Question" : "Câu";
  const continuousNumbering =
    questionLabelPrefix === "Question" || parts.every((p) => Boolean(p.isGroupOnly));

  return {
    zip,
    docRootAttrs,
    sectPrNode,
    parts,
    questionLabelPrefix,
    continuousNumbering,
    warnings,
  };
}

/**
 * Parse a .docx buffer and return structured preview data for the teacher UI.
 */
export async function previewExamDocx(buffer: Buffer): Promise<ParsedExamPreview> {
  const parsed = await parseSourceDocx(buffer);
  const parts: ParsedPartPreview[] = [];
  const questions: ParsedQuestionPreview[] = [];
  const counts = {
    multiple_choice: 0,
    true_false: 0,
    short_answer: 0,
    essay: 0,
  };

  let globalPreviewNum = 0;

  for (const part of parsed.parts) {
    parts.push({
      index: part.index,
      title: part.titleText,
      type: part.type,
      shuffleMode: part.shuffleMode,
      questionCount: part.questions.length,
    });
    counts[part.type] += part.questions.length;

    part.questions.forEach((q, idx) => {
      globalPreviewNum += 1;
      const displayNum = parsed.continuousNumbering ? globalPreviewNum : idx + 1;
      const stemText = tokensPlainText(q.firstStemTokens);
      let answerSummary = "—";
      let optionsPreview: ParsedQuestionPreview["optionsPreview"];

      if (q.partType === "multiple_choice") {
        const letters = ["A", "B", "C", "D"];
        answerSummary = q.correctMcIndex >= 0 ? letters[q.correctMcIndex] || "?" : "Chưa rõ";
        optionsPreview = q.options.map((o, oi) => ({
          label: letters[oi] || o.originalLabel,
          text: o.plainText,
          isCorrect: o.isCorrect,
        }));
      } else if (q.partType === "true_false") {
        const letters = ["a", "b", "c", "d"];
        answerSummary = q.tfAnswers
          .map((v, vi) => `${letters[vi] || vi + 1}:${v === "D" ? "Đ" : "S"}`)
          .join(" ");
        optionsPreview = q.options.map((o, oi) => ({
          label: `${letters[oi] || o.originalLabel})`,
          text: o.plainText,
          isCorrect: o.isCorrect,
        }));
      } else if (q.partType === "essay") {
        answerSummary = "Tự luận";
      } else {
        answerSummary = q.shortAnswer || "Chưa rõ";
      }

      const fallbackStem = q.isMatchingAnswerOnly
        ? "(Điền cụm từ/câu vào đoạn văn)"
        : optionsPreview && optionsPreview.length > 0
        ? optionsPreview.map((o) => `${o.label}. ${o.text}`).join(" | ")
        : "(Câu hỏi có hình ảnh / công thức)";

      questions.push({
        partIndex: part.index,
        partType: q.partType,
        number: displayNum,
        stemPreview: stemText || fallbackStem,
        optionsPreview,
        answerSummary,
        hasWarning: Boolean(q.warning),
        warningMessage: q.warning,
      });
    });
  }

  const detectedFormat: ExamMixFormat =
    parsed.questionLabelPrefix === "Question"
      ? "english"
      : counts.essay > 0
      ? "grade_10_11"
      : "grade_12";

  return {
    parts,
    questions,
    totalQuestions: questions.length,
    counts,
    detectedFormat,
    warnings: parsed.warnings,
  };
}

function cryptoShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface ShuffledQuestionVariant {
  partType: MixPartType;
  displayNumber: number;
  question: ParsedQuestion;
  orderedOptions: ParsedOption[];
  mcAnswerLetter: string; // "A".."D" or ""
  tfAnswerList: Array<"D" | "S">; // ["D","S","D","S"]
  shortAnswer: string;
}

interface ShuffledPartVariant {
  part: ParsedPart;
  questions: ShuffledQuestionVariant[];
}

interface ExamVariantData {
  code: string;
  isOriginal: boolean;
  parts: ShuffledPartVariant[];
  mcAnswers: string[]; // flat list for Excel cols 1..40
  tfAnswers: Array<Array<"D" | "S">>; // flat list of 4-tuples for Excel 1a..8d
  shortAnswers: string[]; // flat list for Excel cols 1..8
  essayStems: string[]; // flat list of Part IV essay question previews
}

function buildExamVariant(
  parsed: ParsedDocument,
  code: string,
  isOriginal: boolean,
  seenSignatures: Set<string>
): ExamVariantData {
  const letters = ["A", "B", "C", "D"];

  // Try up to 15 attempts to avoid duplicate question ordering across exam codes
  let bestParts: ShuffledPartVariant[] = [];
  for (let attempt = 0; attempt < 15; attempt++) {
    const variantParts: ShuffledPartVariant[] = [];
    const sigParts: string[] = [];
    let globalQuestionNumber = 0;

    for (const part of parsed.parts) {
      const shuffleQ = !isOriginal && (part.shuffleMode === 1 || part.shuffleMode === 3);
      const shuffleOpts = !isOriginal && (part.shuffleMode === 2 || part.shuffleMode === 3);

      const qOrder = shuffleQ ? cryptoShuffle(part.questions) : [...part.questions];
      sigParts.push(qOrder.map((q) => q.originalNumber).join(","));

      const shuffledQs: ShuffledQuestionVariant[] = qOrder.map((q, idx) => {
        globalQuestionNumber += 1;
        const displayNumber = parsed.continuousNumbering ? globalQuestionNumber : idx + 1;
        if (q.partType === "multiple_choice") {
          if (q.isMatchingAnswerOnly) {
            return {
              partType: q.partType,
              displayNumber,
              question: q,
              orderedOptions: [],
              mcAnswerLetter: q.correctMcIndex >= 0 ? letters[q.correctMcIndex] || "" : "",
              tfAnswerList: [],
              shortAnswer: "",
            };
          }
          const orderedOptions = shuffleOpts ? cryptoShuffle(q.options) : [...q.options];
          const cIdx = orderedOptions.findIndex((o) => o.isCorrect);
          return {
            partType: q.partType,
            displayNumber,
            question: q,
            orderedOptions,
            mcAnswerLetter: cIdx >= 0 ? letters[cIdx] || "" : "",
            tfAnswerList: [],
            shortAnswer: "",
          };
        }

        if (q.partType === "true_false") {
          const orderedOptions = shuffleOpts ? cryptoShuffle(q.options) : [...q.options];
          const tfAnswerList: Array<"D" | "S"> = orderedOptions.map((o) =>
            o.isCorrect ? "D" : "S"
          );
          return {
            partType: q.partType,
            displayNumber,
            question: q,
            orderedOptions,
            mcAnswerLetter: "",
            tfAnswerList,
            shortAnswer: "",
          };
        }

        return {
          partType: q.partType,
          displayNumber,
          question: q,
          orderedOptions: [],
          mcAnswerLetter: "",
          tfAnswerList: [],
          shortAnswer: q.shortAnswer,
        };
      });

      variantParts.push({ part, questions: shuffledQs });
    }

    const sig = sigParts.join("|");
    bestParts = variantParts;
    if (isOriginal || !seenSignatures.has(sig)) {
      seenSignatures.add(sig);
      break;
    }
  }

  const mcAnswers: string[] = [];
  const tfAnswers: Array<Array<"D" | "S">> = [];
  const shortAnswers: string[] = [];
  const essayStems: string[] = [];

  for (const vp of bestParts) {
    for (const qv of vp.questions) {
      if (qv.partType === "multiple_choice") {
        mcAnswers.push(qv.mcAnswerLetter);
      } else if (qv.partType === "true_false") {
        tfAnswers.push(qv.tfAnswerList);
      } else if (qv.partType === "essay") {
        essayStems.push(tokensPlainText(qv.question.firstStemTokens) || "(Câu tự luận)");
      } else {
        shortAnswers.push(qv.shortAnswer);
      }
    }
  }

  return {
    code,
    isOriginal,
    parts: bestParts,
    mcAnswers,
    tfAnswers,
    shortAnswers,
    essayStems,
  };
}

function makeStyledTextRun(
  text: string,
  opts: { bold?: boolean; italic?: boolean; tabBefore?: boolean } = {}
): OrderedNode {
  const rPrChildren: OrderedNode[] = [
    {
      "w:rFonts": [],
      ":@": {
        "@_w:ascii": "Times New Roman",
        "@_w:hAnsi": "Times New Roman",
        "@_w:cs": "Times New Roman",
      },
    },
  ];
  if (opts.bold) rPrChildren.push({ "w:b": [] });
  if (opts.italic) rPrChildren.push({ "w:i": [] });
  rPrChildren.push({ "w:color": [], ":@": { "@_w:val": "000000" } });
  rPrChildren.push({ "w:sz": [], ":@": { "@_w:val": "24" } });
  rPrChildren.push({ "w:szCs": [], ":@": { "@_w:val": "24" } });

  const runChildren: OrderedNode[] = [{ "w:rPr": rPrChildren }];
  if (opts.tabBefore) runChildren.push({ "w:tab": [] });
  runChildren.push({
    "w:t": [{ "#text": text }],
    ":@": { "@_xml:space": "preserve" },
  });

  return { "w:r": runChildren };
}

function buildHeaderTablesXml(meta: ExamMixMetadata, examCode: string): OrderedNode[] {
  const department = (meta.department || "").trim().toUpperCase();
  const school = (meta.school || "").trim().toUpperCase();
  const examName = (meta.examName || "KIỂM TRA ĐỊNH KỲ").trim().toUpperCase();
  const academicYear = (meta.academicYear || "").trim().toUpperCase();
  const subject = (meta.subject || "").trim().toUpperCase();
  const rawDuration = (meta.duration || "").trim();

  let durationLine = "Thời gian làm bài: ___ phút";
  if (rawDuration) {
    if (/phút|giờ|tiết/i.test(rawDuration)) {
      durationLine = `Thời gian làm bài: ${rawDuration}`;
    } else {
      durationLine = `Thời gian làm bài: ${rawDuration} phút`;
    }
  }

  const subjectLine = subject ? `MÔN: ${subject}` : "MÔN: __________________";

  const leftRuns: string[] = [];
  if (department) {
    leftRuns.push(
      `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${escapeXml(department)}</w:t><w:br/></w:r>`
    );
  }
  if (school) {
    leftRuns.push(
      `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${escapeXml(school)}</w:t><w:br/></w:r>`
    );
  }
  leftRuns.push(
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>--------------------</w:t><w:br/></w:r>`
  );
  leftRuns.push(
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:i/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t xml:space="preserve">(Đề thi có </w:t><w:fldChar w:fldCharType="begin"/><w:instrText xml:space="preserve"> NUMPAGES </w:instrText><w:fldChar w:fldCharType="separate"/><w:t>___</w:t><w:fldChar w:fldCharType="end"/><w:t xml:space="preserve"> trang)</w:t></w:r>`
  );

  const rightRuns: string[] = [];
  rightRuns.push(
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${escapeXml(examName)}</w:t><w:br/></w:r>`
  );
  if (academicYear) {
    const yearLabel = academicYear.startsWith("NĂM HỌC") ? academicYear : `NĂM HỌC ${academicYear}`;
    rightRuns.push(
      `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${escapeXml(yearLabel)}</w:t><w:br/></w:r>`
    );
  }
  rightRuns.push(
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${escapeXml(subjectLine)}</w:t><w:br/></w:r>`
  );
  rightRuns.push(
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:i/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>${escapeXml(durationLine)}</w:t><w:br/></w:r>`
  );
  rightRuns.push(
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:i/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>(không kể thời gian phát đề)</w:t></w:r>`
  );

  const tbl1Xml = `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="10204" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid><w:gridCol w:w="5102"/><w:gridCol w:w="5102"/></w:tblGrid>
    <w:tr>
      <w:tc><w:tcPr><w:tcW w:w="5102" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>${leftRuns.join("")}</w:p></w:tc>
      <w:tc><w:tcPr><w:tcW w:w="5102" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr>${rightRuns.join("")}</w:p></w:tc>
    </w:tr>
  </w:tbl>`;

  const spacerXml = `<w:p><w:pPr><w:spacing w:before="0" w:after="40" w:line="120" w:lineRule="auto"/></w:pPr></w:p>`;

  const tbl2Xml = `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="10205" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:bottom w:val="single" w:sz="12" w:space="0" w:color="000000"/>
        <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
        <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="6123"/>
      <w:gridCol w:w="2041"/>
      <w:gridCol w:w="2041"/>
    </w:tblGrid>
    <w:tr>
      <w:tc>
        <w:tcPr><w:tcW w:w="6123" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
        <w:p><w:pPr><w:spacing w:before="40" w:after="60" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>Họ và tên: ........................................................................</w:t></w:r></w:p>
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="2041" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
        <w:p><w:pPr><w:spacing w:before="40" w:after="60" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>Số báo danh: ........</w:t></w:r></w:p>
      </w:tc>
      <w:tc>
        <w:tcPr><w:tcW w:w="2041" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>
        <w:p><w:pPr><w:spacing w:before="40" w:after="60" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>Mã đề ${escapeXml(examCode)}</w:t></w:r></w:p>
      </w:tc>
    </w:tr>
  </w:tbl>`;

  return [parseSingleNode(tbl1Xml), parseSingleNode(spacerXml), parseSingleNode(tbl2Xml)];
}

function replacePlaceholdersInNormalizedNode(
  node: OrderedNode,
  startNum: number,
  endNum: number,
  blankState: { nextNum: number }
): OrderedNode {
  const tag = getTagName(node);
  if (!tag) return node;

  if (tag === "w:p") {
    const stream = buildParagraphStream(node);
    if (!/###[se]|####/.test(stream.virtualText)) {
      return node;
    }
    const newTokens: InlineToken[] = [];
    let i = 0;
    const vt = stream.virtualText;
    while (i < stream.tokens.length) {
      const rest = vt.slice(i);
      if (rest.startsWith("###s")) {
        const rep = String(startNum);
        const refTok = stream.tokens[i];
        for (const ch of rep) {
          newTokens.push({ kind: "char", ch, rPr: refTok.rPr, rPrKey: refTok.rPrKey });
        }
        i += 4;
      } else if (rest.startsWith("###e")) {
        const rep = String(endNum);
        const refTok = stream.tokens[i];
        for (const ch of rep) {
          newTokens.push({ kind: "char", ch, rPr: refTok.rPr, rPrKey: refTok.rPrKey });
        }
        i += 4;
      } else if (rest.startsWith("####")) {
        const rep = String(blankState.nextNum);
        blankState.nextNum += 1;
        const refTok = stream.tokens[i];
        for (const ch of rep) {
          newTokens.push({ kind: "char", ch, rPr: refTok.rPr, rPrKey: refTok.rPrKey });
        }
        i += 4;
      } else {
        newTokens.push(stream.tokens[i]);
        i += 1;
      }
    }
    const pChildren: OrderedNode[] = [];
    if (stream.pPr) {
      pChildren.push(stream.pPr);
    }
    pChildren.push(...tokensToInlineNodes(newTokens));
    return { "w:p": pChildren };
  }

  return node;
}

function buildQuestionNodes(
  qv: ShuffledQuestionVariant,
  questionLabelPrefix: "Câu" | "Question" = "Câu"
): OrderedNode[] {
  const out: OrderedNode[] = [];
  const q = qv.question;
  const labelPrefix = `${questionLabelPrefix} ${qv.displayNumber}. `;

  // Special case: <#g0> matching question ("Question 37. A" -> hide answer in student paper)
  if (q.isMatchingAnswerOnly) {
    const pPr = parseSingleNode(
      `<w:pPr><w:spacing w:before="60" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>`
    );
    out.push({
      "w:p": [
        pPr,
        makeStyledTextRun(labelPrefix, { bold: true }),
        makeStyledTextRun("______"),
      ],
    });
    return out;
  }

  const hasEmptyStem =
    q.firstStemTokens.length === 0 &&
    q.extraStemNodes.length === 0 &&
    qv.partType === "multiple_choice" &&
    qv.orderedOptions.length > 0;

  // 1. First stem paragraph: "Câu N. " / "Question N. " + original stem runs (unless merged inline with 4-col options)
  if (!hasEmptyStem) {
    const stemPPr = parseSingleNode(
      `<w:pPr><w:spacing w:before="80" w:after="20" w:line="240" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr>`
    );
    const firstParaChildren: OrderedNode[] = [
      stemPPr,
      makeStyledTextRun(labelPrefix, { bold: true }),
      ...tokensToInlineNodes(q.firstStemTokens),
    ];
    out.push({ "w:p": firstParaChildren });

    // 2. Extra stem paragraphs & tables
    for (const extra of q.extraStemNodes) {
      out.push(normalizeNodeTreeForOutput(extra));
    }
  }

  // 3. Options
  if (qv.partType === "multiple_choice" && qv.orderedOptions.length > 0) {
    const letters = ["A", "B", "C", "D"];
    const opts = qv.orderedOptions;

    const hasComplex = opts.some(
      (o) => o.extraNodes.length > 0 || tokensHasOpaqueMedia(o.firstLineTokens)
    );
    const maxLen = Math.max(...opts.map((o) => o.plainText.length), 0);

    // Choose 4-column, 2-column, or 1-column tab layout matching Ma_de_101.docx
    let cols: 1 | 2 | 4 = 1;
    if (!hasComplex && opts.length === 4) {
      if (maxLen <= 18) cols = 4;
      else if (maxLen <= 40) cols = 2;
      else cols = 1;
    }

    if (hasEmptyStem && cols === 4) {
      const pPr = parseSingleNode(
        `<w:pPr><w:tabs><w:tab w:val="left" w:pos="1417"/><w:tab w:val="left" w:pos="3685"/><w:tab w:val="left" w:pos="5953"/><w:tab w:val="left" w:pos="8220"/></w:tabs><w:spacing w:before="60" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/></w:pPr>`
      );
      const children: OrderedNode[] = [pPr, makeStyledTextRun(labelPrefix, { bold: true })];
      opts.forEach((opt, idx) => {
        children.push(makeStyledTextRun(`${letters[idx]}. `, { bold: true, tabBefore: true }));
        children.push(...tokensToInlineNodes(opt.firstLineTokens));
      });
      out.push({ "w:p": children });
      return out;
    }

    if (hasEmptyStem) {
      const stemPPr = parseSingleNode(
        `<w:pPr><w:spacing w:before="80" w:after="20" w:line="240" w:lineRule="auto"/></w:pPr>`
      );
      out.push({ "w:p": [stemPPr, makeStyledTextRun(labelPrefix, { bold: true })] });
    }

    if (cols === 4) {
      const pPr = parseSingleNode(
        `<w:pPr><w:tabs><w:tab w:val="left" w:pos="283"/><w:tab w:val="left" w:pos="2906"/><w:tab w:val="left" w:pos="5528"/><w:tab w:val="left" w:pos="8150"/></w:tabs><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/></w:pPr>`
      );
      const children: OrderedNode[] = [pPr];
      opts.forEach((opt, idx) => {
        children.push(makeStyledTextRun(`${letters[idx]}. `, { bold: true, tabBefore: true }));
        children.push(...tokensToInlineNodes(opt.firstLineTokens));
      });
      out.push({ "w:p": children });
    } else if (cols === 2) {
      const pPrXml = `<w:pPr><w:tabs><w:tab w:val="left" w:pos="283"/><w:tab w:val="left" w:pos="5528"/></w:tabs><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/></w:pPr>`;
      for (let row = 0; row < opts.length; row += 2) {
        const children: OrderedNode[] = [parseSingleNode(pPrXml)];
        for (let c = 0; c < 2 && row + c < opts.length; c++) {
          const idx = row + c;
          children.push(makeStyledTextRun(`${letters[idx]}. `, { bold: true, tabBefore: true }));
          children.push(...tokensToInlineNodes(opts[idx].firstLineTokens));
        }
        out.push({ "w:p": children });
      }
    } else {
      const pPrXml = `<w:pPr><w:tabs><w:tab w:val="left" w:pos="283"/></w:tabs><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/><w:jc w:val="both"/></w:pPr>`;
      opts.forEach((opt, idx) => {
        const children: OrderedNode[] = [
          parseSingleNode(pPrXml),
          makeStyledTextRun(`${letters[idx]}. `, { bold: true, tabBefore: true }),
          ...tokensToInlineNodes(opt.firstLineTokens),
        ];
        out.push({ "w:p": children });
        for (const extra of opt.extraNodes) {
          out.push(normalizeNodeTreeForOutput(extra));
        }
      });
    }
  } else if (qv.partType === "true_false" && qv.orderedOptions.length > 0) {
    const tfLabels = ["a)", "b)", "c)", "d)"];
    const pPrXml = `<w:pPr><w:tabs><w:tab w:val="left" w:pos="283"/></w:tabs><w:spacing w:before="20" w:after="20" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:firstLine="0"/><w:jc w:val="both"/></w:pPr>`;

    qv.orderedOptions.forEach((opt, idx) => {
      const label = tfLabels[idx] || `${String.fromCharCode(97 + idx)})`;
      const children: OrderedNode[] = [
        parseSingleNode(pPrXml),
        makeStyledTextRun(`${label} `, { bold: true, tabBefore: true }),
        ...tokensToInlineNodes(opt.firstLineTokens),
      ];
      out.push({ "w:p": children });
      for (const extra of opt.extraNodes) {
        out.push(normalizeNodeTreeForOutput(extra));
      }
    });
  }

  return out;
}

function buildFooterXml(examCode: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:p>
    <w:pPr>
      <w:pBdr><w:top w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>
      <w:tabs><w:tab w:val="right" w:pos="10204"/></w:tabs>
      <w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>
      <w:jc w:val="left"/>
    </w:pPr>
    <w:r>
      <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
      <w:t>Mã đề ${escapeXml(examCode)}</w:t>
      <w:tab/>
    </w:r>
    <w:r>
      <w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr>
      <w:t xml:space="preserve">Trang </w:t>
      <w:fldChar w:fldCharType="begin"/>
      <w:instrText xml:space="preserve"> PAGE </w:instrText>
      <w:fldChar w:fldCharType="separate"/>
      <w:t>1</w:t>
      <w:fldChar w:fldCharType="end"/>
      <w:t>/</w:t>
      <w:fldChar w:fldCharType="begin"/>
      <w:instrText xml:space="preserve"> NUMPAGES </w:instrText>
      <w:fldChar w:fldCharType="separate"/>
      <w:t>1</w:t>
      <w:fldChar w:fldCharType="end"/>
    </w:r>
  </w:p>
</w:ftr>`;
}

async function renderVariantDocxBuffer(
  sourceBuffer: Buffer,
  parsed: ParsedDocument,
  variant: ExamVariantData,
  meta: ExamMixMetadata
): Promise<Buffer> {
  // Clone the original zip cleanly so all media, OLE objects, styles, numbering remain untouched
  const outZip = await JSZip.loadAsync(sourceBuffer);

  // Build new body nodes
  const bodyChildren: OrderedNode[] = [];

  // 1. Header tables
  bodyChildren.push(...buildHeaderTablesXml(meta, variant.code));

  // 2. Parts and Questions
  for (const vp of variant.parts) {
    if (vp.part.headerNode) {
      const cleanedHeader = normalizeNodeTreeForOutput(vp.part.headerNode);
      // Ensure clean spacing above part header
      const pKids = getChildren(cleanedHeader, "w:p").filter((k) => getTagName(k) !== "w:pPr");
      const headerPPr = parseSingleNode(
        `<w:pPr><w:spacing w:before="140" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr>`
      );
      bodyChildren.push({ "w:p": [headerPPr, ...pKids] });
    } else if (vp.part.introNodes.length > 0) {
      // Group intro / instruction / reading passage nodes (e.g. English YoungMix groups)
      const startNum = vp.questions[0]?.displayNumber ?? 1;
      const endNum = vp.questions[vp.questions.length - 1]?.displayNumber ?? startNum;
      const blankState = { nextNum: startNum };
      vp.part.introNodes.forEach((introNode, idx) => {
        const cleaned = normalizeNodeTreeForOutput(introNode);
        const replaced = replacePlaceholdersInNormalizedNode(cleaned, startNum, endNum, blankState);
        if (idx === 0 && getTagName(replaced) === "w:p") {
          const pKids = getChildren(replaced, "w:p").filter((k) => getTagName(k) !== "w:pPr");
          const introPPr = parseSingleNode(
            `<w:pPr><w:spacing w:before="140" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr>`
          );
          bodyChildren.push({ "w:p": [introPPr, ...pKids] });
        } else {
          bodyChildren.push(replaced);
        }
      });
    } else if (vp.part.titleText && !vp.part.isGroupOnly) {
      const headerPPr = parseSingleNode(
        `<w:pPr><w:spacing w:before="140" w:after="40" w:line="240" w:lineRule="auto"/><w:jc w:val="both"/></w:pPr>`
      );
      bodyChildren.push({
        "w:p": [headerPPr, makeStyledTextRun(vp.part.titleText, { bold: true })],
      });
    }

    for (const qv of vp.questions) {
      bodyChildren.push(...buildQuestionNodes(qv, parsed.questionLabelPrefix));
    }
  }

  // 3. Ending marker "------ HẾT ------"
  bodyChildren.push(
    parseSingleNode(
      `<w:p><w:pPr><w:spacing w:before="180" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:b/><w:i/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t>------ HẾT ------</w:t></w:r></w:p>`
    )
  );

  // 4. Footer relationship + Content_Types + sectPr
  const footerFileName = "footer_tpedu.xml";
  const footerRelId = "rIdTpeduFooter1";
  outZip.file(`word/${footerFileName}`, buildFooterXml(variant.code));

  const relsFile = outZip.file("word/_rels/document.xml.rels");
  if (relsFile) {
    let relsXml = await relsFile.async("string");
    if (!relsXml.includes(footerRelId)) {
      const relTag = `<Relationship Id="${footerRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="${footerFileName}"/>`;
      relsXml = relsXml.replace("</Relationships>", `${relTag}</Relationships>`);
      outZip.file("word/_rels/document.xml.rels", relsXml);
    }
  }

  const ctFile = outZip.file("[Content_Types].xml");
  if (ctFile) {
    let ctXml = await ctFile.async("string");
    if (!ctXml.includes(`/word/${footerFileName}`)) {
      const ovTag = `<Override PartName="/word/${footerFileName}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`;
      ctXml = ctXml.replace("</Types>", `${ovTag}</Types>`);
      outZip.file("[Content_Types].xml", ctXml);
    }
  }

  // Build sectPr with A4 page size, clean margins, and our footer reference
  const sectPrXml = `<w:sectPr>
    <w:footerReference w:type="default" r:id="${footerRelId}"/>
    <w:pgSz w:w="11906" w:h="16838" w:code="9"/>
    <w:pgMar w:top="567" w:right="567" w:bottom="567" w:left="1134" w:header="283" w:footer="567" w:gutter="0"/>
    <w:cols w:space="720"/>
    <w:pgNumType w:fmt="decimal" w:start="1"/>
  </w:sectPr>`;
  bodyChildren.push(parseSingleNode(sectPrXml));

  // Ensure r namespace exists on w:document
  const rootAttrs: Record<string, string> = {
    "@_xmlns:w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "@_xmlns:r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    ...parsed.docRootAttrs,
  };

  const newDocTree: OrderedNode[] = [
    {
      "w:document": [{ "w:body": bodyChildren }],
      ":@": rootAttrs,
    },
  ];

  const builtXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${xmlBuilder.build(newDocTree)}`;
  outZip.file("word/document.xml", builtXml);

  return outZip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

/**
 * Generates Excel answer key in exact QM 2025 grading app format:
 * Col A: "Đề\\câu"
 * Cols B..AO (40 cols): "1" .. "40" (Part I: A/B/C/D)
 * Cols AP..BU (32 cols): "1a" .. "8d" (Part II: D/S)
 * Cols BV..CC (8 cols): "1" .. "8" (Part III: short answer text)
 */
function buildQm2025ExcelBuffer(variants: ExamVariantData[]): Buffer {
  const maxMc = Math.max(40, ...variants.map((v) => v.mcAnswers.length));
  const maxTf = Math.max(8, ...variants.map((v) => v.tfAnswers.length));
  const maxSa = Math.max(8, ...variants.map((v) => v.shortAnswers.length));

  const header: string[] = ["Đề\\câu"];
  for (let i = 1; i <= maxMc; i++) header.push(String(i));
  for (let i = 1; i <= maxTf; i++) {
    header.push(`${i}a`, `${i}b`, `${i}c`, `${i}d`);
  }
  for (let i = 1; i <= maxSa; i++) header.push(String(i));

  const aoa: string[][] = [header];

  for (const v of variants) {
    const row: string[] = [v.code];
    for (let i = 0; i < maxMc; i++) {
      row.push(v.mcAnswers[i] || "");
    }
    for (let i = 0; i < maxTf; i++) {
      const tuple = v.tfAnswers[i];
      if (tuple && tuple.length > 0) {
        for (let k = 0; k < 4; k++) {
          row.push(tuple[k] || "");
        }
      } else {
        row.push("", "", "", "");
      }
    }
    for (let i = 0; i < maxSa; i++) {
      row.push(v.shortAnswers[i] || "");
    }
    aoa.push(row);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Force every cell to string type so codes like "000" or decimals like "3,1" stay exact
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell) {
        cell.t = "s";
        cell.v = cell.v == null ? "" : String(cell.v);
      }
    }
  }

  // Column widths matching QM 2025 sample
  const cols: XLSX.ColInfo[] = [{ wch: 10 }];
  for (let i = 0; i < maxMc + maxTf * 4; i++) {
    cols.push({ wch: 3.71 });
  }
  for (let i = 0; i < maxSa; i++) {
    cols.push({ wch: 6.5 });
  }
  ws["!cols"] = cols;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/**
 * Generates Excel answer key for Grade 10-11 format (4 parts including Part IV Essay):
 * - Sheet 1 ("Dap_an_10_11"): Structured table with exact counts per part (Part I MC, Part II T/F, Part III Short Answer, Part IV Essay)
 * - Sheet 2 ("QM_2025_Trac_nghiem"): QM 2025 OMR-compatible sheet for the multiple-choice sections (Parts I-III)
 * - Sheet 3 ("Tu_luan"): List of Part IV essay questions (if any)
 */
function buildGrade1011ExcelBuffer(variants: ExamVariantData[]): Buffer {
  const mcCount = Math.max(0, ...variants.map((v) => v.mcAnswers.length));
  const tfCount = Math.max(0, ...variants.map((v) => v.tfAnswers.length));
  const saCount = Math.max(0, ...variants.map((v) => v.shortAnswers.length));
  const essayCount = Math.max(0, ...variants.map((v) => v.essayStems.length));

  const groupRow: string[] = ["Mã đề"];
  const subRow: string[] = ["Đề\\câu"];
  const merges: XLSX.Range[] = [];

  let colCursor = 1;
  if (mcCount > 0) {
    groupRow.push(`PHẦN I - TRẮC NGHIỆM (${mcCount} câu)`);
    for (let i = 1; i < mcCount; i++) groupRow.push("");
    for (let i = 1; i <= mcCount; i++) subRow.push(String(i));
    merges.push({ s: { r: 0, c: colCursor }, e: { r: 0, c: colCursor + mcCount - 1 } });
    colCursor += mcCount;
  }

  if (tfCount > 0) {
    const tfCols = tfCount * 4;
    groupRow.push(`PHẦN II - ĐÚNG / SAI (${tfCount} câu)`);
    for (let i = 1; i < tfCols; i++) groupRow.push("");
    for (let i = 1; i <= tfCount; i++) {
      subRow.push(`${i}a`, `${i}b`, `${i}c`, `${i}d`);
    }
    merges.push({ s: { r: 0, c: colCursor }, e: { r: 0, c: colCursor + tfCols - 1 } });
    colCursor += tfCols;
  }

  if (saCount > 0) {
    groupRow.push(`PHẦN III - TRẢ LỜI NGẮN (${saCount} câu)`);
    for (let i = 1; i < saCount; i++) groupRow.push("");
    for (let i = 1; i <= saCount; i++) subRow.push(`Câu ${i}`);
    merges.push({ s: { r: 0, c: colCursor }, e: { r: 0, c: colCursor + saCount - 1 } });
    colCursor += saCount;
  }

  if (essayCount > 0) {
    groupRow.push(`PHẦN IV - TỰ LUẬN (${essayCount} câu)`);
    for (let i = 1; i < essayCount; i++) groupRow.push("");
    for (let i = 1; i <= essayCount; i++) subRow.push(`TL ${i}`);
    merges.push({ s: { r: 0, c: colCursor }, e: { r: 0, c: colCursor + essayCount - 1 } });
    colCursor += essayCount;
  }

  const aoa: string[][] = [groupRow, subRow];
  for (const v of variants) {
    const row: string[] = [v.code];
    for (let i = 0; i < mcCount; i++) row.push(v.mcAnswers[i] || "");
    for (let i = 0; i < tfCount; i++) {
      const tuple = v.tfAnswers[i];
      for (let k = 0; k < 4; k++) {
        row.push(tuple?.[k] || "");
      }
    }
    for (let i = 0; i < saCount; i++) row.push(v.shortAnswers[i] || "");
    for (let i = 0; i < essayCount; i++) row.push("Tự luận");
    aoa.push(row);
  }

  const wsMain = XLSX.utils.aoa_to_sheet(aoa);
  wsMain["!merges"] = merges;

  const mainRange = XLSX.utils.decode_range(wsMain["!ref"] || "A1");
  for (let r = mainRange.s.r; r <= mainRange.e.r; r++) {
    for (let c = mainRange.s.c; c <= mainRange.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = wsMain[addr];
      if (cell) {
        cell.t = "s";
        cell.v = cell.v == null ? "" : String(cell.v);
      }
    }
  }

  const mainCols: XLSX.ColInfo[] = [{ wch: 10 }];
  for (let i = 0; i < mcCount + tfCount * 4; i++) mainCols.push({ wch: 4.5 });
  for (let i = 0; i < saCount; i++) mainCols.push({ wch: 8.5 });
  for (let i = 0; i < essayCount; i++) mainCols.push({ wch: 10 });
  wsMain["!cols"] = mainCols;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "Dap_an_10_11");

  // Sheet 2: QM 2025 OMR-compatible sheet for Parts I-III
  const qmWb = XLSX.read(buildQm2025ExcelBuffer(variants), { type: "buffer" });
  const qmSheet = qmWb.Sheets[qmWb.SheetNames[0]];
  if (qmSheet) {
    XLSX.utils.book_append_sheet(wb, qmSheet, "QM_2025_Trac_nghiem");
  }

  // Sheet 3: Essay questions reference list
  const originalVariant = variants[0];
  if (originalVariant && originalVariant.essayStems.length > 0) {
    const essayRows: string[][] = [
      ["STT", "Câu hỏi (Phần IV - Tự luận)", "Ghi chú chấm điểm"],
      ...originalVariant.essayStems.map((stem, idx) => [
        String(idx + 1),
        `Câu ${idx + 1}. ${stem}`,
        "Giáo viên chấm tự luận",
      ]),
    ];
    const wsEssay = XLSX.utils.aoa_to_sheet(essayRows);
    wsEssay["!cols"] = [{ wch: 6 }, { wch: 70 }, { wch: 24 }];
    XLSX.utils.book_append_sheet(wb, wsEssay, "Tu_luan");
  }

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/**
 * Generates Excel answer key for English exam format (e.g. 40 multiple-choice questions):
 * - Sheet 1 ("Dap_an_Tieng_Anh"): Clean answer key table (Mã đề + cols 1..N)
 * - Sheet 2 ("QM_2025_Trac_nghiem"): QM 2025 OMR-compatible sheet for optical grading
 */
function buildEnglishExcelBuffer(variants: ExamVariantData[]): Buffer {
  const mcCount = Math.max(40, ...variants.map((v) => v.mcAnswers.length));
  const actualCount = Math.max(1, ...variants.map((v) => v.mcAnswers.length));

  const header: string[] = ["Mã đề"];
  for (let i = 1; i <= actualCount; i++) header.push(`Q${i}`);

  const aoa: string[][] = [header];
  for (const v of variants) {
    const row: string[] = [v.code];
    for (let i = 0; i < actualCount; i++) {
      row.push(v.mcAnswers[i] || "");
    }
    aoa.push(row);
  }

  const wsMain = XLSX.utils.aoa_to_sheet(aoa);
  const range = XLSX.utils.decode_range(wsMain["!ref"] || "A1");
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = wsMain[addr];
      if (cell) {
        cell.t = "s";
        cell.v = cell.v == null ? "" : String(cell.v);
      }
    }
  }

  const cols: XLSX.ColInfo[] = [{ wch: 10 }];
  for (let i = 0; i < actualCount; i++) cols.push({ wch: 4.5 });
  wsMain["!cols"] = cols;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, wsMain, "Dap_an_Tieng_Anh");

  // Sheet 2: QM 2025 OMR-compatible sheet
  if (mcCount > 0) {
    const qmWb = XLSX.read(buildQm2025ExcelBuffer(variants), { type: "buffer" });
    const qmSheet = qmWb.Sheets[qmWb.SheetNames[0]];
    if (qmSheet) {
      XLSX.utils.book_append_sheet(wb, qmSheet, "QM_2025_Trac_nghiem");
    }
  }

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

export interface MixExportResult {
  zipBuffer: Buffer;
  fileNames: string[];
  examCodes: string[];
  format: ExamMixFormat;
  excelFileName: string;
}

/**
 * Generates the complete export ZIP containing:
 * - De_goc.docx (Mã đề 000)
 * - Ma_de_<code1>.docx, Ma_de_<code2>.docx, ...
 * - Format-specific Excel answer key:
 *   - grade_12: Dap_an_excel_app_QM_2025.xlsx
 *   - grade_10_11: Dap_an_de_thi_10_11.xlsx
 *   - english: Dap_an_de_thi_Tieng_Anh.xlsx
 * - QM_2025_A4_Ky-kiem-tra.pdf
 */
export async function generateMixedExamZip(
  sourceBuffer: Buffer,
  meta: ExamMixMetadata
): Promise<MixExportResult> {
  const parsed = await parseSourceDocx(sourceBuffer);
  const hasEssay = parsed.parts.some((p) => p.type === "essay" && p.questions.length > 0);
  const defaultFormat: ExamMixFormat =
    parsed.questionLabelPrefix === "Question"
      ? "english"
      : hasEssay
      ? "grade_10_11"
      : "grade_12";
  const effectiveFormat: ExamMixFormat = meta.format || defaultFormat;

  const sanitizedCodes = meta.examCodes
    .map((c) => c.trim().replace(/[\\/:*?"<>|]/g, ""))
    .filter(Boolean);

  if (sanitizedCodes.length === 0) {
    throw new Error("Vui lòng cung cấp ít nhất 1 mã đề hợp lệ.");
  }

  const seenSignatures = new Set<string>();

  // 1. Original exam variant ("000")
  const originalVariant = buildExamVariant(parsed, "000", true, seenSignatures);
  // 2. Shuffled exam variants
  const shuffledVariants = sanitizedCodes.map((code) =>
    buildExamVariant(parsed, code, false, seenSignatures)
  );

  const allVariants = [originalVariant, ...shuffledVariants];

  const bundleZip = new JSZip();
  const fileNames: string[] = [];

  // Add De_goc.docx
  const deGocBuf = await renderVariantDocxBuffer(sourceBuffer, parsed, originalVariant, meta);
  bundleZip.file("De_goc.docx", deGocBuf);
  fileNames.push("De_goc.docx");

  // Add each Ma_de_<code>.docx
  for (const variant of shuffledVariants) {
    const fileName = `Ma_de_${variant.code}.docx`;
    const buf = await renderVariantDocxBuffer(sourceBuffer, parsed, variant, meta);
    bundleZip.file(fileName, buf);
    fileNames.push(fileName);
  }

  // Add format-specific Excel answer key
  const excelFileName =
    effectiveFormat === "english"
      ? "Dap_an_de_thi_Tieng_Anh.xlsx"
      : effectiveFormat === "grade_10_11"
      ? "Dap_an_de_thi_10_11.xlsx"
      : "Dap_an_excel_app_QM_2025.xlsx";
  const excelBuf =
    effectiveFormat === "english"
      ? buildEnglishExcelBuffer(allVariants)
      : effectiveFormat === "grade_10_11"
      ? buildGrade1011ExcelBuffer(allVariants)
      : buildQm2025ExcelBuffer(allVariants);
  bundleZip.file(excelFileName, excelBuf);
  fileNames.push(excelFileName);

  // Add QM 2025 A4 multiple-choice answer sheet PDF
  const pdfPath = path.join(process.cwd(), "public", "templates", "QM_2025_A4_Ky-kiem-tra.pdf");
  if (fs.existsSync(pdfPath)) {
    const pdfBuf = fs.readFileSync(pdfPath);
    bundleZip.file("QM_2025_A4_Ky-kiem-tra.pdf", pdfBuf);
    fileNames.push("QM_2025_A4_Ky-kiem-tra.pdf");
  }

  const zipBuffer = await bundleZip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return {
    zipBuffer,
    fileNames,
    examCodes: sanitizedCodes,
    format: effectiveFormat,
    excelFileName,
  };
}
