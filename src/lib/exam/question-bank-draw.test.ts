import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDrawUnits,
  drawExactAtomicUnits,
  findNearestAchievableCounts,
  swapAtomicUnit,
  type DrawCandidateQuestion,
  // @ts-expect-error Node --experimental-strip-types requires explicit .ts extension
} from "./question-bank-draw.ts";
// @ts-expect-error Node --experimental-strip-types requires explicit .ts extension
import { namespaceQuestionAssets } from "./question-bank-assets.ts";

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeQuestion(
  id: number,
  folderId = 1,
  contextGroupKey = "",
  contextOrder = 0
): DrawCandidateQuestion {
  return {
    id,
    folder_id: folderId,
    part: "I",
    context_group_key: contextGroupKey,
    context_order: contextOrder,
  };
}

test("REQ-17 / INV-3 / INV-5: exact random draw keeps [[CTX]] groups atomic and non-duplicate", () => {
  const pool: DrawCandidateQuestion[] = [
    // 4 standalone
    makeQuestion(1, 1),
    makeQuestion(2, 1),
    makeQuestion(3, 1),
    makeQuestion(4, 1),
    // 2-question CTX group (intentionally unsorted input order)
    makeQuestion(11, 1, "ctx_a", 1),
    makeQuestion(10, 1, "ctx_a", 0),
    // 3-question CTX group (intentionally unsorted input order)
    makeQuestion(22, 2, "ctx_b", 2),
    makeQuestion(20, 2, "ctx_b", 0),
    makeQuestion(21, 2, "ctx_b", 1),
  ];

  const units = buildDrawUnits(pool);
  assert.equal(units.length, 6);

  for (let seed = 1; seed <= 10; seed++) {
    const result = drawExactAtomicUnits(units, 6, createSeededRng(seed));
    assert.equal(result.ok, true);
    if (!result.ok) continue;

    assert.equal(result.questions.length, 6);

    // Zero duplicate question IDs (INV-3)
    const ids = result.questions.map((q) => q.id);
    assert.equal(new Set(ids).size, 6);

    // Every [[CTX]] group present must be completely intact & in context_order (INV-5)
    const hasCtxA = ids.some((id) => id === 10 || id === 11);
    if (hasCtxA) {
      const idx10 = ids.indexOf(10);
      const idx11 = ids.indexOf(11);
      assert.notEqual(idx10, -1);
      assert.equal(idx11, idx10 + 1);
    }

    const hasCtxB = ids.some((id) => id === 20 || id === 21 || id === 22);
    if (hasCtxB) {
      const idx20 = ids.indexOf(20);
      const idx21 = ids.indexOf(21);
      const idx22 = ids.indexOf(22);
      assert.notEqual(idx20, -1);
      assert.equal(idx21, idx20 + 1);
      assert.equal(idx22, idx20 + 2);
    }
  }
});

test("REQ-16: returns EXCEEDS_AVAILABLE when requested exceeds pool size", () => {
  const pool: DrawCandidateQuestion[] = Array.from({ length: 48 }, (_, i) =>
    makeQuestion(i + 1, 1)
  );
  const units = buildDrawUnits(pool);

  const result = drawExactAtomicUnits(units, 50, createSeededRng(42));
  assert.deepEqual(result, {
    ok: false,
    code: "EXCEEDS_AVAILABLE",
    requested: 50,
    available: 48,
  });
});

test("REQ-18 / INV-5: unsolvable [[CTX]] sum never splits groups and returns nearest_achievable", () => {
  const pool: DrawCandidateQuestion[] = [
    makeQuestion(1, 1, "ctx_1", 0),
    makeQuestion(2, 1, "ctx_1", 1),
    makeQuestion(3, 1, "ctx_2", 0),
    makeQuestion(4, 1, "ctx_2", 1),
  ];
  const units = buildDrawUnits(pool);

  const res1 = drawExactAtomicUnits(units, 1, createSeededRng(7));
  assert.deepEqual(res1, {
    ok: false,
    code: "UNSOLVABLE_CONTEXT_COMBINATION",
    requested: 1,
    available: 4,
    nearest_achievable: [2],
  });

  const res3 = drawExactAtomicUnits(units, 3, createSeededRng(7));
  assert.deepEqual(res3, {
    ok: false,
    code: "UNSOLVABLE_CONTEXT_COMBINATION",
    requested: 3,
    available: 4,
    nearest_achievable: [2, 4],
  });

  assert.deepEqual(findNearestAchievableCounts(units, 1), [2]);
  assert.deepEqual(findNearestAchievableCounts(units, 3), [2, 4]);
});

