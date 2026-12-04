export type ClueCategory =
  | "radar"
  | "holiday"
  | "chemistry"
  | "math"
  | "culture"
  | "cipher";

export interface MysteryClue {
  step: number; // 1..5
  category: ClueCategory;
  badge: string;
  title: string;
  content: string;
  highlight?: string;
}

const HOLIDAY_AND_CULTURE_FACTS: Record<number, { badge: string; title: string; content: string; category: "holiday" | "culture" }> = {
  1: {
    badge: "Ngày lễ",
    title: "Khởi đầu của mọi hành trình",
    content: "Gắn với Tết Dương lịch (1/1), Ngày Quốc tế Lao động (1/5) và Quốc tế Thiếu nhi (1/6).",
    category: "holiday",
  },
  2: {
    badge: "Lịch sử VN",
    title: "Ngày lễ trọng đại của dân tộc",
    content: "Con số mở đầu ngày Quốc khánh nước CHXHCN Việt Nam (2/9/1945).",
    category: "holiday",
  },
  3: {
    badge: "Lịch sử VN",
    title: "Mốc son mùa xuân",
    content: "Ngày thành lập Đảng Cộng sản Việt Nam (3/2) — và cũng là số góc của một tam giác.",
    category: "holiday",
  },
  4: {
    badge: "Đời sống",
    title: "Con số của sự cân bằng",
    content: "Số mùa trong năm (Xuân - Hạ - Thu - Đông), số phương chính (Đông - Tây - Nam - Bắc) và tháng có ngày 30/4 lịch sử.",
    category: "culture",
  },
  5: {
    badge: "Học đường",
    title: "Ngày hội toàn dân đưa trẻ đến trường",
    content: "Ngày Khai giảng năm học mới (5/9) và cũng là số châu lục trên Trái Đất.",
    category: "holiday",
  },
  6: {
    badge: "Đời sống",
    title: "Mùa phượng nở & xúc xắc",
    content: "Số mặt của một viên xúc xắc chuẩn, đồng thời là tháng diễn ra kỳ thi Tốt nghiệp THPT hằng năm.",
    category: "culture",
  },
  7: {
    badge: "Lịch sử & Tự nhiên",
    title: "Chiến thắng lừng lẫy năm châu",
    content: "Ngày Chiến thắng Điện Biên Phủ (7/5), cũng là số ngày trong tuần và 7 sắc cầu vồng.",
    category: "holiday",
  },
  8: {
    badge: "Ngày lễ",
    title: "Tôn vinh một nửa thế giới",
    content: "Gắn với Ngày Quốc tế Phụ nữ (8/3) — dịp phái đẹp nhận hoa và lời chúc.",
    category: "holiday",
  },
  9: {
    badge: "Lịch sử & Học đường",
    title: "Tháng của mùa thu tựu trường",
    content: "Tháng có cả Ngày Quốc khánh (2/9) lẫn Ngày Khai giảng năm học mới (5/9).",
    category: "holiday",
  },
  10: {
    badge: "Ngày lễ VN",
    title: "Uống nước nhớ nguồn",
    content: "Ngày Giỗ Tổ Hùng Vương (10/3 ÂL), Ngày Giải phóng Thủ đô (10/10) và cũng là thang điểm tuyệt đối!",
    category: "holiday",
  },
  11: {
    badge: "Ngày lễ",
    title: "Tháng tri ân & Ngày Độc thân",
    content: "Gắn với Ngày Độc thân nổi tiếng (11/11) và tháng có Ngày Nhà giáo Việt Nam.",
    category: "holiday",
  },
  12: {
    badge: "Văn hóa",
    title: "Chu kỳ trọn vẹn của thời gian",
    content: "Số con giáp phương Đông, số cung hoàng đạo, số tháng trong năm và cũng là lớp cuối cấp THPT!",
    category: "culture",
  },
  13: {
    badge: "Thú vị",
    title: "Con số bí ẩn nổi tiếng nhất thế giới",
    content: "Nổi tiếng với truyền thuyết 'Thứ Sáu ngày 13' — nhưng hôm nay biết đâu lại là số may mắn?",
    category: "culture",
  },
  14: {
    badge: "Ngày lễ",
    title: "Ngày của tình yêu & sô-cô-la",
    content: "Gắn với Lễ Tình nhân Valentine (14/2) và Valentine Trắng (14/3).",
    category: "holiday",
  },
  15: {
    badge: "Lễ hội VN",
    title: "Đêm trăng tròn sáng nhất",
    content: "Ngày Rằm Trung thu (15/8 ÂL) và Rằm tháng Giêng (15/1 ÂL) trong văn hóa Việt Nam.",
    category: "holiday",
  },
  16: {
    badge: "Thanh xuân",
    title: "Tuổi trăng tròn rực rỡ",
    content: "Con số biểu tượng của 'tuổi trăng tròn' — tuổi bắt đầu bước vào ngưỡng cửa THPT.",
    category: "culture",
  },
  17: {
    badge: "Thanh xuân",
    title: "Tuổi 'bẻ gãy sừng trâu'",
    content: "Câu tục ngữ quen thuộc 'Mười ... bẻ gãy sừng trâu' — tràn đầy năng lượng của học sinh lớp 11–12!",
    category: "culture",
  },
  18: {
    badge: "Cột mốc",
    title: "Ngưỡng cửa trưởng thành",
    content: "Độ tuổi chính thức trưởng thành, được thi bằng lái xe máy trên 50cc và đi bầu cử tại Việt Nam.",
    category: "culture",
  },
  19: {
    badge: "Lịch sử VN",
    title: "Hai ngày 19 đi vào lịch sử",
    content: "Ngày sinh Chủ tịch Hồ Chí Minh (19/5) và Ngày Cách mạng tháng Tám thành công (19/8).",
    category: "holiday",
  },
  20: {
    badge: "Ngày lễ VN",
    title: "Ngày tri ân thầy cô & phái đẹp",
    content: "Ngày Nhà giáo Việt Nam (20/11) và Ngày Phụ nữ Việt Nam (20/10).",
    category: "holiday",
  },
  21: {
    badge: "Thời đại",
    title: "Thế kỷ của Gen Z",
    content: "Thế kỷ chúng ta đang sống và cũng là Ngày Báo chí Cách mạng Việt Nam (21/6).",
    category: "culture",
  },
  22: {
    badge: "Ngày lễ",
    title: "Bảo vệ Tổ quốc & Hành tinh xanh",
    content: "Ngày thành lập Quân đội Nhân dân Việt Nam (22/12) và Ngày Trái Đất (22/4).",
    category: "holiday",
  },
  23: {
    badge: "Tết cổ truyền",
    title: "Cá chép hóa rồng chầu trời",
    content: "Ngày cúng Ông Công Ông Táo (23 tháng Chạp) — báo hiệu Tết Nguyên đán đã cận kề!",
    category: "holiday",
  },
  24: {
    badge: "Thời gian & Lễ hội",
    title: "Trọn vẹn một vòng quay Trái Đất",
    content: "Số giờ trong một ngày đêm và cũng là Đêm Giáng sinh (24/12).",
    category: "holiday",
  },
  25: {
    badge: "Ngày lễ",
    title: "Lễ Giáng sinh an lành",
    content: "Ngày Lễ Giáng sinh Noel (25/12) — cũng là một phần tư của một thế kỷ.",
    category: "holiday",
  },
  26: {
    badge: "Học đường VN",
    title: "Sức trẻ áo xanh tình nguyện",
    content: "Ngày thành lập Đoàn TNCS Hồ Chí Minh (26/3) — ngày hội lớn của học sinh THPT!",
    category: "holiday",
  },
  27: {
    badge: "Ngày lễ VN",
    title: "Tri ân áo trắng & anh hùng",
    content: "Ngày Thầy thuốc Việt Nam (27/2) và Ngày Thương binh - Liệt sĩ (27/7).",
    category: "holiday",
  },
  28: {
    badge: "Lịch vạn niên",
    title: "Tháng ngắn nhất trong năm",
    content: "Số ngày của tháng 2 vào các năm không nhuận — cũng là số ngày một chu kỳ Mặt Trăng xấp xỉ.",
    category: "culture",
  },
  29: {
    badge: "Hiếm có",
    title: "4 năm mới gặp một lần!",
    content: "Ngày đặc biệt nhất trong lịch Dương: chỉ xuất hiện vào tháng 2 của năm nhuận (29/2).",
    category: "culture",
  },
  30: {
    badge: "Lịch sử VN",
    title: "Đại thắng mùa Xuân & Đêm Giao thừa",
    content: "Ngày Giải phóng miền Nam, thống nhất đất nước (30/4/1975) và Đêm 30 Tết thiêng liêng.",
    category: "holiday",
  },
  31: {
    badge: "Lễ hội",
    title: "Đêm hóa trang & Đếm ngược giao thừa",
    content: "Ngày lễ Halloween (31/10) và ngày cuối cùng của năm Dương lịch (31/12).",
    category: "holiday",
  },
  32: {
    badge: "Khoa học & Trí tuệ",
    title: "Bàn cờ vua & Nụ cười trưởng thành",
    content: "Tổng số quân cờ trên một bàn cờ vua lúc khai cuộc và số răng vĩnh viễn đầy đủ của người trưởng thành.",
    category: "culture",
  },
  33: {
    badge: "Sinh học",
    title: "Trụ cột của cơ thể người",
    content: "Tổng số đốt sống cấu tạo nên cột sống của con người (33 đốt).",
    category: "culture",
  },
  34: {
    badge: "Lịch sử VN",
    title: "Đội quân tiền thân anh hùng",
    content: "Số chiến sĩ ban đầu của Đội Việt Nam Tuyên truyền Giải phóng quân thành lập năm 1944.",
    category: "holiday",
  },
  35: {
    badge: "Văn hóa",
    title: "Cột mốc trưởng thành chín muồi",
    content: "Độ tuổi tối thiểu theo Hiến pháp Hoa Kỳ để một công dân có thể ứng cử Tổng thống.",
    category: "culture",
  },
  36: {
    badge: "Văn hóa VN",
    title: "Hà Nội xưa & Binh pháp",
    content: "Gắn liền với 'Hà Nội 36 phố phường' và '36 kế' nổi tiếng trong binh pháp cổ đại.",
    category: "culture",
  },
  37: {
    badge: "Khoa học",
    title: "Nhiệt độ chuẩn của sự sống",
    content: "Thân nhiệt bình thường của cơ thể người khỏe mạnh tính theo độ C (37°C).",
    category: "culture",
  },
  40: {
    badge: "Văn học",
    title: "Câu chuyện Nghìn lẻ một đêm",
    content: "Gắn liền với truyện cổ tích nổi tiếng 'Alibaba và ... tên cướp'!",
    category: "culture",
  },
  42: {
    badge: "Thể thao & Sci-Fi",
    title: "Cự ly Marathon huyền thoại",
    content: "Quãng đường chạy Marathon chuẩn Olympic (~42 km) và là 'Đáp án của Vũ trụ' trong văn hóa Sci-Fi.",
    category: "culture",
  },
  45: {
    badge: "Học đường & Lịch sử",
    title: "Một tiết học THPT & Năm 1945",
    content: "Đúng bằng số phút của 1 tiết học trên lớp và là 2 chữ số cuối của năm 1945 lịch sử!",
    category: "holiday",
  },
  50: {
    badge: "Cột mốc",
    title: "Nửa thế kỷ vàng son",
    content: "Đúng bằng nửa thế kỷ và là dấu mốc 'Đám cưới Vàng' trong đời sống.",
    category: "culture",
  },
  54: {
    badge: "Việt Nam",
    title: "Đại gia đình các dân tộc Việt Nam",
    content: "Số dân tộc anh em cùng chung sống trên dải đất hình chữ S Việt Nam.",
    category: "culture",
  },
};

