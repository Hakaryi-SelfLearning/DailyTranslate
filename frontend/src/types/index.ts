export interface TopicAndTone {
  domain: string;
  register: "casual" | "journalistic" | "reflective" | string;
}

export interface VocabHint {
  vi_phrase: string;
  en_suggestion: string;
  pos: string;
  cefr_sense: string;
  collocation_note: string;
  example_en: string;
}

export interface GrammarHint {
  vi_trigger_sentence: string;
  structure_frame: string;
  grammar_point: string;
  usage_tip: string;
}

export interface MqmError {
  span_error: string;
  category: "Accuracy" | "Fluency/Style" | string;
  severity: "Major" | "Minor" | string;
  hint_to_fix: string;
}

export interface ScoreSummary {
  accuracy_score?: number;
  fluency_score?: number;
  major_count?: number;
  minor_count?: number;
  summary?: string;
  encouragement?: string;
}

export interface Attempt {
  id: number;
  round: 1 | 2;
  user_translation: string;
  mqm_errors: MqmError[];
  score_summary: ScoreSummary;
  native_polish?: string;
  reference_translation?: string;
  target_sentence?: string;
  created_at: string;
}

export interface Lesson {
  id: number;
  article_id: number;
  title: string;
  base_title?: string;
  part_number?: number | null;
  cover_key?: string;
  cover_url?: string | null;
  source_name: string;
  source_url: string;
  author: string;
  raw_text: string;
  word_count: number;
  topic_domain: string;
  topic_register: string;
  vocab_hints: VocabHint[];
  grammar_hints: GrammarHint[];
  status: "new" | "drafting" | "completed" | string;
  created_at: string;
  attempts: Attempt[];
}

export interface PublicLessonSummary {
  id: number;
  slug: string;
  title: string;
  source_name: string;
  topic_domain: string;
  topic_register: string;
  word_count: number;
  excerpt: string;
  cover_url?: string | null;
  created_at: string;
}

export interface PublicLessonDetail extends PublicLessonSummary {
  source_url: string;
  author: string;
  raw_text: string;
  vocab_hints: VocabHint[];
  grammar_hints: GrammarHint[];
}

export interface RssPreset {
  id: number;
  name: string;
  url: string;
  description: string;
  category: string;
  auto_fetch: boolean;
}

export interface Flashcard {
  id: number;
  lesson_id: number;
  lesson_title?: string;
  front_vi: string;
  back_en: string;
  pos?: string;
  note: string;
  anki_synced: boolean;
  created_at?: string;
  already_exists?: boolean;
}

export interface TopicCard {
  source_card_id: number;
  word_en: string;
  meaning_vi: string;
  example_en: string;
  grammar_note: string;
  lesson_title?: string;
}

export interface TopicDeck {
  topic: string;
  description: string;
  cards: TopicCard[];
}

export interface TopicSyncResponse {
  decks: TopicDeck[];
  decks_count: number;
  cards_count: number;
  supabase_synced: boolean;
  message: string;
}

export interface AppSettings {
  provider: "gemini" | "anthropic" | "openai" | string;
  step1_model: string;
  step2_model: string;
  api_key: string;
  anki_url: string;
  anki_deck: string;
  supabase_url?: string;
  supabase_key?: string;
}

export interface StreakInfo {
  current_streak: number;
  longest_streak: number;
  total_days: number;
  studied_today: boolean;
  today: string;
  studied_dates: string[];
}

export interface AnalyticsData {
  completed_lessons: number;
  total_lessons: number;
  total_attempts: number;
  total_flashcards: number;
  avg_accuracy: number;
  avg_fluency: number;
  error_breakdown: {
    accuracy: number;
    fluency: number;
    major: number;
    minor: number;
  };
  score_history: Array<{
    attempt_id: number;
    lesson_title: string;
    accuracy_score: number;
    fluency_score: number;
    major_count: number;
    minor_count: number;
    created_at: string;
  }>;
  recent_errors: Array<MqmError & { lesson_title: string }>;
}

export interface TranslateVocabItem {
  term: string;
  ipa?: string;
  pos?: string;
  meaning_vi: string;
  example_en?: string;
}

export interface TranslateResponse {
  source_lang: "en" | "vi";
  target_lang: "en" | "vi";
  tone: string;
  translated_text: string;
  nuance_note: string;
  key_vocab: TranslateVocabItem[];
  offline: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
}

export interface AuthResponse {
  user: AuthUser | null;
  access_token: string;
  refresh_token?: string;
  needs_confirmation: boolean;
}

export interface SpeakingMessage {
  id: string;
  role: "ai" | "user";
  text: string;
  vi_hint?: string;
  created_at: string;
}

export interface SpeakingSentenceFeedback {
  user_said: string;
  better_version: string;
  tip_vi: string;
}

export interface SpeakingKeyPhrase {
  phrase_en: string;
  meaning_vi: string;
  example_en: string;
}

export interface SpeakingEvaluation {
  id: string;
  after_turn: number;
  batch_size?: number;
  after_message_id: string;
  grammar_score: number;
  vocab_score: number;
  fluency_score: number;
  summary_vi: string;
  sentence_feedback: SpeakingSentenceFeedback[];
  key_phrases: SpeakingKeyPhrase[];
  created_at: string;
}

export interface SpeakingSession {
  id: string;
  topic: string;
  level: "A2-B1" | "B2" | "C1" | string;
  eval_interval: number;
  turns_count: number;
  messages: SpeakingMessage[];
  evaluations: SpeakingEvaluation[];
  created_at: string;
  updated_at: string;
}

export interface SpeakingTurnResponse {
  session: SpeakingSession;
  ai_message: SpeakingMessage;
  evaluation: SpeakingEvaluation | null;
}
