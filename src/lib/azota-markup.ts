export type QuestionType = "multiple_choice" | "true_false" | "short_answer" | "essay";

export interface ParsedQuestion {
  part: "I" | "II" | "III" | "IV";
  part_title: string;
  question_type: QuestionType;
  number_in_part: number;
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: string; // "A"|"B"|"C"|"D" for MC; "Đ,S,S,Đ" for TF; "26" / "68,4" for short_answer; optional rubric for essay
  explanation: string;
  points: number;
}

export interface ParsedExamOutput {
  questions: ParsedQuestion[];
  summary: {
    total: number;
    part1: number;
    part2: number;
    part3: number;
    part4: number;
  };
}

/**
 * Strip Azota formatting tags like [!b:$text$] -> text for regex matching
 */
export function stripAzotaTags(input: string): string {
  return input
    .replace(/\[\[\/?(?:CTX|TBL)\]\]/g, "")
    .replace(/\[(?:![a-z]+)+:\$([\s\S]*?)\$\]/g, "$1")
    .replace(/\[img:\$(.*?)\$\]/g, "")
    .trim();
}

/**
 * Split a question's content into its optional shared context ([[CTX]]...[[/CTX]])
 * and the question's own stem.
 */
export function splitQuestionContext(content: string): {
  context: string;
  stem: string;
} {
  if (!content) return { context: "", stem: "" };
  const m = content.match(/^\[\[CTX\]\]\n?([\s\S]*?)\n?\[\[\/CTX\]\]\n?([\s\S]*)$/);
  if (!m) return { context: "", stem: content };
  return {
    context: m[1].trim(),
    stem: m[2].trim(),
  };
}

export interface QuestionContextGroup<T> {
  context: string;
  items: Array<{
    item: T;
    index: number;
    stem: string;
  }>;
}

/**
 * Group consecutive questions in the same part that share an identical non-empty [[CTX]] passage.
 */
export function groupQuestionsByContext<T extends { content: string; part?: string }>(
  questions: T[]
): QuestionContextGroup<T>[] {
  const groups: QuestionContextGroup<T>[] = [];
  for (let i = 0; i < questions.length; i++) {
    const item = questions[i];
    const { context, stem } = splitQuestionContext(item.content);
    const prev = groups[groups.length - 1];
    if (
      context &&
      prev &&
      prev.context === context &&
      (prev.items[0]?.item.part || "I") === (item.part || "I")
    ) {
      prev.items.push({ item, index: i, stem });
    } else {
      groups.push({
        context,
        items: [{ item, index: i, stem }],
      });
    }
  }
  return groups;
}

/**
 * Detect shared context lead-in lines such as:
 * "Sử dụng các thông tin sau cho Câu 1 và Câu 2: Một lượng khí..."
 * "Dùng dữ kiện sau cho câu 3, câu 4 và câu 5: ..."
 * "Sử dụng thông tin sau cho từ Câu 1 đến Câu 3: ..."
 */
