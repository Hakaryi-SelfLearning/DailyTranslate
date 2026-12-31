import type { NavTab } from "./components/Layout/Navbar";

export interface RouteSeoMeta {
  path: string;
  title: string;
  description: string;
  robots?: string;
}

export const TAB_SEO_MAP: Record<NavTab, RouteSeoMeta> = {
  workspace: {
    path: "/luyen-dich",
    title: "DailyTranslate — Luyện Dịch Việt → Anh theo Chu Trình D2R",
    description:
      "Luyện dịch chủ động Việt → Anh mỗi ngày với đoạn văn ~150 từ, AI chẩn đoán lỗi theo chu trình Draft – Diagnose – Revise – Reflect.",
  },
  speaking: {
    path: "/luyen-noi",
    title: "Luyện Nói Tiếng Anh cùng AI | DailyTranslate",
    description:
      "Giao tiếp tiếng Anh trực tiếp với AI theo chủ đề, nhận đánh giá chi tiết về ngữ pháp, từ vựng và độ tự nhiên sau mỗi 3 câu nói.",
  },
  dictation: {
    path: "/nghe-chep",
    title: "Nghe Chép Chính Tả Tiếng Anh | DailyTranslate",
    description:
      "Nghe chép từng câu tiếng Anh rút từ bài dịch của bạn với tự lặp lại, tốc độ linh hoạt và gợi ý che sao từng từ.",
  },
  cloze: {
    path: "/cloze-sprint",
    title: "Cloze Sprint — Đục Lỗ Phản Xạ | DailyTranslate",
    description:
      "Luyện điền từ và collocation qua 3 kỹ năng Đọc, Nghe, Nói với giải nghĩa cả 4 đáp án nhiễu kiểu Clozemaster.",
  },
  shadowing: {
    path: "/shadowing",
    title: "Shadowing & Phản Xạ Nói Rảnh Tay | DailyTranslate",
    description:
      "Luyện nói nhại theo từng câu với chế độ Tập trung kiểm tra khớp từ và chế độ Rảnh tay khi di chuyển kiểu Glossika.",
  },
  translate: {
    path: "/dich-nhanh",
    title: "Dịch Nhanh Việt ↔ Anh & Giải Thích Từ Vựng | DailyTranslate",
    description:
      "Dịch nhanh đoạn văn Việt ↔ Anh tự nhiên, phân tích cấu trúc câu và giải thích từ vựng theo ngữ cảnh bằng AI.",
  },
  library: {
    path: "/kho-bai-hoc",
    title: "Kho Bài Học Luyện Dịch Tiếng Anh | DailyTranslate",
    description:
      "Khám phá và quản lý kho bài học luyện dịch tiếng Anh ~150 từ được trích xuất từ bài viết và nguồn RSS.",
  },
  flashcards: {
    path: "/the-nho",
    title: "Ôn Tập & Thẻ Nhớ Từ Vựng (Anki FSRS) | DailyTranslate",
    description:
      "Lưu trữ, phân nhóm theo chủ đề và ôn tập flashcard từ vựng rút ra từ bài luyện dịch, hỗ trợ đồng bộ Anki và Supabase.",
  },
  analytics: {
    path: "/thong-ke",
    title: "Thống Kê Tiến Độ Học Dịch | DailyTranslate",
    description:
      "Theo dõi chuỗi ngày học (streak), điểm số luyện dịch và nhóm lỗi ngữ pháp/từ vựng thường gặp.",
  },
  profile: {
    path: "/ho-so",
    title: "Hồ Sơ & Thành Tựu Học Tập | DailyTranslate",
    description:
      "Xem cấp độ, điểm XP, mục tiêu học tập và tủ huy hiệu thành tựu bạn đạt được trên DailyTranslate.",
  },
  settings: {
    path: "/cai-dat",
    title: "Cài Đặt | DailyTranslate",
    description: "Cấu hình khóa API Gemini, kết nối Supabase và AnkiConnect cho DailyTranslate.",
    robots: "noindex, nofollow",
  },
};

export const HOME_SEO: RouteSeoMeta = {
  path: "/",
  title: "DailyTranslate — Tự Học Tiếng Anh Qua Dịch (Việt → Anh) theo D2R",
  description:
    "Ứng dụng miễn phí giúp tự học tiếng Anh qua luyện dịch chủ động Việt → Anh theo chu trình D2R (Draft – Diagnose – Revise – Reflect), chẩn đoán lỗi bằng AI, lưu flashcard và đồng bộ Anki.",
};

