import { BriefOpsError } from "./errors.js";
import type { MemoryItem } from "../schemas/memory.js";
import type { PrimeContextResult } from "./prime.js";
import { estimateTokens } from "./tokens.js";

// The memory selector chooses candidates. This final pass fits whole records
// into the serialized response, never silently truncating an active constraint.
export function compactPrime(
  status: PrimeContextResult["status"],
  fields: Record<string, unknown>,
  maxTokens: number,
  strict: boolean,
  items: MemoryItem[] = [],
  omitted = false,
  lastResult?: string
): PrimeContextResult {
  const measure = (s: string) => strict ? Buffer.byteLength(s + "\n", "utf8") : estimateTokens(s);
  const base = { status, ...fields };
  let evidence: { lastResult?: string; lastResultOmitted?: boolean } = {};
  const records: Array<Pick<MemoryItem, "type" | "content" | "confidence"> & { id?: string }> = [];
  const serialize = (more: boolean) => JSON.stringify({
    ...base,
    ...evidence,
    ...(records.length ? { memory: records } : {}),
    ...(more ? { moreMemory: true } : {})
  });
  let content = serialize(omitted || items.length > 0);
  if (measure(content) > maxTokens) {
    const unit = strict ? "UTF-8 bytes including newline" : "estimated tokens";
    throw new BriefOpsError(`budget_exceeded: minimum ${measure(content)} ${unit} for required context.`);
  }
  // Spend the remaining space on the current outcome before optional memory.
  // If it cannot fit, retain the scoped logId for an explicit local lookup.
  if (lastResult && fields.exportPolicy === "local-private" && fields.logId) {
    const more = omitted || items.length > 0;
    const candidates = lastResult.length > (strict ? maxTokens : maxTokens * 4)
      ? [{ lastResultOmitted: true }]
      : [{ lastResult }, { lastResultOmitted: true }];
    for (const candidate of candidates) {
      evidence = candidate;
      const text = serialize(more);
      if (measure(text) <= maxTokens) {
        content = text;
        break;
      }
      evidence = {};
    }
  }
  for (const [i, item] of items.entries()) {
    records.push({
      ...(fields.exportPolicy === "shared-only" ? {} : { id: item.id }),
      type: item.type, content: item.content, confidence: item.confidence
    });
    const candidate = serialize(omitted || i + 1 < items.length);
    if (measure(candidate) <= maxTokens) {
      content = candidate;
    } else {
      records.pop();
      omitted = true;
    }
  }
  return { status, content, tokens: estimateTokens(content), warnings: [] };
}