function detectSharedContextLine(rawLine: string, plain: string): {
  targetNums: Set<number>;
  bodyRaw: string;
} | null {
  const leadRe =
    /^(?:Sử dụng|Dùng|Đọc|Dựa vào)\s+(?:các\s+)?(?:thông tin|dữ kiện|đoạn thông tin|đoạn văn|ngữ liệu|bảng số liệu|hình vẽ)\s+(?:dưới đây|sau(?:\s+đây)?)\s+(?:để\s+trả\s+lời\s+(?:các\s+)?|cho\s+(?:các\s+)?)(?:câu(?:\s+hỏi)?\s*)?(?:từ\s+(?:câu\s*)?)?([^:.\n]{1,60})\s*[:.]\s*/i;
  const m = plain.match(leadRe);
  if (!m) return null;

  const rangeSpec = m[1];
  const nums = [...rangeSpec.matchAll(/\d+/g)].map((x) => Number(x[0])).filter((n) => n > 0);
  if (nums.length === 0) return null;

  const targetNums = new Set<number>();
  if (/(?:đến|tới|-|–|—)/i.test(rangeSpec) && nums.length >= 2) {
    const start = Math.min(nums[0], nums[nums.length - 1]);
    const end = Math.max(nums[0], nums[nums.length - 1]);
    for (let n = start; n <= end && n - start <= 20; n++) {
      targetNums.add(n);
    }
  } else {
    for (const n of nums) targetNums.add(n);
  }

  // Strip the lead-in phrase from rawLine cleanly while keeping inline formatting on the rest of the line.
  // Match up to the first ":" (or "." if no ":") after the lead-in, handling optional Azota formatting wrappers.
  const rawLeadRe =
    /^\s*(?:\[(?:![a-z]+)+:\$)?(?:Sử dụng|Dùng|Đọc|Dựa vào)\s+(?:các\s+)?(?:thông tin|dữ kiện|đoạn thông tin|đoạn văn|ngữ liệu|bảng số liệu|hình vẽ)\s+(?:dưới đây|sau(?:\s+đây)?)\s+(?:để\s+trả\s+lời\s+(?:các\s+)?|cho\s+(?:các\s+)?)(?:câu(?:\s+hỏi)?\s*)?(?:từ\s+(?:câu\s*)?)?[^:.\n$]{1,60}\s*[:.]\s*(?:\$\])?\s*/i;

  let bodyRaw = rawLine.replace(rawLeadRe, "").trim();
  // If rawLine had split formatting tags inside the lead-in, fall back to slicing after the first colon
  if (bodyRaw === rawLine.trim()) {
    const colonIdx = rawLine.indexOf(":");
    if (colonIdx !== -1 && colonIdx < 160) {
      bodyRaw = rawLine
        .slice(colonIdx + 1)
        .replace(/^\s*\$\]\s*/, "")
        .trim();
    } else {
      bodyRaw = "";
    }
  }

  return { targetNums, bodyRaw };
}

/**
 * Strip leading "Câu X.", "Câu X:", or "Câu X (Biết)." from raw Azota markup
 * without leaving unbalanced formatting tags or orphan "$]".
 */
function stripQuestionNumberPrefix(rawLine: string): string {
  const leadingImgsMatch = rawLine.match(/^((?:\s*\[img:\$[^$]*\$\]\s*)+)/);
  const leadingImgs = leadingImgsMatch ? leadingImgsMatch[1].trim() : "";
  const afterImgs = leadingImgsMatch ? rawLine.slice(leadingImgsMatch[0].length) : rawLine;

  const re =
    /^\s*(\[(?:![a-z]+)+:\$)?Câu\s+\d+(?:\$\])?(?:\[(?:![a-z]+)+:\$)?(?:\s*\((?:Nhận\s*biết|Biết|Thông\s*hiểu|Hiểu|Vận\s*dụng(?:\s*cao)?|NB|TH|VD|VDC)\))?(?:\$\])?(?:\[(?:![a-z]+)+:\$)?\s*[.:]?\s*(\$\])?\s*/i;
  const m = afterImgs.match(re);
  if (!m) return rawLine.trim();

  let rest = afterImgs.slice(m[0].length).trim();
  const openTag = m[1] || "";
  const closedTag = Boolean(m[2]) || m[0].includes("$]");
  // If an opening formatting tag was consumed without its closing "$]", re-open it so tags stay balanced
  if (openTag && !closedTag && rest) {
    rest = `${openTag}${rest}`;
  }
  if (leadingImgs) {
    return rest ? `${rest}\n${leadingImgs}` : leadingImgs;
  }
  return rest;
}