test("REQ-20 / INV-3 / INV-5: atomic swap prefers exact-size unused [[CTX]] group", () => {
  const pool: DrawCandidateQuestion[] = [
    makeQuestion(10, 1, "ctx_1", 0),
    makeQuestion(11, 1, "ctx_1", 1),
    makeQuestion(20, 1, "ctx_2", 0),
    makeQuestion(21, 1, "ctx_2", 1),
    makeQuestion(30, 1),
    makeQuestion(31, 1),
  ];
  const units = buildDrawUnits(pool);

  const swapped = swapAtomicUnit(units, [10, 11], 2, createSeededRng(5));
  assert.equal(swapped.ok, true);
  if (!swapped.ok) return;

  assert.equal(swapped.swapped, true);
  assert.deepEqual(
    swapped.questions.map((q) => q.id),
    [20, 21]
  );
});

test("REQ-20: atomic swap falls back to same-sum unused units when no exact-size group exists", () => {
  const pool: DrawCandidateQuestion[] = [
    makeQuestion(10, 1, "ctx_1", 0),
    makeQuestion(11, 1, "ctx_1", 1),
    makeQuestion(30, 1),
    makeQuestion(31, 1),
    makeQuestion(32, 1),
  ];
  const units = buildDrawUnits(pool);

  const swapped = swapAtomicUnit(units, [10, 11, 32], 2, createSeededRng(9));
  assert.equal(swapped.ok, true);
  if (!swapped.ok) return;

  assert.equal(swapped.questions.length, 2);
  const ids = swapped.questions.map((q) => q.id).sort((a, b) => a - b);
  assert.deepEqual(ids, [30, 31]);
});

test("REQ-21: swap returns POOL_EXHAUSTED when no unused replacement fits", () => {
  const pool: DrawCandidateQuestion[] = [
    makeQuestion(10, 1, "ctx_1", 0),
    makeQuestion(11, 1, "ctx_1", 1),
    makeQuestion(30, 1),
  ];
  const units = buildDrawUnits(pool);

  const exhaustedGroup = swapAtomicUnit(units, [10, 11], 2, createSeededRng(3));
  assert.deepEqual(exhaustedGroup, {
    ok: false,
    swapped: false,
    code: "POOL_EXHAUSTED",
  });

  const exhaustedSingle = swapAtomicUnit(units, [10, 11, 30], 1, createSeededRng(3));
  assert.deepEqual(exhaustedSingle, {
    ok: false,
    swapped: false,
    code: "POOL_EXHAUSTED",
  });
});

test("buildDrawUnits isolates identical context_group_key across different folders and deduplicates IDs", () => {
  const pool: DrawCandidateQuestion[] = [
    makeQuestion(1, 1, "ctx_shared", 0),
    makeQuestion(2, 1, "ctx_shared", 1),
    makeQuestion(2, 1, "ctx_shared", 1), // duplicate ID ignored
    makeQuestion(3, 2, "ctx_shared", 0),
    makeQuestion(4, 2, "ctx_shared", 1),
  ];

  const units = buildDrawUnits(pool);
  assert.equal(units.length, 2);
  assert.deepEqual(
    units.map((u) => u.questions.map((q) => q.id)),
    [
      [1, 2],
      [3, 4],
    ]
  );
});

