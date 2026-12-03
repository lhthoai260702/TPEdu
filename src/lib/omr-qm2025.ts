import * as XLSX from "xlsx";

// ============================================================================
// Exact QM 2025 - A4 bubble geometry (normalized to the 4 outer corner squares)
// Extracted directly from public/templates/QM_2025_A4_Ky-kiem-tra.pdf vectors.
// Anchor frame: TL=(0,0), TR=(1,0), BL=(0,1), BR=(1,1), H/W = 1.41024
// ============================================================================

export const QM_WARP_W = 1000;
export const QM_WARP_H = 1410;
export const QM_WARP_PAD = 45;
export const QM_CANVAS_W = QM_WARP_W + QM_WARP_PAD * 2; // 1090
export const QM_CANVAS_H = QM_WARP_H + QM_WARP_PAD * 2; // 1500

export const SBD_U = [0.75584, 0.7759, 0.79574, 0.8158, 0.83563, 0.85569] as const;
export const MD_U = [0.92363, 0.94369, 0.96352] as const;
export const SBD_MD_V = [
  0.08907, 0.10912, 0.12916, 0.14921, 0.16925, 0.1893, 0.20934, 0.22939, 0.24943, 0.26948,
] as const;
export const SBD_MD_R_U = 0.00718;

export const P1_BLOCKS_U = [
  [0.0587, 0.11091, 0.16311, 0.21532], // Q1-10
  [0.30879, 0.36099, 0.4132, 0.46518], // Q11-20
  [0.55887, 0.61085, 0.66306, 0.71526], // Q21-30
  [0.80873, 0.86094, 0.91314, 0.96535], // Q31-40
] as const;

export const P1_V = [
  0.36114, 0.37844, 0.39573, 0.41303, 0.43016, 0.44746, 0.46476, 0.48206, 0.49935, 0.51665,
] as const;

export const P2_QUESTIONS_U = [
  [0.0587, 0.11091], // Q1 (Đúng, Sai)
  [0.16311, 0.21532], // Q2
  [0.30879, 0.36099], // Q3
  [0.4132, 0.46518], // Q4
  [0.55887, 0.61085], // Q5
  [0.66306, 0.71526], // Q6
  [0.80873, 0.86094], // Q7
  [0.91314, 0.96535], // Q8
] as const;

export const P2_V = [0.6193, 0.6366, 0.6539, 0.67119] as const; // a, b, c, d

export const P3_QUESTIONS_U = [
  [0.0587, 0.0831, 0.10749, 0.13188], // Q1
  [0.22558, 0.24974, 0.27414, 0.29853], // Q2
  [0.39223, 0.41662, 0.44078, 0.46518], // Q3
  [0.55887, 0.58327, 0.60743, 0.63182], // Q4
  [0.72552, 0.74991, 0.77431, 0.79847], // Q5
  [0.89217, 0.91656, 0.94096, 0.96535], // Q6
] as const;

export const P3_V = [
  0.77595, // '-' (only col 0)
  0.79324, // ',' (only col 1, 2)
  0.81038, // '0'
  0.82768, // '1'
  0.84497, // '2'
  0.86227, // '3'
  0.87957, // '4'
  0.89686, // '5'
  0.91416, // '6'
  0.9313, // '7'
  0.94859, // '8'
  0.96589, // '9'
] as const;

export const P3_ROW_SYMBOLS = ["-", ",", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
export const MAIN_R_U = 0.00878;

export interface Point2D {
  x: number;
  y: number;
}

export interface AnswerKeyEntry {
  examCode: string;
  part1: string[]; // length up to 40, "" if unused
  part2: Array<Array<"D" | "S" | "">>; // length up to 8, each 4 items
  part3: string[]; // length up to 6..8, "" if unused
}

export interface ParsedAnswerKeyBook {
  entries: Record<string, AnswerKeyEntry>;
  examCodes: string[];
  part1Count: number;
  part2Count: number;
  part3Count: number;
}

export interface ScoringConfig {
  part1PointsPerQuestion: number; // default 0.25
  part2PointsTable: [number, number, number, number, number]; // [0, 0.1, 0.25, 0.5, 1.0]
  part3PointsPerQuestion: number; // default 0.25
  fillThreshold: number; // default 0.30 (0.15..0.60)
}

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  part1PointsPerQuestion: 0.25,
  part2PointsTable: [0, 0.1, 0.25, 0.5, 1.0],
  part3PointsPerQuestion: 0.25,
  fillThreshold: 0.3,
};

export interface OmrDetectedAnswers {
  sbd: string;
  examCode: string;
  part1: string[]; // 40 items: "A"|"B"|"C"|"D"|""|"?" (double)
  part2: Array<Array<"D" | "S" | "" | "?">>; // 8 x 4 items
  part3: string[]; // 6 items
  warnings: string[];
}

export interface OmrScoreBreakdown {
  matchedExamCode: string | null;
  part1Correct: number;
  part1Total: number;
  part1Score: number;
  part2CorrectSubItems: number;
  part2TotalQuestions: number;
  part2Score: number;
  part2QuestionScores: number[];
  part3Correct: number;
  part3Total: number;
  part3Score: number;
  totalScore: number;
  maxScore: number;
}

export interface GradedSheetResult {
  id: string;
  fileName: string;
  cornersFound: boolean;
  detected: OmrDetectedAnswers;
  score: OmrScoreBreakdown;
  warpedDataUrl: string; // clean warped sheet image
  overlayDataUrl: string; // warped sheet with green/red grading overlay
}

// ============================================================================
// 1. Parse QM 2025 Answer Key Excel (Dap_an_excel_app_QM_2025.xlsx)
// ============================================================================