function detectPartHeader(plainLine: string): { part: "I" | "II" | "III" | "IV"; type: QuestionType; title: string } | null {
  const m = plainLine.match(/^PHẦN\s+(IV|III|II|I)\b[.:]?\s*(.*)$/i);
  if (!m) return null;
  const roman = m[1].toUpperCase() as "I" | "II" | "III" | "IV";
  const rest = m[2].trim();
  const lower = rest.toLowerCase();

  if (lower.includes("tự luận")) {
    return {
      part: roman,
      type: "essay",
      title: rest || "Tự luận",
    };
  }
  if (lower.includes("đúng sai") || lower.includes("đúng/sai") || lower.includes("đúng - sai")) {
    return {
      part: roman,
      type: "true_false",
      title: rest || "Câu trắc nghiệm đúng sai",
    };
  }
  if (lower.includes("trả lời ngắn") || lower.includes("điền khuyết")) {
    return {
      part: roman,
      type: "short_answer",
      title: rest || "Câu trắc nghiệm yêu cầu trả lời ngắn",
    };
  }
  if (lower.includes("nhiều phương án") || lower.includes("một đáp án") || lower.includes("nhiều đáp án")) {
    return {
      part: roman,
      type: "multiple_choice",
      title: rest || "Câu trắc nghiệm nhiều phương án lựa chọn",
    };
  }

  if (roman === "I") {
    return {
      part: "I",
      type: "multiple_choice",
      title: rest || "Câu trắc nghiệm nhiều phương án lựa chọn",
    };
  }
  if (roman === "II") {
    return {
      part: "II",
      type: "true_false",
      title: rest || "Câu trắc nghiệm đúng sai",
    };
  }
  if (roman === "IV") {
    return {
      part: "IV",
      type: "essay",
      title: rest || "Tự luận",
    };
  }
  return {
    part: "III",
    type: "short_answer",
    title: rest || "Câu trắc nghiệm yêu cầu trả lời ngắn",
  };
}

export function splitMultipleChoiceOptions(rawBlock: string): {
  stem: string;
  options: { A: string; B: string; C: string; D: string };
  detectedCorrect: string;
} {
  // Find positions of A., B., C., D. (possibly wrapped in [!b!u!cl:$A.$], split across runs like [!b:$A$]. or [!b!u:$C$][!u:$.$], or inline after space/newline/tab/closing tag "$]")
  const optRegex =
    /(?:^|[\n\t]|\s+|\$\])(\[(?:![a-z]+)+:\$\s*)?([A-D])(\$\])?(\[(?:![a-z]+)+:\$)?\.\s*(\$\])?\s*/g;
  const matches: Array<{
    letter: "A" | "B" | "C" | "D";
    index: number;
    markerStart: number;
    end: number;
    rawMarker: string;
    openTag: string;
    hasUnclosedTag: boolean;
  }> = [];
  let m: RegExpExecArray | null;

  while ((m = optRegex.exec(rawBlock)) !== null) {
    const letter = m[2] as "A" | "B" | "C" | "D";
    // Ensure monotonic order A -> B -> C -> D (avoid matching stray "A." inside stem)
    if (matches.length === 0 && letter !== "A") continue;
    const prev = matches[matches.length - 1];
    if (prev && letter.charCodeAt(0) !== prev.letter.charCodeAt(0) + 1) continue;

    // Keep "$]" belonging to the previous option's closing tag!
    const startsWithClosingTag = m[0].startsWith("$]");
    const markerStart = startsWithClosingTag ? m.index + 2 : m.index;
    const openTag = m[1] || "";
    const letterCloseTag = m[3] || "";
    const dotOpenTag = m[4] || "";
    const dotCloseTag = m[5] || "";
    const hasUnclosedTag = dotOpenTag
      ? !dotCloseTag
      : Boolean(openTag && !letterCloseTag && !dotCloseTag);

    matches.push({
      letter,
      index: markerStart,
      markerStart,
      end: m.index + m[0].length,
      rawMarker: m[0],
      openTag,
      hasUnclosedTag,
    });
  }

  if (matches.length < 2) {
    return {
      stem: rawBlock.trim(),
      options: { A: "", B: "", C: "", D: "" },
      detectedCorrect: "",
    };
  }

  const stem = rawBlock.slice(0, matches[0].index).trim();
  const options: { A: string; B: string; C: string; D: string } = { A: "", B: "", C: "", D: "" };
  let detectedCorrect = "";

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const next = matches[i + 1];
    let slice = rawBlock.slice(cur.end, next ? next.index : rawBlock.length).trim();

    // If the option marker opened a formatting tag (e.g. "[!b!u!cl:$B. text$]") without closing it inside the marker,
    // strip the orphan trailing "$]" so the option text stays clean.
    if (cur.hasUnclosedTag && slice.endsWith("$]")) {
      slice = slice.slice(0, -2).trim();
    }

    options[cur.letter] = slice;
    if (
      !detectedCorrect &&
      (cur.openTag.includes("!hl") ||
        cur.openTag.includes("!u") ||
        cur.rawMarker.includes("!hl") ||
        cur.rawMarker.includes("!u") ||
        slice.includes("!hl"))
    ) {
      detectedCorrect = cur.letter;
    }
  }

  return { stem, options, detectedCorrect };
}