// Periodic Table elements Z = 1..60 (High school Chemistry!)
const CHEMISTRY_ELEMENTS: Record<number, { symbol: string; name: string; fact: string }> = {
  1: { symbol: "H", name: "Hydro", fact: "nguyên tố nhẹ nhất và phổ biến nhất vũ trụ" },
  2: { symbol: "He", name: "Heli", fact: "khí hiếm dùng bơm bóng bay và khinh khí cầu" },
  3: { symbol: "Li", name: "Liti", fact: "kim loại nhẹ nhất, dùng làm pin điện thoại & xe điện" },
  4: { symbol: "Be", name: "Beri", fact: "kim loại kiềm thổ có mặt trong đá quý ngọc lục bảo" },
  5: { symbol: "B", name: "Bo", fact: "á kim giúp thủy tinh chịu nhiệt siêu tốt" },
  6: { symbol: "C", name: "Carbon", fact: "tạo nên cả kim cương lấp lánh lẫn ruột bút chì" },
  7: { symbol: "N", name: "Nitơ", fact: "chiếm tới ~78% thể tích không khí ta hít thở" },
  8: { symbol: "O", name: "Oxygen", fact: "khí duy trì sự sống và sự cháy trên Trái Đất" },
  9: { symbol: "F", name: "Flo", fact: "phi kim hoạt động mạnh nhất, có trong kem đánh răng" },
  10: { symbol: "Ne", name: "Neon", fact: "khí hiếm tạo ra ánh sáng đèn biển hiệu rực rỡ" },
  11: { symbol: "Na", name: "Natri", fact: "kim loại kiềm tạo nên muối ăn (NaCl) hằng ngày" },
  12: { symbol: "Mg", name: "Magie", fact: "cháy với ánh sáng trắng chói lòa trong pháo hoa" },
  13: { symbol: "Al", name: "Nhôm", fact: "kim loại phổ biến nhất vỏ Trái Đất, dùng chế tạo máy bay" },
  14: { symbol: "Si", name: "Silic", fact: "vật liệu bán dẫn cốt lõi tạo nên chip máy tính" },
  15: { symbol: "P", name: "Photpho", fact: "có mặt ở đầu que diêm và cấu trúc ADN" },
  16: { symbol: "S", name: "Lưu huỳnh", fact: "chất rắn màu vàng tươi quen thuộc gần miệng núi lửa" },
  17: { symbol: "Cl", name: "Clo", fact: "khí màu vàng lục dùng khử trùng nước sạch" },
  18: { symbol: "Ar", name: "Argon", fact: "khí hiếm phổ biến nhất trong khí quyển (~0.93%)" },
  19: { symbol: "K", name: "Kali", fact: "nguyên tố cực giàu trong quả chuối, tốt cho cơ bắp" },
  20: { symbol: "Ca", name: "Canxi", fact: "thành phần chính giúp xương và răng chắc khỏe" },
  21: { symbol: "Sc", name: "Scandi", fact: "kim loại chuyển tiếp dùng trong hợp kim hàng không siêu nhẹ" },
  22: { symbol: "Ti", name: "Titan", fact: "kim loại siêu bền, siêu nhẹ, dùng làm khung tàu vũ trụ" },
  23: { symbol: "V", name: "Vanadi", fact: "giúp hợp kim thép siêu cứng làm cờ-lê và trục xe" },
  24: { symbol: "Cr", name: "Crom", fact: "kim loại cứng nhất, tạo lớp mạ sáng bóng chống gỉ" },
  25: { symbol: "Mn", name: "Mangan", fact: "có mặt trong thuốc tím KMnO₄ quen thuộc phòng thí nghiệm" },
  26: { symbol: "Fe", name: "Sắt", fact: "kim loại quan trọng nhất trong xây dựng và hồng cầu máu" },
  27: { symbol: "Co", name: "Coban", fact: "tạo ra sắc xanh lam tuyệt đẹp cho gốm sứ và pin" },
  28: { symbol: "Ni", name: "Niken", fact: "thành phần quen thuộc của thép không gỉ (inox) và tiền xu" },
  29: { symbol: "Cu", name: "Đồng", fact: "kim loại màu đỏ gạch dẫn điện cực tốt trong dây điện" },
  30: { symbol: "Zn", name: "Kẽm", fact: "dùng mạ chống gỉ tôn lợp nhà và có trong pin khô" },
  31: { symbol: "Ga", name: "Gali", fact: "kim loại kỳ lạ tan chảy ngay trong lòng bàn tay (29.8°C)!" },
  32: { symbol: "Ge", name: "Germani", fact: "chất bán dẫn dùng trong cáp quang và ống kính hồng ngoại" },
  33: { symbol: "As", name: "Asen", fact: "á kim nổi tiếng trong truyện trinh thám cổ điển" },
  34: { symbol: "Se", name: "Selen", fact: "nguyên tố nhạy sáng từng dùng trong máy photocopy" },
  35: { symbol: "Br", name: "Brom", fact: "phi kim duy nhất ở trạng thái lỏng ở nhiệt độ phòng!" },
  36: { symbol: "Kr", name: "Kripton", fact: "khí hiếm trùng tên với hành tinh quê hương của Superman!" },
  37: { symbol: "Rb", name: "Rubidi", fact: "kim loại kiềm phản ứng cực mạnh với nước, dùng trong đồng hồ nguyên tử" },
  38: { symbol: "Sr", name: "Stronti", fact: "tạo ra màu đỏ rực rỡ tuyệt đẹp trong pháo hoa đêm giao thừa" },
  39: { symbol: "Y", name: "Ytri", fact: "nguyên tố đất hiếm dùng trong công nghệ đèn LED trắng" },
  40: { symbol: "Zr", name: "Zirconi", fact: "tạo nên đá Cubic Zirconia lấp lánh giống kim cương" },
  41: { symbol: "Nb", name: "Niobi", fact: "kim loại siêu dẫn dùng trong nam châm máy chụp MRI" },
  42: { symbol: "Mo", name: "Molipden", fact: "kim loại có nhiệt độ nóng chảy rất cao, dùng cho động cơ tên lửa" },
  43: { symbol: "Tc", name: "Tecneti", fact: "nguyên tố nhân tạo đầu tiên được con người tổng hợp" },
  44: { symbol: "Ru", name: "Ruteni", fact: "kim loại quý thuộc nhóm bạch kim dùng trong ổ cứng" },
  45: { symbol: "Rh", name: "Rodi", fact: "một trong những kim loại quý hiếm và đắt giá nhất thế giới" },
  46: { symbol: "Pd", name: "Paladi", fact: "kim loại quý dùng làm bộ lọc khí thải ô tô" },
  47: { symbol: "Ag", name: "Bạc", fact: "kim loại dẫn điện và dẫn nhiệt tốt nhất trong tất cả các kim loại!" },
  48: { symbol: "Cd", name: "Cadimi", fact: "tạo nên sắc vàng rực trong hội họa và pin sạc cổ điển" },
  49: { symbol: "In", name: "Indi", fact: "kim loại mềm tạo nên lớp cảm ứng trên màn hình smartphone!" },
  50: { symbol: "Sn", name: "Thiếc", fact: "kim loại quen thuộc dùng hàn mạch điện tử và tráng hộp" },
  51: { symbol: "Sb", name: "Antimon", fact: "á kim dùng làm chất chống cháy cho vật liệu điện tử" },
  52: { symbol: "Te", name: "Telu", fact: "dùng trong tấm pin năng lượng mặt trời thế hệ mới" },
  53: { symbol: "I", name: "Iot", fact: "có trong muối ăn I-ốt giúp phòng bệnh bướu cổ" },
  54: { symbol: "Xe", name: "Xenon", fact: "khí hiếm dùng trong đèn pha siêu sáng và động cơ ion tàu vũ trụ" },
  55: { symbol: "Cs", name: "Xesi", fact: "kim loại dùng định nghĩa chính xác 1 giây trong đồng hồ nguyên tử" },
  56: { symbol: "Ba", name: "Bari", fact: "tạo màu xanh lục lấp lánh trên bầu trời pháo hoa" },
  57: { symbol: "La", name: "Lantan", fact: "nguyên tố mở đầu họ Lantan, dùng chế tạo ống kính máy ảnh cao cấp" },
  58: { symbol: "Ce", name: "Xeri", fact: "dùng làm đá lửa trong bật lửa gas hằng ngày" },
  59: { symbol: "Pr", name: "Prazeodim", fact: "tạo ra kính bảo hộ màu vàng lọc ánh sáng mạnh cho thợ hàn" },
  60: { symbol: "Nd", name: "Neodim", fact: "chế tạo nam châm vĩnh cửu mạnh nhất thế giới (trong tai nghe, loa)" },
};

