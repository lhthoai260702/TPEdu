import { splitQuestionContext } from "./azota-markup";

export type OptionKey = "A" | "B" | "C" | "D";
export type ShufflePartKey = "I" | "II" | "III";

const VALID_SHUFFLE_PARTS = new Set<string>(["I", "II", "III"]);

/**
 * Parses `shuffle_parts_json` (or an array of part keys).
 * Returns `null` when unset/empty (legacy behavior: shuffle all non-essay parts when `shuffle_questions` is on).
 * Returns a normalized array of part keys (e.g. ["I", "II"]) when specific parts were chosen.
 */
export function parseShuffleParts(
  raw: string | string[] | null | undefined
): ShufflePartKey[] | null {
  if (raw === null || raw === undefined) return null;
  let arr: unknown[] | null = null;
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return null;
    }
  }
  if (!arr) return null;
  const normalized: ShufflePartKey[] = [];
  for (const item of arr) {
    const key = String(item || "").trim().toUpperCase();
    if (VALID_SHUFFLE_PARTS.has(key) && !normalized.includes(key as ShufflePartKey)) {
      normalized.push(key as ShufflePartKey);
    }
  }
  return normalized;
}

export function formatShufflePartsLabel(parts: ShufflePartKey[] | null): string {
  if (!parts || parts.length === 0) return "tất cả các phần";
  return `Phần ${parts.join(", ")}`;
}

const OPTION_KEYS: OptionKey[] = ["A", "B", "C", "D"];
const TF_LABELS = ["a)", "b)", "c)", "d)"] as const;

export interface ShuffleableQuestion {
  id: number;
  order_index: number;
  part: string;
  question_type: "multiple_choice" | "true_false" | "short_answer" | "essay";
  content: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  points: number;
}

export interface DisplayMcOption {
  displayKey: OptionKey;
  originalKey: OptionKey;
  text: string;
}

export interface DisplayTfOption {
  displayIdx: number;
  originalIdx: number;
  label: string;
  text: string;
}

export type PreparedExamQuestion<T extends ShuffleableQuestion = ShuffleableQuestion> = T & {
  display_index: number;
  display_options: DisplayMcOption[];
  display_tf_options: DisplayTfOption[];
};

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getOptionText(q: ShuffleableQuestion, key: OptionKey): string {
  switch (key) {
    case "A":
      return q.option_a || "";
    case "B":
      return q.option_b || "";
    case "C":
      return q.option_c || "";
    case "D":
      return q.option_d || "";
  }
}

/**
 * Prepares exam questions for a student attempt.
 * When `shouldShuffle` is true:
 * - Preserves the exact order of parts (e.g. Phần I -> Phần II -> Phần III).
 * - If `shuffleParts` is provided (non-null array), ONLY shuffles parts included in `shuffleParts`.
 *   Otherwise (legacy `null`/`undefined`), shuffles all non-essay parts.
 * - Shuffles question order ONLY within each enabled part (keeping shared-context clusters together).
 * - Shuffles answer option order within each multiple-choice and true/false question in enabled parts.
 */
export function prepareExamQuestions<T extends ShuffleableQuestion>(
  questions: T[],
  shouldShuffle: boolean,
  rng: () => number = Math.random,
  shuffleParts?: string[] | null
): PreparedExamQuestion<T>[] {
  const allowedParts = Array.isArray(shuffleParts)
    ? new Set(shuffleParts.map((p) => p.trim().toUpperCase()))
    : null;

  const isPartShuffled = (partKey: string, isEssayGroup: boolean): boolean => {
    if (!shouldShuffle || isEssayGroup) return false;
    if (allowedParts !== null) {
      return allowedParts.has(partKey.trim().toUpperCase());
    }
    return true;
  };

  // Group questions by part while preserving first-seen part order
  const partGroups = new Map<string, T[]>();
  for (const q of questions) {
    const partKey = (q.part || "I").trim();
    if (!partGroups.has(partKey)) {
      partGroups.set(partKey, []);
    }
    partGroups.get(partKey)!.push(q);
  }

  const orderedQuestions: T[] = [];
  for (const [partKey, group] of partGroups.entries()) {
    const isEssayGroup = group.every((q) => q.question_type === "essay");
    if (isPartShuffled(partKey, isEssayGroup)) {
      // Keep consecutive questions that share the same [[CTX]] passage together as a single shuffle unit
      const units: T[][] = [];
      let prevCtx = "";
      for (const q of group) {
        const { context } = splitQuestionContext(q.content);
        if (context && context === prevCtx && units.length > 0) {
          units[units.length - 1].push(q);
        } else {
          units.push([q]);
          prevCtx = context;
        }
      }
      const shuffledUnits = shuffleArray(units, rng);
      for (const u of shuffledUnits) {
        orderedQuestions.push(...u);
      }
    } else {
      orderedQuestions.push(...group);
    }
  }

  return orderedQuestions.map((q, idx) => {
    const qType = q.question_type || "multiple_choice";
    const partKey = (q.part || "I").trim();
    const shuffleThisQuestion = isPartShuffled(partKey, qType === "essay");

    let display_options: DisplayMcOption[] = [];
    let display_tf_options: DisplayTfOption[] = [];

    if (qType === "multiple_choice") {
      const nonEmpty = OPTION_KEYS.map((key) => ({
        originalKey: key,
        text: getOptionText(q, key),
      })).filter((o) => Boolean(o.text));

      const arranged = shuffleThisQuestion ? shuffleArray(nonEmpty, rng) : nonEmpty;
      display_options = arranged.map((o, i) => ({
        displayKey: OPTION_KEYS[i],
        originalKey: o.originalKey,
        text: o.text,
      }));
    } else if (qType === "true_false") {
      const nonEmpty = OPTION_KEYS.map((key, originalIdx) => ({
        originalIdx,
        text: getOptionText(q, key),
      })).filter((o) => Boolean(o.text));

      const arranged = shuffleThisQuestion ? shuffleArray(nonEmpty, rng) : nonEmpty;
      display_tf_options = arranged.map((o, displayIdx) => ({
        displayIdx,
        originalIdx: o.originalIdx,
        label: TF_LABELS[displayIdx] || `${String.fromCharCode(97 + displayIdx)})`,
        text: o.text,
      }));
    }

    return {
      ...q,
      display_index: idx + 1,
      display_options,
      display_tf_options,
    };
  });
}

/**
 * Translates a canonical answer (stored using original option keys/indices)
 * into the displayed option keys/order shown to the student during their attempt.
 */
export function mapCanonicalAnswerToDisplay(
  q: PreparedExamQuestion,
  canonicalValue: string | null | undefined
): string | null {
  if (!canonicalValue) return null;
  const qType = q.question_type || "multiple_choice";

  if (qType === "multiple_choice") {
    const upper = canonicalValue.trim().toUpperCase();
    const matched = q.display_options.find((o) => o.originalKey === upper);
    return matched ? matched.displayKey : upper;
  }

  if (qType === "true_false") {
    const canonicalParts = canonicalValue.split(",").map((s) => s.trim().toUpperCase());
    if (q.display_tf_options.length === 0) return canonicalValue;
    return q.display_tf_options
      .map((opt) => canonicalParts[opt.originalIdx] || "—")
      .join(",");
  }

  return canonicalValue;
}