function splitTrueFalseOptions(rawBlock: string): {
  stem: string;
  options: { A: string; B: string; C: string; D: string };
  detectedCorrect: string;
} {
  const lines = rawBlock.split("\n");
  const stemLines: string[] = [];
  const options: { A: string; B: string; C: string; D: string } = { A: "", B: "", C: "", D: "" };
  const letterMap: Record<string, "A" | "B" | "C" | "D"> = { a: "A", b: "B", c: "C", d: "D" };
  const tfDetected: Record<"A" | "B" | "C" | "D", boolean> = {
    A: false,
    B: false,
    C: false,
    D: false,
  };
  let anyUnderlineDetected = false;

  let currentOpt: "A" | "B" | "C" | "D" | null = null;

  for (const line of lines) {
    const plain = stripAzotaTags(line);
    const m = plain.match(/^([a-d])[.)]\s*(.*)$/);
    if (m && letterMap[m[1]]) {
      currentOpt = letterMap[m[1]];
      const leadRegex =
        /^\s*(\[(?:![a-z]+)+:\$\s*)?([a-d])(\$\])?(\[(?:![a-z]+)+:\$)?[.)]\s*(\$\])?\s*/;
      const leadMatch = line.match(leadRegex);
      const leadTag = leadMatch?.[1] || "";
      const punctTag = leadMatch?.[4] || "";
      const markerTags = `${leadTag}${punctTag}`;
      if (markerTags.includes("!u") || markerTags.includes("!hl")) {
        tfDetected[currentOpt] = true;
        anyUnderlineDetected = true;
      }
      // Remove the leading a./b./c./d. marker while preserving formatting in the rest of the line
      let cleaned = line.replace(leadRegex, "").trim();
      const hasUnclosedTag = punctTag
        ? !leadMatch?.[5]
        : Boolean(leadTag && !leadMatch?.[3] && !leadMatch?.[5]);
      if (hasUnclosedTag && cleaned.endsWith("$]")) {
        cleaned = cleaned.slice(0, -2).trim();
      }
      options[currentOpt] = cleaned;
    } else if (currentOpt) {
      options[currentOpt] = `${options[currentOpt]}\n${line.trim()}`.trim();
    } else {
      stemLines.push(line);
    }
  }

  const detectedCorrect = anyUnderlineDetected
    ? (["A", "B", "C", "D"] as const).map((k) => (tfDetected[k] ? "Đ" : "S")).join(",")
    : "";

  return { stem: stemLines.join("\n").trim(), options, detectedCorrect };
}

