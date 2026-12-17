export interface QuestionAssetTextFields {
  content?: string | null;
  option_a?: string | null;
  option_b?: string | null;
  option_c?: string | null;
  option_d?: string | null;
  correct_option?: string | null;
  explanation?: string | null;
}

const ASSET_TEXT_KEYS = [
  "content",
  "option_a",
  "option_b",
  "option_c",
  "option_d",
  "correct_option",
  "explanation",
] as const;

// Matches both [img:$key$] and [!m:$key$] (MathML / MathType) tokens used by AzotaRichText.
const ASSET_TOKEN_REGEX = /\[(img|!m):\$([^$\]]+)\$\]/g;

/**
 * Safely parse an assets_json column string into a plain key-value map.
 */
export function parseQuestionAssetsJson<T = unknown>(
  raw: string | null | undefined
): Record<string, T> {
  if (!raw || raw === "{}") return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
    return {};
  } catch {
    return {};
  }
}

/**
 * Extract all unique asset keys referenced via [img:$key$] or [!m:$key$]
 * across a question's content, options A-D, and explanation.
 */
export function extractReferencedAssetKeys(question: QuestionAssetTextFields): string[] {
  const seen = new Set<string>();
  const keys: string[] = [];

  for (const field of ASSET_TEXT_KEYS) {
    const text = question[field];
    if (!text) continue;
    ASSET_TOKEN_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ASSET_TOKEN_REGEX.exec(text)) !== null) {
      const key = match[2];
      if (key && !seen.has(key)) {
        seen.add(key);
        keys.push(key);
      }
    }
  }

  return keys;
}

/**
 * Slice a shared asset map down to only the keys actually referenced by one question (AD-1).
 */
export function sliceQuestionAssets<T>(
  question: QuestionAssetTextFields,
  allAssets: Record<string, T> | null | undefined
): Record<string, T> {
  if (!allAssets || typeof allAssets !== "object" || Array.isArray(allAssets)) {
    return {};
  }

  const referenced = extractReferencedAssetKeys(question);
  const sliced: Record<string, T> = {};

  for (const key of referenced) {
    if (Object.prototype.hasOwnProperty.call(allAssets, key)) {
      sliced[key] = allAssets[key];
    }
  }

  return sliced;
}

/**
 * Namespace a question's asset keys with a unique prefix (e.g. `qb_${questionId}_`)
 * so merging questions from multiple bank folders into one Exam snapshot never collides (AD-1).
 */
export function namespaceQuestionAssets<
  Q extends QuestionAssetTextFields,
  T = unknown,
>(
  question: Q,
  assets: Record<string, T> | null | undefined,
  prefix: string
): { question: Q; assets: Record<string, T> } {
  const sourceAssets =
    assets && typeof assets === "object" && !Array.isArray(assets) ? assets : {};
  const sliced = sliceQuestionAssets(question, sourceAssets);
  const slicedKeys = Object.keys(sliced);

  if (!prefix || slicedKeys.length === 0) {
    return {
      question: { ...question },
      assets: sliced,
    };
  }

  const namespacedAssets: Record<string, T> = {};
  for (const key of slicedKeys) {
    namespacedAssets[`${prefix}${key}`] = sliced[key];
  }

  const nextQuestion: Q = { ...question };
  const rewriteText = (text: string): string =>
    text.replace(ASSET_TOKEN_REGEX, (full, tag: string, key: string) => {
      if (Object.prototype.hasOwnProperty.call(sliced, key)) {
        return `[${tag}:$${prefix}${key}$]`;
      }
      return full;
    });

  for (const field of ASSET_TEXT_KEYS) {
    const val = nextQuestion[field];
    if (typeof val === "string" && val.length > 0) {
      (nextQuestion as Record<string, unknown>)[field] = rewriteText(val);
    }
  }

  return {
    question: nextQuestion,
    assets: namespacedAssets,
  };
}
