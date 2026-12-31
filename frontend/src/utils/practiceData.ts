import type { Flashcard, Lesson } from "../types";

export interface PracticeSentence {
  id: string;
  lessonId: number | null;
  lessonTitle: string;
  vi: string;
  en: string;
  source: "attempt" | "hint" | "sample";
}

export interface ClozeOption {
  term: string;
  meaningVi: string;
}

export interface ClozeQuestion {
  id: string;
  sentenceEn: string;
  blankedEn: string;
  answer: string;
  meaningVi: string;
  pos?: string;
  lessonTitle: string;
  distractors: ClozeOption[];
}

export interface DictationWordResult {
  word: string;
  status: "correct" | "revealed" | "masked";
}

export interface DictationEvaluation {
  isExact: boolean;
  matchedWords: number;
  totalWords: number;
  accuracyPct: number;
  maskedHint: string;
  wordResults: DictationWordResult[];
  nextRevealIndex: number | null;
}

export interface SpokenWordMatch {
  word: string;
  matched: boolean;
}

export interface SpokenComparison {
  accuracyPct: number;
  matchedCount: number;
  totalCount: number;
  words: SpokenWordMatch[];
}

const SAMPLE_PRACTICE_SENTENCES: Array<{ vi: string; en: string }> = [
  {
    vi: "Sáng nay tôi thử rời nhà sớm hơn mười lăm phút để đi bộ qua con hẻm nhỏ yên tĩnh.",
    en: "This morning, I tried leaving home fifteen minutes earlier to walk through a quiet side alley.",
  },
  {
    vi: "Thay vì cứ chen chúc trên đường lớn, tôi chọn lối đi vòng để đầu óc nhẹ nhàng hơn.",
    en: "Instead of squeezing through heavy main-road traffic, I took a detour to clear my mind.",
  },
  {
    vi: "Mùi cà phê mới rang khiến tôi dừng lại mua một ly mang đi rồi tiếp tục tản bộ.",
    en: "The aroma of freshly roasted coffee made me stop for a cup to go before continuing my stroll.",
  },
  {
    vi: "Dù lịch trình bận rộn, tôi vẫn cố gắng dành thời gian ăn tối cùng gia đình mỗi ngày.",
    en: "Despite my packed schedule, I still try to carve out time for dinner with my family every day.",
  },
  {
    vi: "Càng lướt mạng xã hội lâu, tôi càng cảm thấy bồn chồn và tự nghi ngờ bản thân mình.",
    en: "The longer I scrolled through social media, the more restless I felt and the more I doubted myself.",
  },
  {
    vi: "Sau cuộc trò chuyện với anh chị đi trước, tôi nhận ra mỗi người đều có nhịp độ riêng.",
    en: "After chatting with older mentors, I came to realize that everyone moves at their own pace.",
  },
  {
    vi: "Những bức ảnh lung linh trên mạng chỉ là phần nổi đẹp nhất, chẳng ai đăng áp lực phía sau.",
    en: "Those glossy photos online are just a highlight reel; nobody posts the pressure behind the scenes.",
  },
  {
    vi: "Mỗi tuần tôi tập ghi nhận những tiến bộ nhỏ của chính mình thay vì nhìn sang người khác.",
    en: "Each week, I try to notice my own small wins instead of constantly comparing myself to others.",
  },
  {
    vi: "Sống chậm lại không phải là lười biếng mà là biết từ chối những cuộc hẹn không cần thiết.",
    en: "Slowing down isn't about being lazy; it's about knowing how to turn down unnecessary catch-ups.",
  },
  {
    vi: "Chỉ cần kiên trì luyện mười lăm phút mỗi sáng, phản xạ tiếng Anh sẽ tiến bộ rõ rệt.",
    en: "Just by practicing steadily for fifteen minutes each morning, your English reflexes will noticeably improve.",
  },
];