function parseAnswerKeySection(lines: string[]): {
  partI: Map<number, string>;
  partII: Map<number, string>;
  partIII: Map<number, string>;
} {
  const partI = new Map<number, string>();
  const partII = new Map<number, string>();
  const partIII = new Map<number, string>();

  let currentPart: "I" | "II" | "III" = "I";

  for (const rawLine of lines) {
    const plain = stripAzotaTags(rawLine);
    if (!plain) continue;

    const partMatch = plain.match(/^Phần\s+(III|II|I)\b/i);
    if (partMatch) {
      currentPart = partMatch[1].toUpperCase() as "I" | "II" | "III";
      continue;
    }

    const qMatch = plain.match(/^Câu\s+(\d+)[.:]?\s*(.+)$/i);
    if (!qMatch) continue;

    const num = Number(qMatch[1]);
    const ansText = qMatch[2].trim();

    if (currentPart === "I") {
      const letter = ansText.match(/^([A-D])\b/i);
      if (letter) partI.set(num, letter[1].toUpperCase());
    } else if (currentPart === "II") {
      // Example: "a Đ  b S  c S  d Đ"
      const tfMatches = [...ansText.matchAll(/([a-d])[.):\s]+([ĐDS])/gi)];
      if (tfMatches.length > 0) {
        const map: Record<string, string> = { a: "Đ", b: "Đ", c: "Đ", d: "Đ" };
        for (const tm of tfMatches) {
          const l = tm[1].toLowerCase();
          const v = tm[2].toUpperCase() === "S" ? "S" : "Đ";
          map[l] = v;
        }
        partII.set(num, `${map.a},${map.b},${map.c},${map.d}`);
      }
    } else if (currentPart === "III") {
      partIII.set(num, ansText.replace(/\.$/, "").trim());
    }
  }

  return { partI, partII, partIII };
}

function parseSolutionsSection(lines: string[]): Map<string, string> {
  // Key: `${part}-${num}` -> explanation text
  const map = new Map<string, string>();
  let currentPart: "I" | "II" | "III" | "IV" = "I";
  let currentNum: number | null = null;
  let buffer: string[] = [];

  const flush = () => {
    if (currentNum !== null && buffer.length > 0) {
      const joined = buffer.join("\n").trim();
      if (joined) {
        map.set(`${currentPart}-${currentNum}`, joined);
      }
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const plain = stripAzotaTags(rawLine);
    if (
      (!plain &&
        !rawLine.includes("[img:$") &&
        !rawLine.includes("[[TBL]]") &&
        !rawLine.includes("[[/TBL]]")) ||
      /^-+\s*HẾT\s*-+$/i.test(plain)
    )
      continue;

    const partHeader = detectPartHeader(plain);
    if (partHeader) {
      flush();
      currentPart = partHeader.part;
      currentNum = null;
      continue;
    }

    const qMatch = plain.match(/^Câu\s+(\d+)[.:]?\s*(.*)$/i);
    if (qMatch) {
      flush();
      currentNum = Number(qMatch[1]);
      continue;
    }

    if (currentNum !== null) {
      buffer.push(rawLine);
    }
  }
  flush();

  return map;
}

function stripInlineExplanationLabel(rawLine: string): string {
  const plain = stripAzotaTags(rawLine).trim();
  if (/^(?:Hướng dẫn giải(?:\s+chi\s+tiết)?|Lời giải(?:\s+chi\s+tiết)?)\s*:?\s*$/i.test(plain)) {
    return "";
  }
  const re =
    /^\s*(\[(?:![a-z]+)+:\$)?(?:Hướng dẫn giải(?:\s+chi\s+tiết)?|Lời giải(?:\s+chi\s+tiết)?)\s*:\s*(\$\])?\s*/i;
  const m = rawLine.match(re);
  if (!m) return rawLine;
  let rest = rawLine.slice(m[0].length).trim();
  const openTag = m[1] || "";
  const closedTag = Boolean(m[2]) || m[0].includes("$]");
  if (openTag && !closedTag && rest) {
    rest = `${openTag}${rest}`;
  }
  return rest;
}

function extractTrueFalseFromExplanation(expText: string): string {
  if (!expText) return "";
  const lines = expText.split("\n");
  const found: Partial<Record<"a" | "b" | "c" | "d", "Đ" | "S">> = {};
  for (const raw of lines) {
    const plain = stripAzotaTags(raw).trim();
    const m = plain.match(/^([a-d])[.):\s]+(Đúng|Sai|Đ|S)\b/i);
    if (m) {
      const key = m[1].toLowerCase() as "a" | "b" | "c" | "d";
      const val = m[2].toLowerCase().startsWith("s") ? "S" : "Đ";
      found[key] = val;
    }
  }
  if (Object.keys(found).length >= 2) {
    return `${found.a || "Đ"},${found.b || "Đ"},${found.c || "Đ"},${found.d || "Đ"}`;
  }
  return "";
}