export function parseQm2025AnswerKeyExcel(arrayBuffer: ArrayBuffer): ParsedAnswerKeyBook {
  const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error("Tệp Excel không có sheet nào.");
  }

  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
  if (rows.length < 2) {
    throw new Error("Tệp Excel đáp án không có dữ liệu mã đề.");
  }

  const header = rows[0].map((c) => String(c ?? "").trim().toLowerCase());
  // Locate column sections dynamically, falling back to QM 2025 standard indices (1..40, 41..72, 73..80)
  let p2Start = header.findIndex((h) => h === "1a");
  if (p2Start === -1) p2Start = 41;

  let p3Start = -1;
  for (let i = p2Start + 4; i < header.length; i++) {
    if (header[i] === "1") {
      p3Start = i;
      break;
    }
  }
  if (p3Start === -1) p3Start = 73;

  const p1Cols = Math.min(40, Math.max(0, p2Start - 1));
  const p2QuestionsMax = Math.min(8, Math.floor(Math.max(0, p3Start - p2Start) / 4));
  const p3Cols = Math.min(6, Math.max(0, header.length - p3Start));

  const entries: Record<string, AnswerKeyEntry> = {};
  const examCodes: string[] = [];

  let maxP1Used = 0;
  let maxP2Used = 0;
  let maxP3Used = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const rawCode = String(row[0] ?? "").trim();
    if (!rawCode) continue;

    const part1: string[] = [];
    for (let i = 0; i < 40; i++) {
      const val = i < p1Cols ? String(row[1 + i] ?? "").trim().toUpperCase() : "";
      const clean = ["A", "B", "C", "D"].includes(val) ? val : "";
      part1.push(clean);
      if (clean && i + 1 > maxP1Used) maxP1Used = i + 1;
    }

    const part2: Array<Array<"D" | "S" | "">> = [];
    for (let q = 0; q < 8; q++) {
      const tuple: Array<"D" | "S" | ""> = [];
      let anyInQ = false;
      for (let sub = 0; sub < 4; sub++) {
        const colIdx = p2Start + q * 4 + sub;
        const raw = q < p2QuestionsMax ? String(row[colIdx] ?? "").trim().toUpperCase() : "";
        const clean: "D" | "S" | "" =
          raw === "D" || raw === "Đ" || raw === "T"
            ? "D"
            : raw === "S" || raw === "F"
            ? "S"
            : "";
        if (clean) anyInQ = true;
        tuple.push(clean);
      }
      part2.push(tuple);
      if (anyInQ && q + 1 > maxP2Used) maxP2Used = q + 1;
    }

    const part3: string[] = [];
    for (let i = 0; i < 6; i++) {
      const raw = i < p3Cols ? String(row[p3Start + i] ?? "").trim() : "";
      part3.push(raw);
      if (raw && i + 1 > maxP3Used) maxP3Used = i + 1;
    }

    entries[rawCode] = {
      examCode: rawCode,
      part1,
      part2,
      part3,
    };
    examCodes.push(rawCode);
  }

  if (examCodes.length === 0) {
    throw new Error("Không tìm thấy mã đề nào trong file Excel đáp án.");
  }

  return {
    entries,
    examCodes,
    part1Count: maxP1Used,
    part2Count: maxP2Used,
    part3Count: maxP3Used,
  };
}

// ============================================================================
// 2. Corner Fiducial Detection & Projective Homography Warp (Pure TypeScript)
// ============================================================================

export function rgbaToGrayscale(data: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const a = data[p + 3];
    if (a === 255) {
      // Rec. 601 luminance
      gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    } else {
      // Composite transparent pixels over white paper
      const af = a / 255;
      const r = data[p] * af + 255 * (1 - af);
      const g = data[p + 1] * af + 255 * (1 - af);
      const b = data[p + 2] * af + 255 * (1 - af);
      gray[i] = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
    }
  }
  return gray;
}

function buildIntegralImage(gray: Uint8Array, w: number, h: number): Uint32Array {
  const integral = new Uint32Array((w + 1) * (h + 1));
  const stride = w + 1;
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const gOff = (y - 1) * w;
    const iOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += gray[gOff + x - 1];
      integral[iOff + x] = integral[prevOff + x] + rowSum;
    }
  }
  return integral;
}

function adaptiveBinarizeDark(gray: Uint8Array, w: number, h: number): Uint8Array {
  const integral = buildIntegralImage(gray, w, h);
  const stride = w + 1;
  const bin = new Uint8Array(w * h);
  const halfWin = Math.max(12, Math.round(Math.min(w, h) * 0.035));

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - halfWin);
    const y1 = Math.min(h - 1, y + halfWin);
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - halfWin);
      const x1 = Math.min(w - 1, x + halfWin);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const localMean = sum / area;
      // Pixel is dark if significantly darker than local background and not bright white
      const val = gray[rowOff + x];
      bin[rowOff + x] = val < localMean * 0.72 && val < 175 ? 1 : 0;
    }
  }
  return bin;
}

interface SquareBlob {
  cx: number;
  cy: number;
  w: number;
  h: number;
  area: number;
  fillRatio: number;
}

