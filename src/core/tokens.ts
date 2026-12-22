export const tokenTrimSuffix = "\n\n[Trimmed to fit token budget.]";

export function estimateTokens(value: string): number {
  if (value.length === 0) {
    return 0;
  }

  return Math.ceil(value.length / 4);
}

export function truncateToTokenBudget(
  value: string,
  maxTokens: number
): { text: string; trimmed: boolean } {
  if (maxTokens <= 0) {
    return { text: "", trimmed: value.length > 0 };
  }

  if (estimateTokens(value) <= maxTokens) {
    return { text: value, trimmed: false };
  }

  const suffix = tokenTrimSuffix;
  if (maxTokens * 4 < suffix.length) return { text: "…", trimmed: true };
  const maxChars = maxTokens * 4 - suffix.length;
  const slice = value.slice(0, maxChars);
  const boundary = slice.lastIndexOf("\n") > 80 ? slice.lastIndexOf("\n") : slice.lastIndexOf(" ");
  const cutoff = boundary > 40 ? boundary : maxChars;
  // A UTF-16 offset may be inside a surrogate pair, a combining sequence or a joined emoji.
  const cluster = new Intl.Segmenter("und", { granularity: "grapheme" }).segment(value).containing(cutoff);
  const trimmed = slice.slice(0, cluster?.index ?? cutoff).trimEnd();

  return {
    text: `${trimmed}${suffix}`,
    trimmed: true
  };
}