function isStandaloneSolutionSectionHeader(
  allLines: string[],
  idx: number,
  answerKeyStart: number
): boolean {
  const plain = stripAzotaTags(allLines[idx]).trim();
  if (!/^(?:HƯỚNG DẪN GIẢI|LỜI GIẢI)\b/i.test(plain)) return false;

  // If this heading appears after an end-of-exam "ĐÁP ÁN" section, it's definitely the solution section
  if (answerKeyStart !== -1 && idx > answerKeyStart) {
    return true;
  }

  // If "--- HẾT ---" appeared earlier in the document, anything after it is an end-of-exam section
  for (let k = idx - 1; k >= 0; k--) {
    const prevPlain = stripAzotaTags(allLines[k]).trim();
    if (/^-+\s*HẾT\s*-+$/i.test(prevPlain)) {
      return true;
    }
  }

  // Inline "Hướng dẫn giải:" inside a question usually ends with ":" and is followed by explanation text
  // (not "PHẦN I..." or "Câu 1."), and more multiple-choice option lines ("A. ... B. ...") appear later.
  let nextNonEmpty = "";
  for (let k = idx + 1; k < allLines.length; k++) {
    const p = stripAzotaTags(allLines[k]).trim();
    if (p) {
      nextNonEmpty = p;
      break;
    }
  }

  const nextStartsSection =
    /^PHẦN\s+(IV|III|II|I)\b/i.test(nextNonEmpty) || /^Câu\s+1\b[.:]?/i.test(nextNonEmpty);
  if (!nextStartsSection) {
    return false;
  }

  // Ensure there are no multiple-choice A./B. option blocks remaining after this heading
  // (which would mean we're still in the middle of exam questions)
  for (let k = idx + 1; k < allLines.length; k++) {
    const p = stripAzotaTags(allLines[k]).trim();
    if (/(?:^|\s)A\.\s+.+\s+B\.\s+/.test(p)) {
      return false;
    }
  }

  return true;
}