function findSquareBlobsInRegion(
  bin: Uint8Array,
  imgW: number,
  imgH: number,
  rx0: number,
  ry0: number,
  rx1: number,
  ry1: number
): SquareBlob[] {
  const visited = new Uint8Array(imgW * imgH);
  const blobs: SquareBlob[] = [];
  const minDim = Math.max(6, Math.round(imgW * 0.009));
  const maxDim = Math.round(imgW * 0.075);

  const queueX = new Int32Array(Math.max(1024, (rx1 - rx0) * (ry1 - ry0)));
  const queueY = new Int32Array(queueX.length);

  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const idx = y * imgW + x;
      if (bin[idx] !== 1 || visited[idx]) continue;

      // BFS
      let head = 0;
      let tail = 0;
      queueX[tail] = x;
      queueY[tail] = y;
      tail++;
      visited[idx] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let sumX = 0;
      let sumY = 0;
      let count = 0;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;

        count++;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < rx0 || nx >= rx1 || ny < ry0 || ny >= ry1) continue;
          const nIdx = ny * imgW + nx;
          if (bin[nIdx] === 1 && !visited[nIdx]) {
            visited[nIdx] = 1;
            if (tail < queueX.length) {
              queueX[tail] = nx;
              queueY[tail] = ny;
              tail++;
            }
          }
        }
      }

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      if (bw < minDim || bh < minDim || bw > maxDim || bh > maxDim) continue;

      const aspect = Math.min(bw, bh) / Math.max(bw, bh);
      if (aspect < 0.65) continue;

      const fillRatio = count / (bw * bh);
      if (fillRatio < 0.62) continue;

      blobs.push({
        cx: sumX / count,
        cy: sumY / count,
        w: bw,
        h: bh,
        area: count,
        fillRatio,
      });
    }
  }

  return blobs;
}

/**
 * Detect the 4 big outer corner black alignment squares [TL, TR, BL, BR].
 */
export function detectCornerMarkers(
  gray: Uint8Array,
  w: number,
  h: number
): [Point2D, Point2D, Point2D, Point2D] | null {
  const bin = adaptiveBinarizeDark(gray, w, h);

  const regions: Array<[number, number, number, number, Point2D]> = [
    [0, 0, Math.floor(w * 0.32), Math.floor(h * 0.28), { x: 0, y: 0 }], // TL
    [Math.floor(w * 0.68), 0, w, Math.floor(h * 0.28), { x: w, y: 0 }], // TR
    [0, Math.floor(h * 0.72), Math.floor(w * 0.32), h, { x: 0, y: h }], // BL
    [Math.floor(w * 0.68), Math.floor(h * 0.72), w, h, { x: w, y: h }], // BR
  ];

  const cornerCandidates = regions.map(([x0, y0, x1, y1, idealCorner]) => {
    const blobs = findSquareBlobsInRegion(bin, w, h, x0, y0, x1, y1);
    // Score each candidate: prefer solid large squares (the 4 outer markers are 1.8x wider than interior markers)
    // and closer to the outer page corner
    const diag = Math.hypot(w, h);
    return blobs
      .map((b) => {
        const distNorm = Math.hypot(b.cx - idealCorner.x, b.cy - idealCorner.y) / diag;
        const sizeNorm = Math.sqrt(b.area) / w;
        // Ideal outer square width is ~0.023 of sheet width
        const sizeScore = Math.max(0, 1 - Math.abs(sizeNorm - 0.023) / 0.03);
        const score = b.fillRatio * 2.0 + sizeScore * 2.5 - distNorm * 1.8;
        return { blob: b, score };
      })
      .sort((a, b) => b.score - a.score);
  });

  if (cornerCandidates.some((c) => c.length === 0)) {
    return null;
  }

  return [
    { x: cornerCandidates[0][0].blob.cx, y: cornerCandidates[0][0].blob.cy },
    { x: cornerCandidates[1][0].blob.cx, y: cornerCandidates[1][0].blob.cy },
    { x: cornerCandidates[2][0].blob.cx, y: cornerCandidates[2][0].blob.cy },
    { x: cornerCandidates[3][0].blob.cx, y: cornerCandidates[3][0].blob.cy },
  ];
}

/**
 * Solve 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 * Maps destination (dx, dy) -> source (sx, sy).
 */
export function computeHomography(
  dstPts: [Point2D, Point2D, Point2D, Point2D],
  srcPts: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const x = dstPts[i].x;
    const y = dstPts[i].y;
    const u = srcPts[i].x;
    const v = srcPts[i].y;

    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[pivot][col])) {
        pivot = row;
      }
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    const div = A[col][col] || 1e-12;
    for (let j = col; j < n; j++) A[col][j] /= div;
    b[col] /= div;

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }

  return [...b, 1];
}

export function warpRgbaImage(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  corners: [Point2D, Point2D, Point2D, Point2D]
): Uint8ClampedArray {
  const dstCorners: [Point2D, Point2D, Point2D, Point2D] = [
    { x: QM_WARP_PAD, y: QM_WARP_PAD },
    { x: QM_WARP_PAD + QM_WARP_W, y: QM_WARP_PAD },
    { x: QM_WARP_PAD, y: QM_WARP_PAD + QM_WARP_H },
    { x: QM_WARP_PAD + QM_WARP_W, y: QM_WARP_PAD + QM_WARP_H },
  ];

  const H = computeHomography(dstCorners, corners);
  const out = new Uint8ClampedArray(QM_CANVAS_W * QM_CANVAS_H * 4);

  for (let y = 0; y < QM_CANVAS_H; y++) {
    const rowBase = y * QM_CANVAS_W;
    for (let x = 0; x < QM_CANVAS_W; x++) {
      const denom = H[6] * x + H[7] * y + H[8];
      const sx = (H[0] * x + H[1] * y + H[2]) / denom;
      const sy = (H[3] * x + H[4] * y + H[5]) / denom;

      const outIdx = (rowBase + x) * 4;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);

      if (x0 < 0 || y0 < 0 || x0 + 1 >= srcW || y0 + 1 >= srcH) {
        out[outIdx] = 255;
        out[outIdx + 1] = 255;
        out[outIdx + 2] = 255;
        out[outIdx + 3] = 255;
        continue;
      }

      const fx = sx - x0;
      const fy = sy - y0;
      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + srcW * 4;
      const i11 = i01 + 4;

      out[outIdx] =
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
      out[outIdx + 1] =
        srcData[i00 + 1] * w00 +
        srcData[i10 + 1] * w10 +
        srcData[i01 + 1] * w01 +
        srcData[i11 + 1] * w11;
      out[outIdx + 2] =
        srcData[i00 + 2] * w00 +
        srcData[i10 + 2] * w10 +
        srcData[i01 + 2] * w01 +
        srcData[i11 + 2] * w11;
      out[outIdx + 3] = 255;
    }
  }

  return out;
}