function isPrime(n: number): boolean {
  if (n < 2) return false;
  for (let i = 2; i * i <= n; i++) {
    if (n % i === 0) return false;
  }
  return true;
}

function toRoman(num: number): string {
  const pairs: Array<[number, string]> = [
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let n = num;
  let out = "";
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function digitSum(n: number): number {
  return String(n)
    .split("")
    .reduce((acc, ch) => acc + Number(ch), 0);
}

function buildFinalEquation(n: number): { formula: string; note: string } {
  const patterns: Array<() => { formula: string; note: string }> = [
    () => {
      const k = 2 + (n % 3); // 2, 3, or 4
      const add = 3 + (n % 5);
      const rhs = n * k + add;
      return {
        formula: `${k}x + ${add} = ${rhs}`,
        note: "Giải nhanh phương trình bậc nhất để tìm STT x!",
      };
    },
    () => {
      const sq = Math.floor(Math.sqrt(n));
      const diff = n - sq * sq;
      return {
        formula: diff === 0 ? `x = ${sq}²` : `x = ${sq}² + ${diff}`,
        note: "Một phép tính lũy thừa chốt hạ con số định mệnh!",
      };
    },
    () => {
      const b = 4 + (n % 6);
      const total = n + b * 2;
      return {
        formula: `x = ${total} − 2 × ${b}`,
        note: "Nhẩm nhanh phép tính cuối cùng — ai đang hồi hộp đây?",
      };
    },
    () => {
      const bin = n.toString(2);
      return {
        formula: `(${bin})₂ = (?)₁₀`,
        note: "Mật mã hệ nhị phân (Tin học THPT) — chuyển sang thập phân là ra ngay!",
      };
    },
  ];
  const idx = Math.floor(Math.random() * patterns.length);
  return patterns[idx]();
}

/**
 * Generates 5 progressive, diverse clues that gradually reveal `targetNumber` (1..totalStudents).
 */
export function generateMysteryClues(
  targetNumber: number,
  totalStudents: number
): { clues: MysteryClue[]; rangeMin: number; rangeMax: number } {
  const N = Math.max(1, totalStudents);
  const mid = Math.ceil(N / 2);

  // STEP 1: Broad Radar (Half of class + Even/Odd)
  const inFirstHalf = targetNumber <= mid;
  const step1Min = inFirstHalf ? 1 : mid + 1;
  const step1Max = inFirstHalf ? mid : N;
  const parityText = targetNumber % 2 === 0 ? "SỐ CHẴN" : "SỐ LẺ";

  const clue1: MysteryClue = {
    step: 1,
    category: "radar",
    badge: "Radar khoanh vùng",
    title: inFirstHalf
      ? `Nằm ở nửa ĐẦU danh sách lớp (1 → ${mid})`
      : `Nằm ở nửa SAU danh sách lớp (${mid + 1} → ${N})`,
    content: `Số thứ tự bí ẩn là một ${parityText} nằm trong khoảng từ ${step1Min} đến ${step1Max}. Các bạn ngoài vùng này tạm thở phào nhé!`,
    highlight: `${parityText} · [${step1Min} – ${step1Max}]`,
  };

  // STEP 2: Math properties (Prime/Composite, divisibility, digit sum)
  const mathParts: string[] = [];
  if (targetNumber === 1) {
    mathParts.push("là số tự nhiên nguyên dương nhỏ nhất");
  } else if (isPrime(targetNumber)) {
    mathParts.push("là một SỐ NGUYÊN TỐ (chỉ chia hết cho 1 và chính nó)");
  } else {
    const divisors: number[] = [];
    for (const d of [3, 4, 5, 6, 7, 8, 9, 10]) {
      if (targetNumber % d === 0) divisors.push(d);
    }
    if (divisors.length > 0) {
      mathParts.push(`chia hết cho ${divisors.slice(0, 3).join(", ")}`);
    } else {
      mathParts.push("là một HỢP SỐ");
    }
  }
  const root = Math.round(Math.sqrt(targetNumber));
  if (root * root === targetNumber && targetNumber > 1) {
    mathParts.push(`là số chính phương (${root}²)`);
  }
  const sumDigits = digitSum(targetNumber);
  mathParts.push(`có tổng các chữ số bằng ${sumDigits}`);

  const clue2: MysteryClue = {
    step: 2,
    category: "math",
    badge: "Mật mã Toán học",
    title: "Dấu vết số học",
    content: `Số cần tìm ${mathParts.join("; ")}.`,
    highlight: `Tổng chữ số = ${sumDigits}`,
  };

  // STEP 3: Holiday / Culture / History fact (if available) OR Chemistry / Narrower Radar
  const holidayFact = HOLIDAY_AND_CULTURE_FACTS[targetNumber];
  const chemElement = CHEMISTRY_ELEMENTS[targetNumber];

  let clue3: MysteryClue;
  if (holidayFact) {
    clue3 = {
      step: 3,
      category: holidayFact.category,
      badge: holidayFact.badge,
      title: holidayFact.title,
      content: holidayFact.content,
    };
  } else if (chemElement) {
    clue3 = {
      step: 3,
      category: "chemistry",
      badge: "Hóa học THPT",
      title: `Số hiệu nguyên tử Z của ${chemElement.name} (${chemElement.symbol})`,
      content: `Trong Bảng tuần hoàn, đây là vị trí của nguyên tố ${chemElement.name} — ${chemElement.fact}.`,
      highlight: `Nguyên tố ${chemElement.symbol}`,
    };
  } else {
    const narrowMin = Math.max(1, targetNumber - 3);
    const narrowMax = Math.min(N, targetNumber + 3);
    clue3 = {
      step: 3,
      category: "radar",
      badge: "Thu hẹp mục tiêu",
      title: `Siết chặt vòng vây (${narrowMin} → ${narrowMax})`,
      content: `Số thứ tự đang ở rất gần! Chỉ còn nằm gọn trong khoảng từ ${narrowMin} đến ${narrowMax}.`,
      highlight: `[${narrowMin} – ${narrowMax}]`,
    };
  }

  // STEP 4: Chemistry (if not used in step 3) OR Roman Numeral / Binary / Digit structure
  let clue4: MysteryClue;
  if (holidayFact && chemElement) {
    clue4 = {
      step: 4,
      category: "chemistry",
      badge: "Hóa học THPT",
      title: `Mật mã Bảng tuần hoàn: ${chemElement.symbol} (${chemElement.name})`,
      content: `Số thứ tự chính là số hiệu nguyên tử (Z) của nguyên tố ${chemElement.name} — ${chemElement.fact}!`,
      highlight: `Z(${chemElement.symbol}) = ?`,
    };
  } else {
    const roman = toRoman(targetNumber);
    const binary = targetNumber.toString(2);
    const tens = Math.floor(targetNumber / 10);
    const ones = targetNumber % 10;
    clue4 = {
      step: 4,
      category: "cipher",
      badge: "Ký hiệu cổ đại & Số học",
      title: `Số La Mã: ${roman}`,
      content:
        targetNumber >= 10
          ? `Trong hệ La Mã, con số này viết là ${roman} (chữ số hàng chục là ${tens}, hàng đơn vị là ${ones}; hệ nhị phân là ${binary}₂).`
          : `Trong hệ La Mã, con số này viết là ${roman} (một chữ số duy nhất, hệ nhị phân là ${binary}₂).`,
      highlight: `La Mã: ${roman}`,
    };
  }

  // STEP 5: Final Decisive Cipher Equation -> Unlocks exact targetNumber!
  const eq = buildFinalEquation(targetNumber);
  const clue5: MysteryClue = {
    step: 5,
    category: "cipher",
    badge: "Chốt hạ giải mã",
    title: `Giải mật mã cuối cùng: ${eq.formula}`,
    content: eq.note,
    highlight: eq.formula,
  };

  return {
    clues: [clue1, clue2, clue3, clue4, clue5],
    rangeMin: step1Min,
    rangeMax: step1Max,
  };
}