export function parseAzotaMarkup(markup: string): ParsedExamOutput {
  const allLines = markup.replace(/\r\n/g, "\n").split("\n");

  // Locate optional end-of-exam sections: "ĐÁP ÁN" table and standalone "HƯỚNG DẪN GIẢI"
  let answerKeyStart = -1;
  let solutionStart = -1;

  for (let i = 0; i < allLines.length; i++) {
    const plain = stripAzotaTags(allLines[i]);
    if (
      answerKeyStart === -1 &&
      i > 5 &&
      (/ĐÁP ÁN ĐỀ/i.test(plain) || /^ĐÁP ÁN\s*$/i.test(plain))
    ) {
      answerKeyStart = i;
    } else if (
      solutionStart === -1 &&
      isStandaloneSolutionSectionHeader(allLines, i, answerKeyStart)
    ) {
      solutionStart = i;
    }
  }

  let examEnd = allLines.length;
  if (answerKeyStart !== -1) examEnd = Math.min(examEnd, answerKeyStart);
  if (solutionStart !== -1) examEnd = Math.min(examEnd, solutionStart);

  const examLines = allLines.slice(0, examEnd);
  const answerLines =
    answerKeyStart !== -1
      ? allLines.slice(answerKeyStart, solutionStart !== -1 ? solutionStart : allLines.length)
      : [];
  const solutionLines = solutionStart !== -1 ? allLines.slice(solutionStart) : [];

  const answerKey = parseAnswerKeySection(answerLines);
  const solutions = parseSolutionsSection(solutionLines);

  // Parse questions from examLines
  const questions: ParsedQuestion[] = [];
  let currentPart: "I" | "II" | "III" | "IV" = "I";
  let currentType: QuestionType = "multiple_choice";
  let currentPartTitle = "Câu trắc nghiệm nhiều phương án lựa chọn";

  let currentQNum: number | null = null;
  let currentQRawLines: string[] = [];

  // Shared context block state (e.g. "Sử dụng các thông tin sau cho Câu 1 và Câu 2: ...")
  let collectingContext = false;
  let pendingContextLines: string[] = [];
  let activeContextText = "";
  let activeContextTargets: Set<number> | null = null;

  const finalizePendingContext = () => {
    if (collectingContext) {
      activeContextText = pendingContextLines.join("\n").trim();
      collectingContext = false;
      pendingContextLines = [];
    }
  };

  const clearContext = () => {
    collectingContext = false;
    pendingContextLines = [];
    activeContextText = "";
    activeContextTargets = null;
  };

  const flushQuestion = () => {
    if (currentQNum === null || currentQRawLines.length === 0) return;

    // Separate inline "Đáp án:" / "Lời giải:" / "Hướng dẫn giải:" if present inside a question
    const bodyLines: string[] = [];
    const inlineExpLines: string[] = [];
    let inInlineExp = false;

    for (const ln of currentQRawLines) {
      const plain = stripAzotaTags(ln);
      if (
        !inInlineExp &&
        (/^(?:Đáp án|Lời giải(?:\s+chi\s+tiết)?|Hướng dẫn giải(?:\s+chi\s+tiết)?)\s*:/i.test(
          plain
        ) ||
          /^(?:Hướng dẫn giải(?:\s+chi\s+tiết)?|Lời giải(?:\s+chi\s+tiết)?)\s*$/i.test(plain))
      ) {
        inInlineExp = true;
        const cleanedFirst = stripInlineExplanationLabel(ln);
        if (cleanedFirst) {
          inlineExpLines.push(cleanedFirst);
        }
        continue;
      }
      if (inInlineExp) {
        inlineExpLines.push(ln);
      } else {
        bodyLines.push(ln);
      }
    }

    const rawBody = bodyLines.join("\n").trim();
    const inlineExp = inlineExpLines.join("\n").trim();
    const keyStr = `${currentPart}-${currentQNum}`;
    const explanation = solutions.get(keyStr) || inlineExp;

    const attachSharedContext = (stem: string) => {
      if (activeContextText && activeContextTargets?.has(currentQNum!)) {
        return `[[CTX]]\n${activeContextText}\n[[/CTX]]\n${stem}`;
      }
      return stem;
    };

    if (currentType === "multiple_choice") {
      const { stem, options, detectedCorrect } = splitMultipleChoiceOptions(rawBody);
      const fromKey = answerKey.partI.get(currentQNum);
      let fromExp = "";
      if (!fromKey && !detectedCorrect && explanation) {
        const plainExp = stripAzotaTags(explanation);
        const m =
          plainExp.match(/(?:Đáp án(?:\s+đúng)?|Chọn(?:\s+đáp án)?)\s*[:\-]?\s*([A-D])\b/i);
        if (m) fromExp = m[1].toUpperCase();
      }
      questions.push({
        part: currentPart,
        part_title: currentPartTitle,
        question_type: "multiple_choice",
        number_in_part: currentQNum,
        content: attachSharedContext(stem),
        option_a: options.A,
        option_b: options.B,
        option_c: options.C,
        option_d: options.D,
        correct_option: fromKey || detectedCorrect || fromExp || "A",
        explanation,
        points: 0.25,
      });
    } else if (currentType === "true_false") {
      const { stem, options, detectedCorrect } = splitTrueFalseOptions(rawBody);
      const fromExp = !detectedCorrect ? extractTrueFalseFromExplanation(explanation) : "";
      const fromKey = answerKey.partII.get(currentQNum) || detectedCorrect || fromExp || "Đ,Đ,Đ,Đ";
      questions.push({
        part: currentPart,
        part_title: currentPartTitle,
        question_type: "true_false",
        number_in_part: currentQNum,
        content: attachSharedContext(stem),
        option_a: options.A,
        option_b: options.B,
        option_c: options.C,
        option_d: options.D,
        correct_option: fromKey,
        explanation,
        points: 1.0,
      });
    } else if (currentType === "essay") {
      questions.push({
        part: currentPart,
        part_title: currentPartTitle,
        question_type: "essay",
        number_in_part: currentQNum,
        content: attachSharedContext(rawBody),
        option_a: "",
        option_b: "",
        option_c: "",
        option_d: "",
        correct_option: "",
        explanation,
        points: 1.0,
      });
    } else {
      let fromKey = answerKey.partIII.get(currentQNum) || "";
      let shortContent = rawBody;
      if (!fromKey && inlineExp) {
        const m = stripAzotaTags(inlineExp).match(/Đáp án(?:\s+đúng)?\s*:\s*([^\n]+)/i);
        if (m) fromKey = m[1].replace(/\.$/, "").trim();
      }
      // Support McMix/SmartTest short-answer format where the trailing line is "A. <answer>"
      if (!fromKey) {
        const rawShortLines = rawBody.split("\n");
        for (let idx = rawShortLines.length - 1; idx >= 0; idx--) {
          const pl = stripAzotaTags(rawShortLines[idx]);
          if (!pl) continue;
          const ansLineMatch = pl.match(/^A\.\s*(.+)$/i);
          if (ansLineMatch) {
            fromKey = ansLineMatch[1].replace(/\.$/, "").trim();
            rawShortLines.splice(idx, 1);
            shortContent = rawShortLines.join("\n").trim();
          }
          break;
        }
      }
      questions.push({
        part: currentPart,
        part_title: currentPartTitle,
        question_type: "short_answer",
        number_in_part: currentQNum,
        content: attachSharedContext(shortContent),
        option_a: "",
        option_b: "",
        option_c: "",
        option_d: "",
        correct_option: fromKey,
        explanation,
        points: 0.25,
      });
    }

    currentQNum = null;
    currentQRawLines = [];
  };

  for (const rawLine of examLines) {
    const plain = stripAzotaTags(rawLine);
    if (
      !plain &&
      !rawLine.includes("[img:$") &&
      !rawLine.includes("[[TBL]]") &&
      !rawLine.includes("[[/TBL]]")
    )
      continue;
    // Skip standalone McMix/SmartTest group markers like <g1>, <g3>, </g1>, <#>
    if (/^<\/?(?:g\d+|#)\s*>$/i.test(plain)) continue;
    if (/^-+\s*HẾT\s*-+$/i.test(plain)) {
      flushQuestion();
      break;
    }

    const partHeader = detectPartHeader(plain);
    if (partHeader) {
      flushQuestion();
      clearContext();
      currentPart = partHeader.part;
      currentType = partHeader.type;
      currentPartTitle = partHeader.title;
      continue;
    }

    const sharedCtx = detectSharedContextLine(rawLine, plain);
    if (sharedCtx) {
      flushQuestion();
      clearContext();
      collectingContext = true;
      activeContextTargets = sharedCtx.targetNums;
      if (sharedCtx.bodyRaw) {
        pendingContextLines.push(sharedCtx.bodyRaw);
      }
      continue;
    }

    const qMatch = plain.match(/^Câu\s+(\d+)(?:\s*\([^)]{1,24}\))?\s*[.:]?\s*(.*)$/i);
    if (qMatch) {
      flushQuestion();
      finalizePendingContext();
      const nextNum = Number(qMatch[1]);
      if (activeContextTargets && !activeContextTargets.has(nextNum)) {
        clearContext();
      }
      currentQNum = nextNum;
      const strippedFirst = stripQuestionNumberPrefix(rawLine);
      currentQRawLines = [strippedFirst];
      continue;
    }

    if (collectingContext) {
      pendingContextLines.push(rawLine);
    } else if (currentQNum !== null) {
      currentQRawLines.push(rawLine);
    }
  }
  flushQuestion();

  const part1 = questions.filter((q) => q.question_type === "multiple_choice").length;
  const part2 = questions.filter((q) => q.question_type === "true_false").length;
  const part3 = questions.filter((q) => q.question_type === "short_answer").length;
  const part4 = questions.filter((q) => q.question_type === "essay").length;

  return {
    questions,
    summary: {
      total: questions.length,
      part1,
      part2,
      part3,
      part4,
    },
  };
}
