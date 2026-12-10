const ABBREVIATION_PATTERN =
  /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K|a\.m|p\.m)\./gi;
const DECIMAL_PATTERN = /\b(\d+)\.(\d+)\b/g;

const DOT_TOKEN = "__DT_DOT__";

/**
 * Split English prose into sentences while avoiding breaks inside common
 * abbreviations (e.g., Mr., Dr., e.g., U.S.) and decimal numbers.
 */
export function splitEnglishSentences(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const protectedText = trimmed
    .replace(ABBREVIATION_PATTERN, (match) => match.replace(/\./g, DOT_TOKEN))
    .replace(DECIMAL_PATTERN, `$1${DOT_TOKEN}$2`);

  return protectedText
    .split(/(?<=[.!?…]["”’')\]]*)\s+|\n+/)
    .map((part) => part.replace(new RegExp(DOT_TOKEN, "g"), ".").trim())
    .filter(Boolean);
}

export interface AlignedSentenceResult {
  sentence: string;
  isExactMatch: boolean;
}

/**
 * Map a full-paragraph English text onto a target Vietnamese sentence index.
 * Uses exact 1-to-1 indexing when sentence counts match, or proportional mapping otherwise.
 */
export function alignSentenceByIndex(
  text: string,
  sourceCount: number,
  index: number
): AlignedSentenceResult {
  const parts = splitEnglishSentences(text);
  if (parts.length === 0) {
    return { sentence: "", isExactMatch: true };
  }
  if (sourceCount <= 1) {
    return { sentence: text.trim(), isExactMatch: true };
  }

  const safeIndex = Math.max(0, Math.min(index, sourceCount - 1));

  if (parts.length === sourceCount) {
    return {
      sentence: parts[safeIndex] ?? "",
      isExactMatch: true,
    };
  }

  if (parts.length > sourceCount) {
    const start = Math.floor((safeIndex * parts.length) / sourceCount);
    const end = Math.max(start + 1, Math.floor(((safeIndex + 1) * parts.length) / sourceCount));
    return {
      sentence: parts.slice(start, end).join(" "),
      isExactMatch: false,
    };
  }

  const mappedIndex = Math.min(
    parts.length - 1,
    Math.floor((safeIndex * parts.length) / sourceCount)
  );
  return {
    sentence: parts[mappedIndex] ?? "",
    isExactMatch: false,
  };
}
