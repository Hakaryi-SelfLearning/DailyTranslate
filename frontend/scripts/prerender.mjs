import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "..", "dist");
const SITE_URL = (process.env.SITE_URL || "https://dailytranslate.haxuankhang194.workers.dev")
  .trim()
  .replace(/\/+$/, "");

const ROUTES = [
  {
    route: "/luyen-dich",
    title: "DailyTranslate — Luyện Dịch Việt → Anh theo Chu Trình D2R",
    description:
      "Luyện dịch chủ động Việt → Anh mỗi ngày với đoạn văn ~150 từ, AI chẩn đoán lỗi theo chu trình Draft – Diagnose – Revise – Reflect.",
    heading: "Luyện Dịch Việt → Anh theo Chu Trình D2R",
    body: "Tự dịch đoạn văn ngắn ~150 từ (Draft), nhận phân tích lỗi Accuracy & Fluency từ AI (Diagnose), chỉnh sửa bản dịch (Revise) và rút kinh nghiệm (Reflect).",
  },
  {
    route: "/luyen-noi",
    title: "Luyện Nói Tiếng Anh cùng AI | DailyTranslate",
    description:
      "Giao tiếp tiếng Anh trực tiếp với AI theo chủ đề, nhận đánh giá chi tiết về ngữ pháp, từ vựng và độ tự nhiên sau mỗi 3 câu nói.",
    heading: "Luyện Nói Tiếng Anh cùng AI",
    body: "Thực hành nói tiếng Anh cùng bé Robot AI với nhận diện giọng nói miễn phí trên trình duyệt, nhận chấm điểm chi tiết và gợi ý câu tự nhiên sau mỗi 3 lượt nói.",
  },
  {
    route: "/nghe-chep",
    title: "Nghe Chép Chính Tả Tiếng Anh | DailyTranslate",
    description:
      "Nghe chép từng câu tiếng Anh rút từ bài dịch của bạn với tự lặp lại, tốc độ linh hoạt và gợi ý che sao từng từ.",
    heading: "Nghe Chép Chính Tả Tiếng Anh",
    body: "Luyện nghe và gõ lại từng câu tiếng Anh rút ra từ chính các bài dịch D2R đã hoàn thành, kèm chế độ tự lặp lại và gợi ý che sao từng từ.",
  },
  {
    route: "/cloze-sprint",
    title: "Cloze Sprint — Đục Lỗ Phản Xạ | DailyTranslate",
    description:
      "Luyện điền từ và collocation qua 3 kỹ năng Đọc, Nghe, Nói với giải nghĩa cả 4 đáp án nhiễu kiểu Clozemaster.",
    heading: "Cloze Sprint — Đục Lỗ Phản Xạ",
    body: "Kiểm tra nhanh collocation và từ vựng từ kho thẻ nhớ qua 3 chế độ Đọc, Nghe và Nói với giải thích đối chiếu cả 4 đáp án.",
  },
  {
    route: "/shadowing",
    title: "Shadowing & Phản Xạ Nói Rảnh Tay | DailyTranslate",
    description:
      "Luyện nói nhại theo từng câu với chế độ Tập trung kiểm tra khớp từ và chế độ Rảnh tay khi di chuyển kiểu Glossika.",
    heading: "Shadowing & Phản Xạ Nói Rảnh Tay",
    body: "Chuyển hóa câu dịch viết thành phản xạ nói tự động qua chế độ Tập trung (kiểm tra khớp từ) và chế độ Rảnh tay (Việt → nghỉ nói → Anh).",
  },
  {
    route: "/dich-nhanh",
    title: "Dịch Nhanh Việt ↔ Anh & Giải Thích Từ Vựng | DailyTranslate",
    description:
      "Dịch nhanh đoạn văn Việt ↔ Anh tự nhiên, phân tích cấu trúc câu và giải thích từ vựng theo ngữ cảnh bằng AI.",
    heading: "Dịch Nhanh Việt ↔ Anh & Giải Thích Từ Vựng",
    body: "Chuyển ngữ tức thì hai chiều Việt ↔ Anh kèm phân tích sắc thái, collocation và cấu trúc ngữ pháp theo ngữ cảnh.",
  },
  {
    route: "/kho-bai-hoc",
    title: "Kho Bài Học Luyện Dịch Tiếng Anh | DailyTranslate",
    description:
      "Khám phá và quản lý kho bài học luyện dịch tiếng Anh ~150 từ được trích xuất từ bài viết và nguồn RSS.",
    heading: "Kho Bài Học Luyện Dịch Tiếng Anh",
    body: "Tổng hợp các bài luyện dịch ngắn ~150 từ theo nhiều chủ đề đời sống, xã hội và công nghệ, hỗ trợ nhập bài tự động qua RSS.",
  },
  {
    route: "/the-nho",
    title: "Ôn Tập & Thẻ Nhớ Từ Vựng (Anki FSRS) | DailyTranslate",
    description:
      "Lưu trữ, phân nhóm theo chủ đề và ôn tập flashcard từ vựng rút ra từ bài luyện dịch, hỗ trợ đồng bộ Anki và Supabase.",
    heading: "Ôn Tập & Thẻ Nhớ Từ Vựng (Anki FSRS)",
    body: "Lưu cụm từ đắt giá ngay sau mỗi bài dịch, gom nhóm theo chủ đề và đồng bộ sang Anki (FSRS) hoặc Supabase.",
  },
  {
    route: "/thong-ke",
    title: "Thống Kê Tiến Độ Học Dịch | DailyTranslate",
    description:
      "Theo dõi chuỗi ngày học (streak), điểm số luyện dịch và nhóm lỗi ngữ pháp/từ vựng thường gặp.",
    heading: "Thống Kê Tiến Độ Học Dịch",
    body: "Xem lịch chuỗi ngày học, xu hướng điểm Accuracy/Fluency và các lỗi cần ưu tiên cải thiện.",
  },
  {
    route: "/ho-so",
    title: "Hồ Sơ & Thành Tựu Học Tập | DailyTranslate",
    description:
      "Xem cấp độ, điểm XP, mục tiêu học tập và tủ huy hiệu thành tựu bạn đạt được trên DailyTranslate.",
    heading: "Hồ Sơ & Thành Tựu Học Tập",
    body: "Theo dõi cấp độ, điểm XP, mục tiêu CEFR và bộ sưu tập huy hiệu thành tựu khi hoàn thành các mốc luyện dịch.",
  },
];