const PATH_TO_TAB: Record<string, NavTab> = {
  "/": "workspace",
  "/luyen-dich": "workspace",
  "/luyen-noi": "speaking",
  "/nghe-chep": "dictation",
  "/cloze-sprint": "cloze",
  "/shadowing": "shadowing",
  "/dich-nhanh": "translate",
  "/kho-bai-hoc": "library",
  "/the-nho": "flashcards",
  "/thong-ke": "analytics",
  "/ho-so": "profile",
  "/cai-dat": "settings",
};

export function tabFromPathname(pathname: string): NavTab {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return PATH_TO_TAB[normalized] ?? "workspace";
}

export function parseLessonSlugFromPathname(pathname: string): string | null {
  const match = pathname.match(/^\/bai-hoc\/([^/]+)\/?$/);
  return match ? decodeURIComponent(match[1]) : null;
}

const LESSON_LDJSON_ID = "dt-lesson-ldjson";

function removeLessonLdJson(): void {
  const existing = document.getElementById(LESSON_LDJSON_ID);
  if (existing) existing.remove();
}

function setMeta(selector: string, attr: "name" | "property", key: string, content: string): void {
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function setCanonical(url: string): void {
  let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalLink) {
    canonicalLink = document.createElement("link");
    canonicalLink.setAttribute("rel", "canonical");
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.setAttribute("href", url);
}

export function applyRouteSeo(tab: NavTab, currentPathname?: string): void {
  const normalizedPath = (currentPathname ?? "").replace(/\/+$/, "") || "/";
  const isHome = normalizedPath === "/" || normalizedPath === "/gioi-thieu";
  const meta = isHome ? HOME_SEO : TAB_SEO_MAP[tab];

  document.title = meta.title;
  removeLessonLdJson();

  setMeta('meta[name="description"]', "name", "description", meta.description);
  setMeta('meta[name="robots"]', "name", "robots", meta.robots ?? "index, follow");
  setMeta('meta[property="og:type"]', "property", "og:type", "website");
  setMeta('meta[property="og:title"]', "property", "og:title", meta.title);
  setMeta('meta[property="og:description"]', "property", "og:description", meta.description);
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", meta.title);
  setMeta('meta[name="twitter:description"]', "name", "twitter:description", meta.description);

  const canonicalUrl = `${window.location.origin}${meta.path}`;
  setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
  setCanonical(canonicalUrl);
}

export function applyLessonSeo(lesson: {
  title: string;
  slug: string;
  excerpt: string;
  topic_domain: string;
  word_count: number;
  created_at?: string;
}): void {
  const pageTitle = `${lesson.title} — Bài luyện dịch tiếng Anh | DailyTranslate`;
  const description =
    lesson.excerpt ||
    `Luyện dịch đoạn văn ~${lesson.word_count} từ chủ đề ${lesson.topic_domain} theo phương pháp D2R cùng DailyTranslate.`;
  const canonicalUrl = `${window.location.origin}/bai-hoc/${lesson.slug}`;

  document.title = pageTitle;
  setMeta('meta[name="description"]', "name", "description", description);
  setMeta('meta[name="robots"]', "name", "robots", "index, follow");
  setMeta('meta[property="og:type"]', "property", "og:type", "article");
  setMeta('meta[property="og:title"]', "property", "og:title", pageTitle);
  setMeta('meta[property="og:description"]', "property", "og:description", description);
  setMeta('meta[property="og:url"]', "property", "og:url", canonicalUrl);
  setMeta('meta[name="twitter:title"]', "name", "twitter:title", pageTitle);
  setMeta('meta[name="twitter:description"]', "name", "twitter:description", description);
  setCanonical(canonicalUrl);

  removeLessonLdJson();
  const ldScript = document.createElement("script");
  ldScript.id = LESSON_LDJSON_ID;
  ldScript.type = "application/ld+json";
  ldScript.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: lesson.title,
    description,
    inLanguage: "vi",
    url: canonicalUrl,
    educationalUse: "Practice",
    learningResourceType: "Translation exercise",
    about: lesson.topic_domain,
    datePublished: lesson.created_at || undefined,
    provider: {
      "@type": "Organization",
      name: "DailyTranslate",
      url: window.location.origin,
    },
  });
  document.head.appendChild(ldScript);
}
