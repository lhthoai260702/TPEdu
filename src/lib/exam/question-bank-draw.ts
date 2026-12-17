export type BankPart = "I" | "II" | "III" | "IV";

export interface DrawCandidateQuestion {
  id: number;
  folder_id: number;
  part: BankPart;
  context_group_key: string;
  context_order: number;
}

export interface DrawUnit<T extends DrawCandidateQuestion = DrawCandidateQuestion> {
  unitKey: string;
  contextGroupKey: string;
  size: number;
  questions: T[];
}

export type DrawExactResult<T extends DrawCandidateQuestion> =
  | {
      ok: true;
      units: DrawUnit<T>[];
      questions: T[];
      available: number;
    }
  | {
      ok: false;
      code: "INVALID_TARGET";
      requested: number;
      available: number;
    }
  | {
      ok: false;
      code: "EXCEEDS_AVAILABLE";
      requested: number;
      available: number;
    }
  | {
      ok: false;
      code: "UNSOLVABLE_CONTEXT_COMBINATION";
      requested: number;
      available: number;
      nearest_achievable: number[];
    };

export type SwapAtomicResult<T extends DrawCandidateQuestion> =
  | {
      ok: true;
      swapped: true;
      units: DrawUnit<T>[];
      questions: T[];
    }
  | {
      ok: false;
      swapped: false;
      code: "POOL_EXHAUSTED";
    };

function safeRandomIndex(length: number, rng: () => number): number {
  if (length <= 1) return 0;
  const r = rng();
  const clamped = Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.9999999999999999) : 0;
  return Math.floor(clamped * length);
}

/**
 * Pure Fisher-Yates shuffle returning a new array.
 */
export function shuffleArray<T>(
  items: readonly T[],
  rng: () => number = Math.random
): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = safeRandomIndex(i + 1, rng);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Partition candidate Bank Questions into atomic Draw Units (INV-3, INV-5, AD-3):
 * - Standalone questions (`context_group_key === ""`) become 1-question units.
 * - Questions sharing a non-empty `context_group_key` within the same folder
 *   become one indivisible unit ordered by `context_order ASC, id ASC`.
 * - Duplicate question IDs are ignored defensively.
 */
export function buildDrawUnits<T extends DrawCandidateQuestion>(
  questions: readonly T[]
): DrawUnit<T>[] {
  const seenIds = new Set<number>();
  const units: DrawUnit<T>[] = [];
  const contextBuckets = new Map<string, T[]>();
  const contextOrderKeys: string[] = [];

  for (const q of questions) {
    if (seenIds.has(q.id)) continue;
    seenIds.add(q.id);

    const ctxKey = (q.context_group_key || "").trim();
    if (!ctxKey) {
      units.push({
        unitKey: `q:${q.id}`,
        contextGroupKey: "",
        size: 1,
        questions: [q],
      });
    } else {
      const bucketKey = `${q.folder_id}::${ctxKey}`;
      let bucket = contextBuckets.get(bucketKey);
      if (!bucket) {
        bucket = [];
        contextBuckets.set(bucketKey, bucket);
        contextOrderKeys.push(bucketKey);
      }
      bucket.push(q);
    }
  }

  for (const bucketKey of contextOrderKeys) {
    const bucket = contextBuckets.get(bucketKey);
    if (!bucket || bucket.length === 0) continue;
    bucket.sort((a, b) => a.context_order - b.context_order || a.id - b.id);
    const first = bucket[0];
    const ctxKey = (first.context_group_key || "").trim();
    units.push({
      unitKey: `ctx:${first.folder_id}:${ctxKey}`,
      contextGroupKey: ctxKey,
      size: bucket.length,
      questions: bucket,
    });
  }

  return units;
}

function extractNearestFromReachable(
  reachable: Uint8Array,
  targetCount: number,
  maxCheck: number
): number[] {
  let below = -1;
  for (let s = Math.min(targetCount - 1, maxCheck); s >= 1; s--) {
    if (reachable[s] === 1) {
      below = s;
      break;
    }
  }

  let above = -1;
  for (let s = Math.max(1, targetCount + 1); s <= maxCheck; s++) {
    if (reachable[s] === 1) {
      above = s;
      break;
    }
  }

  const nearest: number[] = [];
  if (below > 0) nearest.push(below);
  if (above > 0) nearest.push(above);
  return nearest;
}

/**
 * Find the closest achievable positive question counts below and/or above `targetCount`
 * when atomic `[[CTX]]` units cannot sum to `targetCount` exactly (REQ-18).
 */
export function findNearestAchievableCounts<T extends DrawCandidateQuestion>(
  units: readonly DrawUnit<T>[],
  targetCount: number
): number[] {
  const totalAvailable = units.reduce((sum, u) => sum + u.size, 0);
  if (totalAvailable === 0 || units.length === 0) return [];

  const maxUnitSize = units.reduce((max, u) => Math.max(max, u.size), 0);
  const safeTarget = Math.max(0, Math.floor(targetCount));
  const maxCheck = Math.min(totalAvailable, safeTarget + maxUnitSize);

  const reachable = new Uint8Array(maxCheck + 1);
  reachable[0] = 1;
  let currentMax = 0;

  for (const unit of units) {
    const sz = unit.size;
    if (sz <= 0 || sz > maxCheck) continue;
    const upper = Math.min(currentMax, maxCheck - sz);
    for (let s = upper; s >= 0; s--) {
      if (reachable[s] === 1) {
        reachable[s + sz] = 1;
      }
    }
    currentMax = Math.min(maxCheck, currentMax + sz);
  }

  if (safeTarget <= maxCheck && reachable[safeTarget] === 1 && safeTarget > 0) {
    return [safeTarget];
  }

  return extractNearestFromReachable(reachable, safeTarget, maxCheck);
}