// ============================================================================
// 3. Bubble Fill Measurement & Classification on Warped Sheet
// ============================================================================

export function uvToCanvas(u: number, v: number): Point2D {
  return {
    x: QM_WARP_PAD + u * QM_WARP_W,
    y: QM_WARP_PAD + v * QM_WARP_H,
  };
}

/**
 * Measures how darkly filled a circular bubble is (0.0 = blank paper, 1.0 = solid dark ink).
 * Samples inside 0.72*R (avoiding the printed circle ring at 1.0*R) and compares against
 * the 75th-percentile local paper brightness outside the ring (1.25*R .. 1.65*R).
 */
export function measureBubbleFill(
  warpedGray: Uint8Array,
  u: number,
  v: number,
  radiusU: number
): number {
  const { x: cx, y: cy } = uvToCanvas(u, v);
  const rPx = radiusU * QM_WARP_W;
  const innerR = rPx * 0.72;
  const innerR2 = innerR * innerR;
  const bgMinR2 = (rPx * 1.25) ** 2;
  const bgMaxR2 = (rPx * 1.68) ** 2;

  const boxR = Math.ceil(rPx * 1.7);
  const xMin = Math.max(0, Math.floor(cx - boxR));
  const xMax = Math.min(QM_CANVAS_W - 1, Math.ceil(cx + boxR));
  const yMin = Math.max(0, Math.floor(cy - boxR));
  const yMax = Math.min(QM_CANVAS_H - 1, Math.ceil(cy + boxR));

  const bgSamples: number[] = [];
  const innerSamples: number[] = [];

  for (let y = yMin; y <= yMax; y++) {
    const dy = y - cy;
    const dy2 = dy * dy;
    const rowOff = y * QM_CANVAS_W;
    for (let x = xMin; x <= xMax; x++) {
      const dx = x - cx;
      const d2 = dx * dx + dy2;
      if (d2 <= innerR2) {
        innerSamples.push(warpedGray[rowOff + x]);
      } else if (d2 >= bgMinR2 && d2 <= bgMaxR2) {
        bgSamples.push(warpedGray[rowOff + x]);
      }
    }
  }

  if (innerSamples.length === 0) return 0;

  let localBg = 240;
  if (bgSamples.length > 0) {
    bgSamples.sort((a, b) => a - b);
    localBg = bgSamples[Math.floor(bgSamples.length * 0.78)];
  }
  const denom = Math.max(55, localBg * 0.52);

  let darknessSum = 0;
  for (let i = 0; i < innerSamples.length; i++) {
    const diff = localBg - innerSamples[i];
    if (diff > 18) {
      darknessSum += Math.min(1, diff / denom);
    }
  }

  return darknessSum / innerSamples.length;
}

interface PickResult {
  index: number; // -1 if blank, -2 if double-marked
  scores: number[];
}

function pickBubbleInGroup(scores: number[], threshold: number): PickResult {
  let bestIdx = -1;
  let bestScore = -1;
  let secondScore = -1;

  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (s > bestScore) {
      secondScore = bestScore;
      bestScore = s;
      bestIdx = i;
    } else if (s > secondScore) {
      secondScore = s;
    }
  }

  if (bestScore < threshold) {
    return { index: -1, scores };
  }

  // Double-marked check: second highest is also clearly filled and close to best
  if (secondScore >= threshold && secondScore >= bestScore * 0.72) {
    return { index: -2, scores };
  }

  return { index: bestIdx, scores };
}