const SAMPLE_CLOZE_BANK: Array<{
  sentenceEn: string;
  answer: string;
  meaningVi: string;
  pos: string;
}> = [
  {
    sentenceEn: "Try to carve out time for quiet reflection every evening.",
    answer: "carve out time",
    meaningVi: "chủ động sắp xếp / dành thời gian",
    pos: "cụm động từ",
  },
  {
    sentenceEn: "After moving abroad, I came to realize how much family means to me.",
    answer: "came to realize",
    meaningVi: "dần nhận ra / ngộ ra",
    pos: "cụm động từ",
  },
  {
    sentenceEn: "She politely turned down the invitation because of a packed schedule.",
    answer: "turned down",
    meaningVi: "từ chối một lời mời hoặc đề nghị",
    pos: "cụm động từ",
  },
  {
    sentenceEn: "Everyone moves at their own pace, so don't rush your journey.",
    answer: "at their own pace",
    meaningVi: "theo nhịp độ riêng của mỗi người",
    pos: "thành ngữ",
  },
  {
    sentenceEn: "Taking a short walk helps me clear my mind after work.",
    answer: "clear my mind",
    meaningVi: "làm đầu óc thư thái, thông thoáng",
    pos: "collocation",
  },
  {
    sentenceEn: "I prefer to take a detour instead of getting stuck in traffic.",
    answer: "take a detour",
    meaningVi: "đi đường vòng để tránh kẹt xe",
    pos: "collocation",
  },
  {
    sentenceEn: "He felt completely drained after working twelve hours straight.",
    answer: "completely drained",
    meaningVi: "kiệt sức hoàn toàn",
    pos: "collocation",
  },
  {
    sentenceEn: "Those photos only show a curated highlight reel of her life.",
    answer: "highlight reel",
    meaningVi: "những khoảnh khắc đẹp nhất được chọn lọc",
    pos: "cụm danh từ",
  },
  {
    sentenceEn: "We should take into account the weather before planning the trip.",
    answer: "take into account",
    meaningVi: "cân nhắc, tính đến yếu tố nào đó",
    pos: "collocation",
  },
  {
    sentenceEn: "I grabbed a cup of coffee to go on my way to the office.",
    answer: "coffee to go",
    meaningVi: "cà phê mua mang đi",
    pos: "cụm danh từ",
  },
  {
    sentenceEn: "Reading aloud every day helps you pick up natural collocations faster.",
    answer: "pick up",
    meaningVi: "tiếp thu, học tự nhiên qua thực hành",
    pos: "cụm động từ",
  },
  {
    sentenceEn: "Don't compare your beginning to someone else's behind the scenes.",
    answer: "behind the scenes",
    meaningVi: "phía sau hậu trường, mặt ít ai thấy",
    pos: "thành ngữ",
  },
];

function splitSentences(text: string): string[] {
  return (text || "")
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);
}

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, "");
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function isUsableEnglish(text: string): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed || trimmed.length < 10) return false;
  if (trimmed.startsWith("[Chế độ Offline]")) return false;
  return /[a-zA-Z]/.test(trimmed);
}

/**
 * Extract aligned Vietnamese-English sentence pairs from completed Round 2 attempts,
 * falling back to vocab hint examples and a curated built-in sample bank.
 */
export function extractPracticeSentences(lessons: Lesson[]): PracticeSentence[] {
  const results: PracticeSentence[] = [];
  const seenEn = new Set<string>();

  const pushUnique = (item: PracticeSentence) => {
    const key = item.en.trim().toLowerCase().replace(/\s+/g, " ");
    if (!key || seenEn.has(key)) return;
    seenEn.add(key);
    results.push(item);
  };

  for (const lesson of lessons) {
    const r2Attempts = (lesson.attempts || []).filter((a) => a.round === 2);
    let addedForLesson = 0;
    for (const att of [...r2Attempts].reverse()) {
      if (addedForLesson >= 12) break;
      const enBlock = (att.native_polish || att.reference_translation || "").trim();
      if (!isUsableEnglish(enBlock)) continue;

      const targetVi = (att.target_sentence || "").trim();
      if (targetVi) {
        pushUnique({
          id: `att-${lesson.id}-${att.id}`,
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          vi: targetVi,
          en: enBlock,
          source: "attempt",
        });
        addedForLesson++;
        continue;
      }

      const viSents = splitSentences(lesson.raw_text);
      const enSents = splitSentences(enBlock);
      if (viSents.length > 0 && enSents.length > 0) {
        const pairCount = Math.min(viSents.length, enSents.length, 12 - addedForLesson);
        for (let i = 0; i < pairCount; i++) {
          if (!isUsableEnglish(enSents[i])) continue;
          pushUnique({
            id: `att-${lesson.id}-${att.id}-${i}`,
            lessonId: lesson.id,
            lessonTitle: lesson.title,
            vi: viSents[i],
            en: enSents[i],
            source: "attempt",
          });
          addedForLesson++;
        }
      }
    }
  }

  for (const lesson of lessons) {
    for (let i = 0; i < (lesson.vocab_hints || []).length; i++) {
      const vh = lesson.vocab_hints[i];
      if (!vh.example_en || !isUsableEnglish(vh.example_en)) continue;
      const vi = `${vh.vi_phrase}${vh.en_suggestion ? ` (${vh.pos || "gợi ý"})` : ""}`;
      pushUnique({
        id: `hint-${lesson.id}-${i}`,
        lessonId: lesson.id,
        lessonTitle: lesson.title,
        vi,
        en: vh.example_en.trim(),
        source: "hint",
      });
    }
  }

  if (results.length < 6) {
    SAMPLE_PRACTICE_SENTENCES.forEach((s, idx) => {
      pushUnique({
        id: `sample-${idx}`,
        lessonId: null,
        lessonTitle: "Bộ câu giao tiếp mẫu",
        vi: s.vi,
        en: s.en,
        source: "sample",
      });
    });
  }

  return results;
}