function escapeAttr(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function replaceMeta(html, pattern, replacement) {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

const templatePath = path.join(DIST_DIR, "index.html");
if (!fs.existsSync(templatePath)) {
  console.error(`[prerender] Missing ${templatePath}. Run vite build first.`);
  process.exit(1);
}

const template = fs.readFileSync(templatePath, "utf8");

for (const item of ROUTES) {
  const canonical = `${SITE_URL}${item.route}`;
  const t = escapeAttr(item.title);
  const d = escapeAttr(item.description);

  let html = template;
  html = replaceMeta(html, /<title>[\s\S]*?<\/title>/i, `<title>${t}</title>`);
  html = replaceMeta(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${d}" />`
  );
  html = replaceMeta(
    html,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeAttr(canonical)}" />`
  );
  html = replaceMeta(
    html,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${t}" />`
  );
  html = replaceMeta(
    html,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${d}" />`
  );
  html = replaceMeta(
    html,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeAttr(canonical)}" />`
  );
  html = replaceMeta(
    html,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${t}" />`
  );
  html = replaceMeta(
    html,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${d}" />`
  );
  html = replaceMeta(
    html,
    /<noscript>[\s\S]*?<\/noscript>/i,
    `<noscript><main style="max-width:720px;margin:2rem auto;padding:1rem;font-family:sans-serif;line-height:1.6;"><h1>${escapeAttr(
      item.heading
    )}</h1><p>${escapeAttr(
      item.body
    )}</p><p>Vui lòng bật JavaScript để sử dụng đầy đủ tính năng của DailyTranslate.</p></main></noscript>`
  );

  const outDir = path.join(DIST_DIR, item.route.replace(/^\/+/, ""));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "index.html"), html, "utf8");
  console.log(`[prerender] Generated ${item.route}/index.html`);
}