test("REQ-22 / INV-2 / AD-1: multi-folder colliding img_1 keys namespace cleanly without collision", () => {
  const qA = {
    content: "Hình A: [img:$img_1$] và công thức [!m:$math_1$]",
    option_a: "A",
    option_b: "B",
    option_c: "C",
    option_d: "D",
    correct_option: "A",
    explanation: "Xem lại [img:$img_1$]",
  };
  const assetsA = {
    img_1: { dataUrl: "data:image/png;base64,FOLDER1_IMAGE" },
    math_1: { dataUrl: "data:image/svg+xml;base64,MATH_A" },
    unused_key: { dataUrl: "data:image/png;base64,SHOULD_NOT_COPY" },
  };

  const qB = {
    content: "Hình B: [img:$img_1$]",
    option_a: "[img:$img_1$]",
    option_b: "B",
    option_c: "C",
    option_d: "D",
    correct_option: "B",
    explanation: "",
  };
  const assetsB = {
    img_1: { dataUrl: "data:image/png;base64,FOLDER2_IMAGE" },
  };

  const nsA = namespaceQuestionAssets(qA, assetsA, "qb_101_");
  const nsB = namespaceQuestionAssets(qB, assetsB, "qb_202_");

  const mergedExamAssets = {
    ...nsA.assets,
    ...nsB.assets,
  };

  assert.deepEqual(Object.keys(mergedExamAssets).sort(), [
    "qb_101_img_1",
    "qb_101_math_1",
    "qb_202_img_1",
  ]);
  assert.equal(
    mergedExamAssets["qb_101_img_1"].dataUrl,
    "data:image/png;base64,FOLDER1_IMAGE"
  );
  assert.equal(
    mergedExamAssets["qb_202_img_1"].dataUrl,
    "data:image/png;base64,FOLDER2_IMAGE"
  );
  assert.equal(
    nsA.question.content,
    "Hình A: [img:$qb_101_img_1$] và công thức [!m:$qb_101_math_1$]"
  );
  assert.equal(nsA.question.explanation, "Xem lại [img:$qb_101_img_1$]");
  assert.equal(nsB.question.content, "Hình B: [img:$qb_202_img_1$]");
  assert.equal(nsB.question.option_a, "[img:$qb_202_img_1$]");
});

test("INV-5 / REQ-22: [[CTX]] sibling questions share qb_ctx_<minId>_ prefix so passage stays identical and collision-free", () => {
  const sharedPassage = "[[CTX]]Đọc đồ thị sau: [img:$img_1$][[/CTX]]";
  const ctxQ1 = {
    content: `${sharedPassage}\nCâu hỏi 1 trong đoạn văn`,
    option_a: "A1",
    option_b: "B1",
    option_c: "C1",
    option_d: "D1",
    correct_option: "A",
    explanation: "",
  };
  const ctxQ2 = {
    content: `${sharedPassage}\nCâu hỏi 2 trong đoạn văn`,
    option_a: "A2",
    option_b: "B2",
    option_c: "C2",
    option_d: "D2",
    correct_option: "B",
    explanation: "",
  };
  const ctxAssets = {
    img_1: { dataUrl: "data:image/png;base64,CTX_GRAPH_FOLDER1" },
  };

  const otherFolderQ = {
    content: "Câu độc lập thư mục 2: [img:$img_1$]",
    option_a: "A",
    option_b: "B",
    option_c: "C",
    option_d: "D",
    correct_option: "C",
    explanation: "",
  };
  const otherFolderAssets = {
    img_1: { dataUrl: "data:image/png;base64,STANDALONE_FOLDER2" },
  };

  // Both siblings in the same (folder_id, context_group_key) share `qb_ctx_<minId>_`
  const sharedPrefix = "qb_ctx_50_";
  const nsCtx1 = namespaceQuestionAssets(ctxQ1, ctxAssets, sharedPrefix);
  const nsCtx2 = namespaceQuestionAssets(ctxQ2, ctxAssets, sharedPrefix);
  const nsOther = namespaceQuestionAssets(otherFolderQ, otherFolderAssets, "qb_99_");

  const extractCtx = (text: string) => {
    const match = text.match(/\[\[CTX\]\]([\s\S]*?)\[\[\/CTX\]\]/);
    return match ? match[1] : "";
  };

  // Byte-for-byte identical [[CTX]] passage across siblings
  assert.equal(extractCtx(nsCtx1.question.content), extractCtx(nsCtx2.question.content));
  assert.equal(
    extractCtx(nsCtx1.question.content),
    "Đọc đồ thị sau: [img:$qb_ctx_50_img_1$]"
  );

  // Collision-free merge with another folder's img_1
  const merged = {
    ...nsCtx1.assets,
    ...nsCtx2.assets,
    ...nsOther.assets,
  };
  assert.deepEqual(Object.keys(merged).sort(), ["qb_99_img_1", "qb_ctx_50_img_1"]);
  assert.equal(merged["qb_ctx_50_img_1"].dataUrl, "data:image/png;base64,CTX_GRAPH_FOLDER1");
  assert.equal(merged["qb_99_img_1"].dataUrl, "data:image/png;base64,STANDALONE_FOLDER2");
});