/**
 * Randomly draw an exact `targetCount` of non-duplicate questions while keeping
 * every `[[CTX]]` Draw Unit atomic using Fisher-Yates + 1D subset-sum DP (AD-3).
 */
export function drawExactAtomicUnits<T extends DrawCandidateQuestion>(
  units: readonly DrawUnit<T>[],
  targetCount: number,
  rng: () => number = Math.random
): DrawExactResult<T> {
  const totalAvailable = units.reduce((sum, u) => sum + u.size, 0);

  if (!Number.isInteger(targetCount) || targetCount < 0) {
    return {
      ok: false,
      code: "INVALID_TARGET",
      requested: targetCount,
      available: totalAvailable,
    };
  }

  if (targetCount === 0) {
    return {
      ok: true,
      units: [],
      questions: [],
      available: totalAvailable,
    };
  }

  if (targetCount > totalAvailable) {
    return {
      ok: false,
      code: "EXCEEDS_AVAILABLE",
      requested: targetCount,
      available: totalAvailable,
    };
  }

  const shuffled = shuffleArray(units, rng);
  const maxUnitSize = shuffled.reduce((max, u) => Math.max(max, u.size), 0);
  const maxCheck = Math.min(totalAvailable, targetCount + maxUnitSize);

  const reachable = new Uint8Array(maxCheck + 1);
  const parentUnitIdx = new Int32Array(maxCheck + 1);
  const prevSum = new Int32Array(maxCheck + 1);
  parentUnitIdx.fill(-1);
  prevSum.fill(-1);
  reachable[0] = 1;

  let currentMax = 0;
  for (let i = 0; i < shuffled.length; i++) {
    const sz = shuffled[i].size;
    if (sz <= 0 || sz > maxCheck) continue;
    const upper = Math.min(currentMax, maxCheck - sz);
    for (let s = upper; s >= 0; s--) {
      if (reachable[s] === 1 && reachable[s + sz] === 0) {
        reachable[s + sz] = 1;
        parentUnitIdx[s + sz] = i;
        prevSum[s + sz] = s;
      }
    }
    currentMax = Math.min(maxCheck, currentMax + sz);
  }

  if (reachable[targetCount] !== 1) {
    return {
      ok: false,
      code: "UNSOLVABLE_CONTEXT_COMBINATION",
      requested: targetCount,
      available: totalAvailable,
      nearest_achievable: extractNearestFromReachable(reachable, targetCount, maxCheck),
    };
  }

  const chosenUnits: DrawUnit<T>[] = [];
  let cur = targetCount;
  while (cur > 0) {
    const uIdx = parentUnitIdx[cur];
    if (uIdx < 0) break;
    chosenUnits.push(shuffled[uIdx]);
    cur = prevSum[cur];
  }

  const randomizedChosen = shuffleArray(chosenUnits, rng);
  const flatQuestions: T[] = [];
  for (const unit of randomizedChosen) {
    for (const q of unit.questions) {
      flatQuestions.push(q);
    }
  }

  return {
    ok: true,
    units: randomizedChosen,
    questions: flatQuestions,
    available: totalAvailable,
  };
}

/**
 * Swap a standalone question or an entire `[[CTX]]` group (`targetSize`) with an unused
 * replacement from `units` excluding every unit touching `excludedIds` (REQ-20, REQ-21, INV-3, INV-5).
 * Prefers a single unused unit of exact `targetSize`; if `targetSize > 1` and none exists,
 * falls back to subset-sum DP across unused units.
 */
export function swapAtomicUnit<T extends DrawCandidateQuestion>(
  units: readonly DrawUnit<T>[],
  excludedIds: Iterable<number>,
  targetSize: number,
  rng: () => number = Math.random
): SwapAtomicResult<T> {
  if (!Number.isInteger(targetSize) || targetSize <= 0) {
    return { ok: false, swapped: false, code: "POOL_EXHAUSTED" };
  }

  const excludeSet = new Set<number>(excludedIds);
  const unusedUnits = units.filter((u) =>
    u.questions.every((q) => !excludeSet.has(q.id))
  );

  if (unusedUnits.length === 0) {
    return { ok: false, swapped: false, code: "POOL_EXHAUSTED" };
  }

  const exactCandidates = unusedUnits.filter((u) => u.size === targetSize);
  if (exactCandidates.length > 0) {
    const picked = exactCandidates[safeRandomIndex(exactCandidates.length, rng)];
    return {
      ok: true,
      swapped: true,
      units: [picked],
      questions: [...picked.questions],
    };
  }

  if (targetSize > 1) {
    const fallback = drawExactAtomicUnits(unusedUnits, targetSize, rng);
    if (fallback.ok) {
      return {
        ok: true,
        swapped: true,
        units: fallback.units,
        questions: fallback.questions,
      };
    }
  }

  return { ok: false, swapped: false, code: "POOL_EXHAUSTED" };
}