export function readOmrBubblesFromWarpedGray(
  warpedGray: Uint8Array,
  threshold = DEFAULT_SCORING_CONFIG.fillThreshold,
  activeCounts?: { part1Count: number; part2Count: number; part3Count: number }
): OmrDetectedAnswers {
  const warnings: string[] = [];

  // 1. Số báo danh (6 digits)
  let sbd = "";
  let sbdMissing = false;
  for (let col = 0; col < SBD_U.length; col++) {
    const scores = SBD_MD_V.map((v) => measureBubbleFill(warpedGray, SBD_U[col], v, SBD_MD_R_U));
    const pick = pickBubbleInGroup(scores, threshold);
    if (pick.index >= 0) {
      sbd += String(pick.index);
    } else {
      sbd += "?";
      sbdMissing = true;
    }
  }
  if (sbdMissing) {
    warnings.push(`Số báo danh chưa rõ (${sbd}).`);
  }

  // 2. Mã đề (3 digits)
  let examCode = "";
  let mdMissing = false;
  for (let col = 0; col < MD_U.length; col++) {
    const scores = SBD_MD_V.map((v) => measureBubbleFill(warpedGray, MD_U[col], v, SBD_MD_R_U));
    const pick = pickBubbleInGroup(scores, threshold);
    if (pick.index >= 0) {
      examCode += String(pick.index);
    } else {
      examCode += "?";
      mdMissing = true;
    }
  }
  if (mdMissing) {
    warnings.push(`Mã đề chưa rõ (${examCode}).`);
  }

  // 3. Phần I (40 questions x A,B,C,D)
  const letters = ["A", "B", "C", "D"];
  const part1: string[] = [];
  const p1Limit = activeCounts?.part1Count ?? 40;
  for (let block = 0; block < 4; block++) {
    for (let row = 0; row < 10; row++) {
      const qNum = block * 10 + row + 1;
      const scores = P1_BLOCKS_U[block].map((u) =>
        measureBubbleFill(warpedGray, u, P1_V[row], MAIN_R_U)
      );
      const pick = pickBubbleInGroup(scores, threshold);
      if (pick.index >= 0) {
        part1.push(letters[pick.index]);
      } else if (pick.index === -2) {
        part1.push("?");
        if (qNum <= p1Limit) warnings.push(`Phần I - Câu ${qNum}: tô nhiều hơn 1 phương án.`);
      } else {
        part1.push("");
      }
    }
  }

  // 4. Phần II (8 questions x 4 sub-items x Đúng/Sai)
  const part2: Array<Array<"D" | "S" | "" | "?">> = [];
  const p2Limit = activeCounts?.part2Count ?? 8;
  const subLabels = ["a", "b", "c", "d"];
  for (let q = 0; q < 8; q++) {
    const tuple: Array<"D" | "S" | "" | "?"> = [];
    for (let sub = 0; sub < 4; sub++) {
      const dScore = measureBubbleFill(warpedGray, P2_QUESTIONS_U[q][0], P2_V[sub], MAIN_R_U);
      const sScore = measureBubbleFill(warpedGray, P2_QUESTIONS_U[q][1], P2_V[sub], MAIN_R_U);
      const pick = pickBubbleInGroup([dScore, sScore], threshold);
      if (pick.index === 0) tuple.push("D");
      else if (pick.index === 1) tuple.push("S");
      else if (pick.index === -2) {
        tuple.push("?");
        if (q + 1 <= p2Limit) {
          warnings.push(`Phần II - Câu ${q + 1}${subLabels[sub]}: tô cả Đúng và Sai.`);
        }
      } else {
        tuple.push("");
      }
    }
    part2.push(tuple);
  }

  // 5. Phần III (6 questions x 4 columns)
  const part3: string[] = [];
  const p3Limit = activeCounts?.part3Count ?? 6;
  for (let q = 0; q < 6; q++) {
    let ans = "";
    let hasDouble = false;
    for (let col = 0; col < 4; col++) {
      // Which rows actually have bubbles in this column?
      // Row 0 ('-'): only col 0
      // Row 1 (','): only col 1, 2
      // Rows 2..11 ('0'..'9'): all 4 cols
      const validRowIndices: number[] = [];
      if (col === 0) validRowIndices.push(0);
      if (col === 1 || col === 2) validRowIndices.push(1);
      for (let r = 2; r < 12; r++) validRowIndices.push(r);

      const scores = validRowIndices.map((rIdx) =>
        measureBubbleFill(warpedGray, P3_QUESTIONS_U[q][col], P3_V[rIdx], MAIN_R_U)
      );
      const pick = pickBubbleInGroup(scores, threshold);
      if (pick.index >= 0) {
        ans += P3_ROW_SYMBOLS[validRowIndices[pick.index]];
      } else if (pick.index === -2) {
        hasDouble = true;
      }
    }
    if (hasDouble && q + 1 <= p3Limit) {
      warnings.push(`Phần III - Câu ${q + 1}: có cột tô nhiều hơn 1 ký tự.`);
    }
    part3.push(ans);
  }

  return {
    sbd,
    examCode,
    part1,
    part2,
    part3,
    warnings,
  };
}

// ============================================================================
// 4. Scoring Engine (QM 2025 Standard)
// ============================================================================

export function normalizeShortAnswerValue(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(/\./g, ",");
  if (!cleaned) return "";
  // Normalize numeric representation so "3,10" matches "3,1" and "-0" matches "0"
  const asNum = Number(cleaned.replace(",", "."));
  if (!Number.isNaN(asNum) && /^-?\d+(,\d+)?$/.test(cleaned)) {
    return String(asNum).replace(".", ",");
  }
  return cleaned.toUpperCase();
}

export function scoreOmrAnswers(
  detected: OmrDetectedAnswers,
  keyBook: ParsedAnswerKeyBook,
  config: ScoringConfig
): OmrScoreBreakdown {
  const key = keyBook.entries[detected.examCode] || null;

  const p1Max = keyBook.part1Count * config.part1PointsPerQuestion;
  const p2Max = keyBook.part2Count * config.part2PointsTable[4];
  const p3Max = keyBook.part3Count * config.part3PointsPerQuestion;
  const maxScore = roundScore(p1Max + p2Max + p3Max);

  if (!key) {
    return {
      matchedExamCode: null,
      part1Correct: 0,
      part1Total: keyBook.part1Count,
      part1Score: 0,
      part2CorrectSubItems: 0,
      part2TotalQuestions: keyBook.part2Count,
      part2Score: 0,
      part2QuestionScores: new Array(keyBook.part2Count).fill(0),
      part3Correct: 0,
      part3Total: keyBook.part3Count,
      part3Score: 0,
      totalScore: 0,
      maxScore,
    };
  }

  let part1Correct = 0;
  let part1Total = 0;
  for (let i = 0; i < 40; i++) {
    const expected = key.part1[i];
    if (!expected) continue;
    part1Total++;
    if (detected.part1[i] === expected) {
      part1Correct++;
    }
  }
  const part1Score = roundScore(part1Correct * config.part1PointsPerQuestion);

  let part2CorrectSubItems = 0;
  let part2TotalQuestions = 0;
  let part2Score = 0;
  const part2QuestionScores: number[] = [];

  for (let q = 0; q < 8; q++) {
    const expectedTuple = key.part2[q];
    if (!expectedTuple || expectedTuple.every((v) => !v)) continue;
    part2TotalQuestions++;
    let subRight = 0;
    for (let s = 0; s < 4; s++) {
      if (expectedTuple[s] && detected.part2[q]?.[s] === expectedTuple[s]) {
        subRight++;
      }
    }
    part2CorrectSubItems += subRight;
    const qScore = config.part2PointsTable[Math.min(4, subRight)] ?? 0;
    part2QuestionScores.push(qScore);
    part2Score += qScore;
  }
  part2Score = roundScore(part2Score);

  let part3Correct = 0;
  let part3Total = 0;
  for (let q = 0; q < 6; q++) {
    const expected = key.part3[q];
    if (!expected) continue;
    part3Total++;
    const normExp = normalizeShortAnswerValue(expected);
    const normGot = normalizeShortAnswerValue(detected.part3[q] || "");
    if (normExp && normGot === normExp) {
      part3Correct++;
    }
  }
  const part3Score = roundScore(part3Correct * config.part3PointsPerQuestion);

  return {
    matchedExamCode: key.examCode,
    part1Correct,
    part1Total,
    part1Score,
    part2CorrectSubItems,
    part2TotalQuestions,
    part2Score,
    part2QuestionScores,
    part3Correct,
    part3Total,
    part3Score,
    totalScore: roundScore(part1Score + part2Score + part3Score),
    maxScore,
  };
}