/**
 * Build Cloze Sprint questions from user flashcards, lesson vocab hints,
 * and a built-in everyday collocation bank with 3 contrast distractors each.
 */
export function buildClozeQuestions(flashcards: Flashcard[], lessons: Lesson[]): ClozeQuestion[] {
  const rawItems: Array<{
    id: string;
    sentenceEn: string;
    blankedEn: string;
    answer: string;
    meaningVi: string;
    pos?: string;
    lessonTitle: string;
  }> = [];
  const seenAnswers = new Set<string>();

  const candidateSentences: string[] = [];
  for (const lesson of lessons) {
    for (const att of lesson.attempts || []) {
      if (att.round === 2) {
        if (isUsableEnglish(att.native_polish || "")) {
          candidateSentences.push(...splitSentences(att.native_polish || ""));
        }
        if (isUsableEnglish(att.reference_translation || "")) {
          candidateSentences.push(...splitSentences(att.reference_translation || ""));
        }
      }
    }
    for (const vh of lesson.vocab_hints || []) {
      if (vh.example_en && isUsableEnglish(vh.example_en)) {
        candidateSentences.push(vh.example_en.trim());
      }
    }
  }

  const tryBlankSentence = (sentence: string, phrase: string): { answer: string; blanked: string } | null => {
    const cleanPhrase = phrase.split("/")[0].trim();
    if (cleanPhrase.length < 2 || cleanPhrase.length > 48) return null;
    const re = new RegExp(`(?<![A-Za-z])${escapeRegExp(cleanPhrase)}(?![A-Za-z])`, "i");
    const match = sentence.match(re);
    if (!match) return null;
    return {
      answer: match[0],
      blanked: sentence.replace(re, "____"),
    };
  };

  for (const card of flashcards) {
    const term = (card.back_en || "").split("/")[0].trim();
    const key = term.toLowerCase();
    if (!term || seenAnswers.has(key)) continue;

    let hit: { sentence: string; answer: string; blanked: string } | null = null;
    if (card.note) {
      for (const s of splitSentences(card.note)) {
        const res = tryBlankSentence(s, term);
        if (res && isUsableEnglish(s)) {
          hit = { sentence: s, ...res };
          break;
        }
      }
    }
    if (!hit) {
      for (const s of candidateSentences) {
        const res = tryBlankSentence(s, term);
        if (res) {
          hit = { sentence: s, ...res };
          break;
        }
      }
    }
    if (hit) {
      seenAnswers.add(key);
      rawItems.push({
        id: `fc-${card.id}`,
        sentenceEn: hit.sentence,
        blankedEn: hit.blanked,
        answer: hit.answer,
        meaningVi: card.front_vi,
        pos: card.pos,
        lessonTitle: card.lesson_title || "Kho thẻ cá nhân",
      });
    }
  }

  for (const lesson of lessons) {
    for (let i = 0; i < (lesson.vocab_hints || []).length; i++) {
      const vh = lesson.vocab_hints[i];
      if (!vh.example_en || !vh.en_suggestion) continue;
      const key = vh.en_suggestion.split("/")[0].trim().toLowerCase();
      if (!key || seenAnswers.has(key)) continue;
      const res = tryBlankSentence(vh.example_en.trim(), vh.en_suggestion);
      if (res) {
        seenAnswers.add(key);
        rawItems.push({
          id: `vh-${lesson.id}-${i}`,
          sentenceEn: vh.example_en.trim(),
          blankedEn: res.blanked,
          answer: res.answer,
          meaningVi: vh.vi_phrase,
          pos: vh.pos,
          lessonTitle: lesson.title,
        });
      }
    }
  }

  if (rawItems.length < 8) {
    SAMPLE_CLOZE_BANK.forEach((sample, idx) => {
      const key = sample.answer.toLowerCase();
      if (seenAnswers.has(key)) return;
      const res = tryBlankSentence(sample.sentenceEn, sample.answer);
      if (!res) return;
      seenAnswers.add(key);
      rawItems.push({
        id: `sample-cloze-${idx}`,
        sentenceEn: sample.sentenceEn,
        blankedEn: res.blanked,
        answer: res.answer,
        meaningVi: sample.meaningVi,
        pos: sample.pos,
        lessonTitle: "Bộ câu Collocation mẫu",
      });
    });
  }

  const allOptions: ClozeOption[] = rawItems.map((it) => ({
    term: it.answer,
    meaningVi: it.meaningVi,
  }));
  for (const sample of SAMPLE_CLOZE_BANK) {
    if (!allOptions.some((o) => o.term.toLowerCase() === sample.answer.toLowerCase())) {
      allOptions.push({ term: sample.answer, meaningVi: sample.meaningVi });
    }
  }

  return rawItems.map((it) => {
    const pool = allOptions.filter(
      (o) => o.term.toLowerCase() !== it.answer.toLowerCase()
    );
    const offset = hashSeed(it.id) % Math.max(1, pool.length);
    const distractors: ClozeOption[] = [];
    for (let k = 0; k < pool.length && distractors.length < 3; k++) {
      const candidate = pool[(offset + k * 3) % pool.length];
      if (!distractors.some((d) => d.term.toLowerCase() === candidate.term.toLowerCase())) {
        distractors.push(candidate);
      }
    }
    return {
      ...it,
      distractors,
    };
  });
}

