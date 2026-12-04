export interface NumberFactCard {
  value: number;
  label: string;
  tag: string;
  accent: "cyan" | "violet" | "rose" | "emerald" | "amber";
  isDynamic?: boolean;
}

export interface MysteryEquationRound {
  targetNumber: number;
  cards: [NumberFactCard, NumberFactCard, NumberFactCard];
  formulaDisplay: string; // e.g. "(20 + 6) − 12"
  formulaSolved: string; // e.g. "(20 + 6) − 12 = 14"
}

function buildFactPool(classroomName: string, totalStudents: number): NumberFactCard[] {
  const now = new Date();
  const dayOfMonth = now.getDate();
  const month = now.getMonth() + 1;
  const jsDay = now.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const vnWeekday = jsDay === 0 ? 8 : jsDay + 1; // 2..7 or 8 (Chủ Nhật)

  const dynamicFacts: NumberFactCard[] = [
    {
      value: dayOfMonth,
      label: `Hôm nay là ngày ${dayOfMonth}`,
      tag: "Hôm nay",
      accent: "cyan",
      isDynamic: true,
    },
    {
      value: month,
      label: `Tháng hiện tại là tháng ${month}`,
      tag: "Tháng này",
      accent: "violet",
      isDynamic: true,
    },
    {
      value: vnWeekday,
      label: jsDay === 0 ? "Hôm nay là Chủ Nhật (số 8)" : `Hôm nay là Thứ ${vnWeekday}`,
      tag: "Thứ hôm nay",
      accent: "emerald",
      isDynamic: true,
    },
  ];

  // Extract grade (10, 11, 12) from classroomName if present
  const gradeMatch = classroomName.match(/\b(10|11|12)\b/);
  if (gradeMatch) {
    const grade = Number(gradeMatch[1]);
    dynamicFacts.push({
      value: grade,
      label: `Lớp mình là khối ${grade}`,
      tag: "Lớp mình",
      accent: "amber",
      isDynamic: true,
    });
  } else {
    // Also check prefix like "12A1"
    const prefixMatch = classroomName.match(/(10|11|12)[A-Za-z]/);
    if (prefixMatch) {
      const grade = Number(prefixMatch[1]);
      dynamicFacts.push({
        value: grade,
        label: `Lớp mình là khối ${grade}`,
        tag: "Lớp mình",
        accent: "amber",
        isDynamic: true,
      });
    }
  }

  if (totalStudents >= 2 && totalStudents <= 60) {
    dynamicFacts.push({
      value: totalStudents,
      label: `Sĩ số lớp mình có ${totalStudents} bạn`,
      tag: "Sĩ số lớp",
      accent: "rose",
      isDynamic: true,
    });
  }

  const staticFacts: NumberFactCard[] = [
    { value: 1, label: "Quốc tế Lao động (1/5) & Tết Dương lịch (1/1)", tag: "Ngày lễ", accent: "cyan" },
    { value: 2, label: "Ngày Quốc khánh Việt Nam (2/9)", tag: "Lịch sử", accent: "rose" },
    { value: 3, label: "3 năm thanh xuân cấp 3", tag: "Thanh xuân", accent: "violet" },
    { value: 4, label: "4 mùa Xuân – Hạ – Thu – Đông", tag: "Tự nhiên", accent: "emerald" },
    { value: 5, label: "Ngày Khai giảng năm học mới (5/9)", tag: "Học đường", accent: "amber" },
    { value: 6, label: "6 mặt của một viên xúc xắc", tag: "Thú vị", accent: "cyan" },
    { value: 7, label: "7 ngày trong tuần & 7 sắc cầu vồng", tag: "Đời sống", accent: "violet" },
    { value: 8, label: "Ngày Quốc tế Phụ nữ (8/3)", tag: "Ngày lễ", accent: "rose" },
    { value: 9, label: "Tháng 9 mùa tựu trường", tag: "Học đường", accent: "amber" },
    { value: 10, label: "Giỗ Tổ Hùng Vương (10/3 ÂL) & Điểm 10 tròn trĩnh", tag: "Ngày lễ", accent: "emerald" },
    { value: 11, label: "Ngày Độc thân (11/11) & 11 cầu thủ bóng đá", tag: "Thú vị", accent: "cyan" },
    { value: 12, label: "12 tháng trong năm & 12 con giáp", tag: "Văn hóa", accent: "violet" },
    { value: 14, label: "Ngày Lễ Tình nhân Valentine (14/2)", tag: "Ngày lễ", accent: "rose" },
    { value: 15, label: "Bài kiểm tra 15 phút & Rằm Trung thu (15/8 ÂL)", tag: "Học đường", accent: "amber" },
    { value: 16, label: "Tuổi 16 trăng tròn rực rỡ", tag: "Thanh xuân", accent: "cyan" },
    { value: 18, label: "Tuổi 18 chính thức trưởng thành", tag: "Cột mốc", accent: "emerald" },
    { value: 19, label: "Ngày sinh Chủ tịch Hồ Chí Minh (19/5)", tag: "Lịch sử", accent: "rose" },
    { value: 20, label: "Ngày Nhà giáo Việt Nam (20/11)", tag: "Ngày lễ", accent: "amber" },
    { value: 22, label: "Ngày thành lập QĐND Việt Nam (22/12)", tag: "Lịch sử", accent: "emerald" },
    { value: 23, label: "Ngày Ông Công Ông Táo (23 tháng Chạp)", tag: "Tết VN", accent: "rose" },
    { value: 24, label: "24 giờ trong một ngày & Đêm Noel (24/12)", tag: "Thời gian", accent: "cyan" },
    { value: 25, label: "Lễ Giáng sinh Noel (25/12)", tag: "Ngày lễ", accent: "violet" },
    { value: 26, label: "Ngày thành lập Đoàn TNCS HCM (26/3)", tag: "Tuổi trẻ", accent: "cyan" },
    { value: 27, label: "Ngày Thương binh – Liệt sĩ (27/7)", tag: "Lịch sử", accent: "amber" },
    { value: 30, label: "Ngày Giải phóng miền Nam (30/4)", tag: "Lịch sử", accent: "rose" },
    { value: 31, label: "Đêm Halloween (31/10) & Giao thừa Dương lịch", tag: "Lễ hội", accent: "violet" },
    { value: 36, label: "Hà Nội 36 phố phường cổ kính", tag: "Văn hóa", accent: "amber" },
    { value: 45, label: "45 phút của một tiết học trên lớp", tag: "Học đường", accent: "emerald" },
  ];

  // Deduplicate by value, preferring dynamic facts over static ones with the same number
  const byVal = new Map<number, NumberFactCard>();
  for (const f of staticFacts) byVal.set(f.value, f);
  for (const f of dynamicFacts) byVal.set(f.value, f);

  return Array.from(byVal.values());
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface CandidateSolution {
  cards: [NumberFactCard, NumberFactCard, NumberFactCard];
  formulaDisplay: string;
  score: number;
}

/**
 * Picks 3 simple, relatable number facts (A, B, C) and combines them with random +, −, ×, ÷
 * so the expression evaluates to EXACTLY `targetNumber`.
 */
export function generateMysteryEquationRound(
  targetNumber: number,
  classroomName: string,
  totalStudents: number
): MysteryEquationRound {
  const pool = shuffle(buildFactPool(classroomName, totalStudents));
  const candidates: CandidateSolution[] = [];

  // Limit search to first 24 shuffled facts for instant (<1ms) execution
  const subset = pool.slice(0, Math.min(24, pool.length));

  for (let i = 0; i < subset.length; i++) {
    const fA = subset[i];
    const a = fA.value;
    for (let j = 0; j < subset.length; j++) {
      if (j === i) continue;
      const fB = subset[j];
      const b = fB.value;
      for (let k = 0; k < subset.length; k++) {
        if (k === i || k === j) continue;
        const fC = subset[k];
        const c = fC.value;

        const dynBonus =
          (fA.isDynamic ? 3 : 0) + (fB.isDynamic ? 3 : 0) + (fC.isDynamic ? 3 : 0);

        // 1. (A + B) - C
        if (a + b - c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `${a} + ${b} − ${c}`,
            score: 10 + dynBonus,
          });
        }
        // 2. (A - B) + C (keep intermediate positive)
        if (a > b && a - b + c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `${a} − ${b} + ${c}`,
            score: 10 + dynBonus,
          });
        }
        // 3. A + B + C
        if (a + b + c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `${a} + ${b} + ${c}`,
            score: 8 + dynBonus,
          });
        }
        // 4. (A × B) − C (keep A×B reasonable <= 120)
        if (a >= 2 && b >= 2 && a * b <= 120 && a * b - c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `${a} × ${b} − ${c}`,
            score: 13 + dynBonus,
          });
        }
        // 5. (A × B) + C
        if (a >= 2 && b >= 2 && a * b <= 90 && a * b + c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `${a} × ${b} + ${c}`,
            score: 12 + dynBonus,
          });
        }
        // 6. (A + B) ÷ C (exact integer division, C >= 2)
        if (c >= 2 && (a + b) % c === 0 && (a + b) / c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `(${a} + ${b}) ÷ ${c}`,
            score: 14 + dynBonus,
          });
        }
        // 7. (A − B) ÷ C (exact integer division, C >= 2)
        if (c >= 2 && a > b && (a - b) % c === 0 && (a - b) / c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `(${a} − ${b}) ÷ ${c}`,
            score: 14 + dynBonus,
          });
        }
        // 8. (A × B) ÷ C (exact integer division, C >= 2)
        if (a >= 2 && b >= 2 && c >= 2 && a * b <= 180 && (a * b) % c === 0 && (a * b) / c === targetNumber) {
          candidates.push({
            cards: [fA, fB, fC],
            formulaDisplay: `(${a} × ${b}) ÷ ${c}`,
            score: 14 + dynBonus,
          });
        }

        if (candidates.length >= 60) break;
      }
      if (candidates.length >= 60) break;
    }
    if (candidates.length >= 60) break;
  }

  if (candidates.length > 0) {
    // Pick randomly among top-scoring candidates for high variety
    candidates.sort((x, y) => y.score - x.score);
    const topSlice = candidates.slice(0, Math.min(10, candidates.length));
    const chosen = topSlice[Math.floor(Math.random() * topSlice.length)];
    return {
      targetNumber,
      cards: chosen.cards,
      formulaDisplay: chosen.formulaDisplay,
      formulaSolved: `${chosen.formulaDisplay} = ${targetNumber}`,
    };
  }

  // Guaranteed fallback (for any extreme targetNumber)
  const f1 = pool[0] ?? { value: 20, label: "Ngày Nhà giáo Việt Nam (20/11)", tag: "Ngày lễ", accent: "amber" as const };
  const f2 = pool[1] ?? { value: 12, label: "12 tháng trong năm", tag: "Văn hóa", accent: "violet" as const };
  const sum = f1.value + f2.value;
  if (sum >= targetNumber) {
    const diff = sum - targetNumber;
    const f3: NumberFactCard = {
      value: diff,
      label: `Con số bí mật trừ đi (${diff})`,
      tag: "Bí mật",
      accent: "cyan",
    };
    return {
      targetNumber,
      cards: [f1, f2, f3],
      formulaDisplay: `${f1.value} + ${f2.value} − ${diff}`,
      formulaSolved: `${f1.value} + ${f2.value} − ${diff} = ${targetNumber}`,
    };
  } else {
    const add = targetNumber - sum;
    const f3: NumberFactCard = {
      value: add,
      label: `Con số bí mật cộng thêm (${add})`,
      tag: "Bí mật",
      accent: "cyan",
    };
    return {
      targetNumber,
      cards: [f1, f2, f3],
      formulaDisplay: `${f1.value} + ${f2.value} + ${add}`,
      formulaSolved: `${f1.value} + ${f2.value} + ${add} = ${targetNumber}`,
    };
  }
}