function roundScore(n: number): number {
  return Math.round(n * 100) / 100;
}

// ============================================================================
// 5. Browser Canvas Helpers: Full Grading Pipeline + Visual Overlay + Demo Sheet
// ============================================================================

export function drawOverlayOnCanvas(
  ctx: CanvasRenderingContext2D,
  detected: OmrDetectedAnswers,
  keyBook: ParsedAnswerKeyBook
): void {
  const key = keyBook.entries[detected.examCode] || null;
  const letters = ["A", "B", "C", "D"];

  const drawCircle = (
    u: number,
    v: number,
    rU: number,
    strokeStyle: string,
    fillStyle?: string,
    dashed = false
  ) => {
    const { x, y } = uvToCanvas(u, v);
    const r = rU * QM_WARP_W * 1.15;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fillStyle) {
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = strokeStyle;
    if (dashed) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  };

  // SBD (blue)
  for (let col = 0; col < SBD_U.length; col++) {
    const d = Number(detected.sbd[col]);
    if (!Number.isNaN(d) && d >= 0 && d <= 9) {
      drawCircle(SBD_U[col], SBD_MD_V[d], SBD_MD_R_U, "#2563eb", "rgba(37, 99, 235, 0.22)");
    }
  }

  // Mã đề (indigo)
  for (let col = 0; col < MD_U.length; col++) {
    const d = Number(detected.examCode[col]);
    if (!Number.isNaN(d) && d >= 0 && d <= 9) {
      drawCircle(
        MD_U[col],
        SBD_MD_V[d],
        SBD_MD_R_U,
        key ? "#4f46e5" : "#d97706",
        key ? "rgba(79, 70, 229, 0.22)" : "rgba(217, 119, 6, 0.25)"
      );
    }
  }

  // Part I
  for (let block = 0; block < 4; block++) {
    for (let row = 0; row < 10; row++) {
      const idx = block * 10 + row;
      const expected = key?.part1[idx] || "";
      const got = detected.part1[idx] || "";
      if (!expected && !got) continue;

      const gotIdx = letters.indexOf(got);
      const expIdx = letters.indexOf(expected);

      if (expected && got === expected && gotIdx >= 0) {
        drawCircle(P1_BLOCKS_U[block][gotIdx], P1_V[row], MAIN_R_U, "#16a34a", "rgba(22, 163, 74, 0.28)");
      } else {
        if (gotIdx >= 0) {
          drawCircle(
            P1_BLOCKS_U[block][gotIdx],
            P1_V[row],
            MAIN_R_U,
            expected ? "#dc2626" : "#d97706",
            expected ? "rgba(220, 38, 38, 0.28)" : "rgba(217, 119, 6, 0.25)"
          );
        }
        if (expIdx >= 0) {
          drawCircle(P1_BLOCKS_U[block][expIdx], P1_V[row], MAIN_R_U, "#16a34a", undefined, true);
        }
      }
    }
  }

  // Part II
  for (let q = 0; q < 8; q++) {
    for (let sub = 0; sub < 4; sub++) {
      const expected = key?.part2[q]?.[sub] || "";
      const got = detected.part2[q]?.[sub] || "";
      if (!expected && !got) continue;

      const gotCol: 0 | 1 | null = got === "D" ? 0 : got === "S" ? 1 : null;
      const expCol: 0 | 1 | null = expected === "D" ? 0 : expected === "S" ? 1 : null;

      if (expected && got === expected && gotCol !== null) {
        drawCircle(P2_QUESTIONS_U[q][gotCol], P2_V[sub], MAIN_R_U, "#16a34a", "rgba(22, 163, 74, 0.28)");
      } else {
        if (gotCol !== null) {
          drawCircle(
            P2_QUESTIONS_U[q][gotCol],
            P2_V[sub],
            MAIN_R_U,
            expected ? "#dc2626" : "#d97706",
            expected ? "rgba(220, 38, 38, 0.28)" : "rgba(217, 119, 6, 0.25)"
          );
        }
        if (expCol !== null) {
          drawCircle(P2_QUESTIONS_U[q][expCol], P2_V[sub], MAIN_R_U, "#16a34a", undefined, true);
        }
      }
    }
  }

  // Part III (draw status badge above each active question box)
  for (let q = 0; q < 6; q++) {
    const expected = key?.part3[q] || "";
    const got = detected.part3[q] || "";
    if (!expected && !got) continue;

    const isRight =
      Boolean(expected) && normalizeShortAnswerValue(got) === normalizeShortAnswerValue(expected);
    const { x, y } = uvToCanvas(P3_QUESTIONS_U[q][1], P3_V[0] - 0.045);

    ctx.save();
    ctx.font = "bold 18px sans-serif";
    ctx.textAlign = "center";
    const label = expected ? (isRight ? `✓ ${got}` : `✗ ${got || "—"} (${expected})`) : got;
    const textW = ctx.measureText(label).width;
    ctx.fillStyle = isRight ? "rgba(22, 163, 74, 0.9)" : "rgba(220, 38, 38, 0.9)";
    ctx.fillRect(x - textW / 2 - 8, y - 16, textW + 16, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x, y + 2);
    ctx.restore();
  }
}

