// Fold only the search key. Keep original strings in logs, memory and exports.
export function searchKey(text: string): string {
  return text.normalize("NFC").toLowerCase().normalize("NFC");
}

export function taskKeywords(text = ""): Set<string> {
  const runs = searchKey(text).match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu);
  return new Set(runs);
}

const maxFragments = 96;
let segmenter: Intl.Segmenter | undefined;

// Keep words inside unspaced text. Joining adjacent segments also handles ICU
// splitting a short compound into two single characters. Bound the secondary
// index independently of the exact words so a long log cannot inflate a match.
function fragments(words: Set<string>): Set<string> {
  const result = new Set<string>();
  let remaining = maxFragments;
  for (const word of words) {
    if (word.length > 512 || word.length < 2) continue;
    segmenter ??= new Intl.Segmenter("und", { granularity: "word" });
    let previous = "";
    for (const {segment} of segmenter.segment(word)) {
      if (remaining-- <= 0) return result;
      if (previous) result.add(previous + segment);
      if (segment !== word && /[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(segment)) result.add(segment);
      previous = segment;
    }
  }
  return result;
}

// A short particle or affix can attach to a whole word even where ICU
// returns one segment. Match an entire term after stripping one edge unit,
// never an arbitrary substring or two unrelated fragments.
function edgeMatch(words: Set<string>, other: Set<string>): string | undefined {
  let remaining = maxFragments;
  for (const word of words) {
    if (remaining-- <= 0) break;
    if (word.length < 3 || word.length > 64) continue;
    const units = word.match(/[\p{L}\p{N}]\p{M}*/gu);
    if (!units || units.length < 3) continue;
    const prefix = word.slice(0, -units[units.length - 1].length);
    if (other.has(prefix)) return prefix;
    const suffix = word.slice(units[0].length);
    if (other.has(suffix)) return suffix;
  }
}

export function taskMatcher(task?: string) {
  const query = taskKeywords(task);
  let parts: Set<string> | undefined;
  return (text: string): { score: number; terms: string[] } => {
    const terms: string[] = [];
    if (!query.size) return { score: 0, terms };

    const words = taskKeywords(text);
    let score = 0;
    for (const term of query) {
      if (!words.has(term)) continue;
      terms.push(term);
      score += /^[\p{L}\p{N}]\p{M}*$/u.test(term) ? 1 : 8;
      if (terms.length === 4) break;
    }
    if (score || !words.size) return { score, terms };

    parts ??= fragments(query);
    for (const part of parts) {
      if (words.has(part)) return { score: 4, terms: [part] };
    }
    for (const part of fragments(words)) {
      if (query.has(part) || parts.has(part)) return { score: 4, terms: [part] };
    }
    const edge = edgeMatch(query, words) ?? edgeMatch(words, query);
    return edge ? { score: 2, terms: [edge] } : { score: 0, terms };
  };
}