/**
 * DailyDictation-style progressive masked hint evaluator.
 * Matches typed words against target words in order, reveals up to `revealCount` missed words,
 * and masks the remaining missed words with asterisks.
 */
export function evaluateDictationAttempt(
  targetEn: string,
  userInput: string,
  extraRevealCount = 0
): DictationEvaluation {
  const targetWords = (targetEn || "").trim().split(/\s+/).filter(Boolean);
  const inputTokens = (userInput || "")
    .trim()
    .split(/\s+/)
    .map(normalizeToken)
    .filter(Boolean);

  if (targetWords.length === 0) {
    return {
      isExact: true,
      matchedWords: 0,
      totalWords: 0,
      accuracyPct: 100,
      maskedHint: "",
      wordResults: [],
      nextRevealIndex: null,
    };
  }

  // Greedy forward alignment so a missing word doesn't cascade-fail the entire tail
  const matched = new Array<boolean>(targetWords.length).fill(false);
  let cursor = 0;
  for (let i = 0; i < targetWords.length; i++) {
    const normTarget = normalizeToken(targetWords[i]);
    if (!normTarget) {
      matched[i] = true;
      continue;
    }
    for (let j = cursor; j < Math.min(inputTokens.length, cursor + 3); j++) {
      if (inputTokens[j] === normTarget) {
        matched[i] = true;
        cursor = j + 1;
        break;
      }
    }
  }

  let matchedWords = matched.filter(Boolean).length;
  const isExact = matchedWords === targetWords.length && inputTokens.length > 0;
  let revealsLeft = isExact ? 0 : Math.max(1, extraRevealCount + 1);
  let nextRevealIndex: number | null = null;

  const wordResults: DictationWordResult[] = targetWords.map((word, idx) => {
    if (matched[idx]) {
      return { word, status: "correct" };
    }
    if (revealsLeft > 0) {
      revealsLeft--;
      nextRevealIndex = idx;
      return { word, status: "revealed" };
    }
    return { word, status: "masked" };
  });

  const maskedHint = wordResults
    .map((wr) => (wr.status === "masked" ? "*".repeat(Math.max(3, Math.min(8, wr.word.length))) : wr.word))
    .join(" ");

  return {
    isExact,
    matchedWords,
    totalWords: targetWords.length,
    accuracyPct: Math.round((matchedWords / targetWords.length) * 100),
    maskedHint,
    wordResults,
    nextRevealIndex,
  };
}

/**
 * Compare a Web Speech API transcript against a target English sentence for Shadowing feedback.
 */
export function compareSpokenSentence(
  targetEn: string,
  spokenTranscript: string
): SpokenComparison {
  const targetWords = (targetEn || "").trim().split(/\s+/).filter(Boolean);
  const spokenSet = new Set(
    (spokenTranscript || "")
      .trim()
      .split(/\s+/)
      .map(normalizeToken)
      .filter(Boolean)
  );

  if (targetWords.length === 0) {
    return { accuracyPct: 0, matchedCount: 0, totalCount: 0, words: [] };
  }

  const words: SpokenWordMatch[] = targetWords.map((w) => {
    const norm = normalizeToken(w);
    return {
      word: w,
      matched: !norm || spokenSet.has(norm),
    };
  });

  const matchedCount = words.filter((w) => w.matched).length;
  return {
    accuracyPct: Math.round((matchedCount / words.length) * 100),
    matchedCount,
    totalCount: words.length,
    words,
  };
}