export async function gradeSheetImageFile(
  file: File,
  keyBook: ParsedAnswerKeyBook,
  config: ScoringConfig
): Promise<GradedSheetResult> {
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(imgUrl);

    // Resize very large phone photos to ~1500px max side for fast, accurate processing
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const sw = Math.round(img.naturalWidth * scale);
    const sh = Math.round(img.naturalHeight * scale);

    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = sw;
    srcCanvas.height = sh;
    const srcCtx = srcCanvas.getContext("2d", { willReadFrequently: true });
    if (!srcCtx) throw new Error("Trình duyệt không hỗ trợ Canvas 2D.");
    srcCtx.fillStyle = "#ffffff";
    srcCtx.fillRect(0, 0, sw, sh);
    srcCtx.drawImage(img, 0, 0, sw, sh);

    const srcImgData = srcCtx.getImageData(0, 0, sw, sh);
    const gray = rgbaToGrayscale(srcImgData.data, sw, sh);
    const corners = detectCornerMarkers(gray, sw, sh);

    let warpedRgba: Uint8ClampedArray;
    let cornersFound = true;
    const extraWarnings: string[] = [];

    if (corners) {
      warpedRgba = warpRgbaImage(srcImgData.data, sw, sh, corners);
    } else {
      cornersFound = false;
      extraWarnings.push(
        "Không tìm thấy đủ 4 ô vuông đen định vị ở 4 góc — kết quả có thể lệch. Hãy chụp rõ toàn bộ phiếu."
      );
      // Fallback: map full image bounds
      warpedRgba = warpRgbaImage(srcImgData.data, sw, sh, [
        { x: sw * 0.057, y: sh * 0.059 },
        { x: sw * 0.942, y: sh * 0.059 },
        { x: sw * 0.057, y: sh * 0.941 },
        { x: sw * 0.942, y: sh * 0.941 },
      ]);
    }

    const warpedGray = rgbaToGrayscale(warpedRgba, QM_CANVAS_W, QM_CANVAS_H);
    const detected = readOmrBubblesFromWarpedGray(warpedGray, config.fillThreshold, {
      part1Count: keyBook.part1Count,
      part2Count: keyBook.part2Count,
      part3Count: keyBook.part3Count,
    });

    if (!keyBook.entries[detected.examCode]) {
      extraWarnings.push(
        `Mã đề "${detected.examCode}" không có trong file đáp án Excel (${keyBook.examCodes.join(", ")}).`
      );
    }
    detected.warnings = [...extraWarnings, ...detected.warnings];

    const score = scoreOmrAnswers(detected, keyBook, config);

    // Render clean warped canvas + overlay canvas
    const outCanvas = document.createElement("canvas");
    outCanvas.width = QM_CANVAS_W;
    outCanvas.height = QM_CANVAS_H;
    const outCtx = outCanvas.getContext("2d");
    if (!outCtx) throw new Error("Không thể khởi tạo Canvas kết quả.");

    const warpedImageData = new ImageData(
      new Uint8ClampedArray(warpedRgba),
      QM_CANVAS_W,
      QM_CANVAS_H
    );
    outCtx.putImageData(warpedImageData, 0, 0);
    const warpedDataUrl = outCanvas.toDataURL("image/jpeg", 0.85);

    drawOverlayOnCanvas(outCtx, detected, keyBook);
    const overlayDataUrl = outCanvas.toDataURL("image/jpeg", 0.85);

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      cornersFound,
      detected,
      score,
      warpedDataUrl,
      overlayDataUrl,
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export async function rerenderOverlayFromWarped(
  warpedDataUrl: string,
  detected: OmrDetectedAnswers,
  keyBook: ParsedAnswerKeyBook
): Promise<string> {
  const img = await loadImageElement(warpedDataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = QM_CANVAS_W;
  canvas.height = QM_CANVAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return warpedDataUrl;
  ctx.drawImage(img, 0, 0, QM_CANVAS_W, QM_CANVAS_H);
  drawOverlayOnCanvas(ctx, detected, keyBook);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * Generates a realistic filled & slightly tilted QM 2025 test sheet image File
 * from /templates/QM_2025_A4_blank.png so teachers can test OMR grading in 1 click!
 */
export async function generateDemoFilledSheetFile(
  keyBook: ParsedAnswerKeyBook,
  sbd = "120405",
  examCode?: string
): Promise<File> {
  const chosenCode = examCode || keyBook.examCodes.find((c) => c !== "000") || keyBook.examCodes[0];
  const key = keyBook.entries[chosenCode];
  const blankImg = await loadImageElement("/templates/QM_2025_A4_blank.png");

  const w = blankImg.naturalWidth;
  const h = blankImg.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas không khả dụng.");

  ctx.drawImage(blankImg, 0, 0, w, h);

  // Locate the exact 4 corner squares on the blank PNG so our synthetic marks align perfectly
  const imgData = ctx.getImageData(0, 0, w, h);
  const gray = rgbaToGrayscale(imgData.data, w, h);
  const corners = detectCornerMarkers(gray, w, h);
  if (!corners) throw new Error("Không tìm thấy mốc định vị trên phiếu mẫu.");

  const x0 = corners[0].x;
  const y0 = corners[0].y;
  const fw = corners[1].x - corners[0].x;
  const fh = corners[2].y - corners[0].y;

  const fillBubble = (u: number, v: number, rU: number) => {
    const cx = x0 + u * fw;
    const cy = y0 + v * fh;
    const r = rU * fw * 0.92;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "#1a1a1a";
    ctx.fill();
  };

  // Fill SBD
  const paddedSbd = sbd.padStart(6, "0").slice(0, 6);
  for (let c = 0; c < 6; c++) {
    const d = Number(paddedSbd[c]);
    if (!Number.isNaN(d)) fillBubble(SBD_U[c], SBD_MD_V[d], SBD_MD_R_U);
  }

  // Fill Mã đề
  const paddedCode = chosenCode.padStart(3, "0").slice(-3);
  for (let c = 0; c < 3; c++) {
    const d = Number(paddedCode[c]);
    if (!Number.isNaN(d)) fillBubble(MD_U[c], SBD_MD_V[d], SBD_MD_R_U);
  }

  // Fill Part I (mostly correct, intentionally make 2 mistakes for realistic demo!)
  const letters = ["A", "B", "C", "D"];
  if (key) {
    for (let i = 0; i < 40; i++) {
      const exp = key.part1[i];
      if (!exp) continue;
      let pick = exp;
      if (i === 2 || i === 7) {
        pick = letters[(letters.indexOf(exp) + 1) % 4];
      }
      const block = Math.floor(i / 10);
      const row = i % 10;
      const optIdx = letters.indexOf(pick);
      if (optIdx >= 0) fillBubble(P1_BLOCKS_U[block][optIdx], P1_V[row], MAIN_R_U);
    }

    // Fill Part II (1 intentional mistake on Q2 sub d)
    for (let q = 0; q < 8; q++) {
      const tuple = key.part2[q];
      if (!tuple || tuple.every((v) => !v)) continue;
      for (let sub = 0; sub < 4; sub++) {
        let pick = tuple[sub];
        if (!pick) continue;
        if (q === 1 && sub === 3) pick = pick === "D" ? "S" : "D";
        const col = pick === "D" ? 0 : 1;
        fillBubble(P2_QUESTIONS_U[q][col], P2_V[sub], MAIN_R_U);
      }
    }

    // Fill Part III
    for (let q = 0; q < 6; q++) {
      const exp = (key.part3[q] || "").trim().replace(".", ",");
      if (!exp) continue;
      const chars = exp.slice(0, 4).split("");
      for (let col = 0; col < chars.length; col++) {
        const symIdx = P3_ROW_SYMBOLS.indexOf(chars[col] as (typeof P3_ROW_SYMBOLS)[number]);
        if (symIdx >= 0) {
          fillBubble(P3_QUESTIONS_U[q][col], P3_V[symIdx], MAIN_R_U);
        }
      }
    }
  }

  // Simulate slight phone tilt (2.5 degrees) on a soft light-gray desk background
  const tilted = document.createElement("canvas");
  tilted.width = w + 120;
  tilted.height = h + 120;
  const tCtx = tilted.getContext("2d");
  if (!tCtx) throw new Error("Canvas không khả dụng.");
  tCtx.fillStyle = "#e2e8f0";
  tCtx.fillRect(0, 0, tilted.width, tilted.height);
  tCtx.translate(tilted.width / 2, tilted.height / 2);
  tCtx.rotate((2.2 * Math.PI) / 180);
  tCtx.drawImage(canvas, -w / 2, -h / 2);

  const blob = await new Promise<Blob>((resolve, reject) => {
    tilted.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Không thể tạo ảnh phiếu mẫu."))),
      "image/jpeg",
      0.92
    );
  });

  return new File([blob], `Phieu_mau_SBD_${paddedSbd}_Ma_${chosenCode}.jpg`, {
    type: "image/jpeg",
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không thể đọc tệp ảnh phiếu trả lời."));
    img.src = src;
  });
}

// ============================================================================
// 6. Export Graded Results to Excel
// ============================================================================

export function exportGradesToExcel(results: GradedSheetResult[]): void {
  const header = [
    "STT",
    "Tên tệp ảnh",
    "Số báo danh",
    "Mã đề",
    "Đúng Phần I",
    "Điểm Phần I",
    "Ý đúng Phần II",
    "Điểm Phần II",
    "Đúng Phần III",
    "Điểm Phần III",
    "Tổng điểm",
    "Ghi chú / Cảnh báo",
  ];

  const rows: Array<Array<string | number>> = [header];
  results.forEach((r, idx) => {
    rows.push([
      idx + 1,
      r.fileName,
      r.detected.sbd,
      r.detected.examCode,
      `${r.score.part1Correct}/${r.score.part1Total}`,
      r.score.part1Score,
      `${r.score.part2CorrectSubItems}/${r.score.part2TotalQuestions * 4}`,
      r.score.part2Score,
      `${r.score.part3Correct}/${r.score.part3Total}`,
      r.score.part3Score,
      r.score.totalScore,
      r.detected.warnings.join(" | "),
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [
    { wch: 6 },
    { wch: 28 },
    { wch: 14 },
    { wch: 10 },
    { wch: 13 },
    { wch: 13 },
    { wch: 15 },
    { wch: 13 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 40 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Bang_diem");
  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Bang_diem_cham_phieu_${dateTag}.xlsx`);
}
