import { useEffect, useState } from "react";
import { api } from "../api/client";
import { applyLessonSeo } from "../seo";
import type { PublicLessonDetail } from "../types";

interface PublicLessonPageProps {
  slug: string;
  onPracticeLesson: (lessonId: number) => void;
  onBackToLibrary: () => void;
}

export function PublicLessonPage({
  slug,
  onPracticeLesson,
  onBackToLibrary,
}: PublicLessonPageProps) {
  const [lesson, setLesson] = useState<PublicLessonDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getPublicLesson(slug)
      .then((data) => {
        if (cancelled) return;
        setLesson(data);
        applyLessonSeo(data);
      })
      .catch((err) => {
        if (cancelled) return;
        setLesson(null);
        setError(err instanceof Error ? err.message : "Không tìm thấy bài học.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <article className="rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container/70 dark:bg-dark-surface-container/70 p-8 text-center">
        <p className="text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Đang tải bài học…
        </p>
      </article>
    );
  }

  if (error || !lesson) {
    return (
      <article className="rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container/70 dark:bg-dark-surface-container/70 p-8 text-center flex flex-col items-center gap-4">
        <h1 className="text-headline-sm font-heading font-bold">
          Không tìm thấy bài học công khai
        </h1>
        <p className="text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {error || "Bài học này có thể đã bị xóa hoặc ở chế độ riêng tư."}
        </p>
        <button
          type="button"
          onClick={onBackToLibrary}
          className="px-5 py-2.5 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label font-semibold"
        >
          Quay lại Kho Bài Học
        </button>
      </article>
    );
  }

  return (
    <article className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-label-md text-light-on-surface-variant dark:text-dark-on-surface-variant flex flex-wrap items-center gap-2">
        <button type="button" onClick={onBackToLibrary} className="hover:underline">
          Kho Bài Học
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-light-on-surface dark:text-dark-on-surface font-medium truncate">
          {lesson.title}
        </span>
      </nav>

      <header className="rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container/80 dark:bg-dark-surface-container/80 p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2 text-label-md">
          <span className="px-3 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-semibold">
            {lesson.topic_domain}
          </span>
          <span className="px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high">
            {lesson.word_count} từ
          </span>
          <span className="px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high">
            Nguồn: {lesson.source_name}
          </span>
        </div>

        <h1 className="font-heading text-headline-md sm:text-headline-lg font-bold tracking-tight">
          {lesson.title}
        </h1>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => onPracticeLesson(lesson.id)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label font-semibold hover:opacity-95 transition"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              edit_note
            </span>
            Luyện dịch bài này theo D2R
          </button>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant font-label font-semibold hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high transition"
          >
            Xem kho bài học
          </button>
        </div>
      </header>

      <section
        aria-label="Đoạn văn gốc tiếng Việt"
        className="rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container/80 dark:bg-dark-surface-container/80 p-6"
      >
        <h2 className="font-heading text-title-lg font-bold mb-3">Đoạn văn luyện dịch</h2>
        <div className="text-body-lg leading-relaxed whitespace-pre-line">
          {lesson.raw_text}
        </div>
      </section>

      {lesson.vocab_hints.length > 0 && (
        <section
          aria-label="Gợi ý từ vựng"
          className="rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container/80 dark:bg-dark-surface-container/80 p-6"
        >
          <h2 className="font-heading text-title-lg font-bold mb-4">Gợi ý từ vựng & cụm từ</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {lesson.vocab_hints.map((hint, idx) => (
              <div
                key={`${hint.vi_phrase}-${idx}`}
                className="rounded-xl border border-light-outline-variant/40 dark:border-dark-outline-variant/40 bg-light-surface/60 dark:bg-dark-surface/60 p-4"
              >
                <div className="font-semibold text-body-md">{hint.vi_phrase}</div>
                <div className="text-light-primary dark:text-dark-primary font-medium text-body-md mt-0.5">
                  {hint.en_suggestion}
                </div>
                {hint.collocation_note && (
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                    {hint.collocation_note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {lesson.grammar_hints.length > 0 && (
        <section
          aria-label="Gợi ý ngữ pháp"
          className="rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container/80 dark:bg-dark-surface-container/80 p-6"
        >
          <h2 className="font-heading text-title-lg font-bold mb-4">Cấu trúc ngữ pháp gợi ý</h2>
          <div className="flex flex-col gap-3">
            {lesson.grammar_hints.map((hint, idx) => (
              <div
                key={`${hint.grammar_point}-${idx}`}
                className="rounded-xl border border-light-outline-variant/40 dark:border-dark-outline-variant/40 bg-light-surface/60 dark:bg-dark-surface/60 p-4"
              >
                <div className="font-semibold text-body-md">{hint.grammar_point}</div>
                <div className="font-mono text-label-lg text-light-primary dark:text-dark-primary mt-1">
                  {hint.structure_frame}
                </div>
                {hint.usage_tip && (
                  <p className="text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                    {hint.usage_tip}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
