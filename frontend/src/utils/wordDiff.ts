export interface DiffToken {
  type: "equal" | "add" | "remove";
  text: string;
}

function tokenize(text: string): string[] {
  if (!text) return [];
  // Preserve words, punctuation, and whitespace tokens for readable inline diffs
  return text.match(/\s+|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]+/gu) ?? [];
}

/**
 * Compute a word-level diff using Longest Common Subsequence (LCS).
 * Adjacent equal/add/remove tokens are merged for cleaner rendering.
 */
export function computeWordDiff(oldText: string, newText: string): DiffToken[] {
  const a = tokenize(oldText.trim());
  const b = tokenize(newText.trim());
  const m = a.length;
  const n = b.length;

  if (m === 0 && n === 0) return [];
  if (m === 0) return [{ type: "add", text: newText.trim() }];
  if (n === 0) return [{ type: "remove", text: oldText.trim() }];

  // Guard against huge inputs by falling back to whole-block diff
  if (m * n > 250000) {
    if (oldText.trim() === newText.trim()) return [{ type: "equal", text: newText.trim() }];
    return [
      { type: "remove", text: oldText.trim() },
      { type: "add", text: newText.trim() },
    ];
  }

  const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: "equal", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: "remove", text: a[i] });
      i++;
    } else {
      raw.push({ type: "add", text: b[j] });
      j++;
    }
  }
  while (i < m) raw.push({ type: "remove", text: a[i++] });
  while (j < n) raw.push({ type: "add", text: b[j++] });

  const merged: DiffToken[] = [];
  for (const tok of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === tok.type) {
      prev.text += tok.text;
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}
