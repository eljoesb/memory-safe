import { getEncoding, type Tiktoken } from "js-tiktoken";

let encoder: Tiktoken | null = null;

function getEncoder(): Tiktoken {
  if (!encoder) {
    encoder = getEncoding("cl100k_base");
  }
  return encoder;
}

/**
 * Count tokens using cl100k_base encoding.
 * Note: This is approximate for Claude (~10-15% variance).
 * We apply a safety multiplier elsewhere to consistently undershoot.
 */
export function countTokens(text: string): number {
  return getEncoder().encode(text).length;
}

/**
 * Truncate text to fit within a token limit.
 * Returns the truncated text.
 */
export function truncateToTokens(text: string, maxTokens: number): string {
  const enc = getEncoder();
  const tokens = enc.encode(text);
  if (tokens.length <= maxTokens) return text;
  const truncated = tokens.slice(0, maxTokens);
  return enc.decode(truncated);
}

/**
 * Apply safety multiplier to a token budget.
 * Returns the effective budget (lower than nominal).
 */
export function effectiveBudget(nominalBudget: number, safetyMultiplier = 0.85): number {
  return Math.floor(nominalBudget * safetyMultiplier);
}
