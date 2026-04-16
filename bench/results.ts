/**
 * Formatting for benchmark comparison results.
 * Outputs: ASCII table, Markdown table, JSON.
 */
import type { ComparisonResult, ServerMetrics } from "./adapters/types.js";

export function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function pad(s: string, len: number): string {
  return s.padEnd(len);
}

function rpad(s: string, len: number): string {
  return s.padStart(len);
}

function fmtPct(n: number | null): string {
  if (n === null) return "N/A";
  return `${(n * 100).toFixed(0)}%`;
}

function fmtMs(n: number): string {
  return `${n.toFixed(0)}ms`;
}

function row(cells: string[], widths: number[]): string {
  return "| " + cells.map((c, i) => {
    return i === 0 ? pad(c, widths[i]) : rpad(c, widths[i]);
  }).join(" | ") + " |";
}

function separator(widths: number[]): string {
  return "|-" + widths.map((w) => "-".repeat(w)).join("-|-") + "-|";
}

function buildRows(result: ComparisonResult): { headers: string[]; rows: string[][] } {
  const headers = [
    "Server", "Tools", "Cold Start",
    "Sem@1", "Sem@3", "KW@1", "KW@3",
    "Tokens p50", "Tokens max", "Budget",
    "Latency p50", "Failures",
  ];

  const rows = result.servers.map((s: ServerMetrics) => [
    s.name,
    String(s.toolOverhead),
    fmtMs(s.coldStartMs),
    fmtPct(s.recallAt1),
    fmtPct(s.recallAt3),
    fmtPct(s.kwRecallAt1),
    fmtPct(s.kwRecallAt3),
    String(s.tokensP50),
    String(s.tokensMax),
    fmtPct(s.budgetAdherence),
    fmtMs(s.latencyP50),
    String(s.failedQueries),
  ]);

  return { headers, rows };
}

function renderTable(headers: string[], rows: string[][], widths: number[]): string[] {
  const lines: string[] = [];
  lines.push(row(headers, widths));
  lines.push(separator(widths));
  for (const r of rows) {
    lines.push(row(r, widths));
  }
  return lines;
}

function computeWidths(headers: string[], rows: string[][]): number[] {
  return headers.map((h, i) => {
    const maxData = rows.reduce((max, r) => Math.max(max, r[i].length), 0);
    return Math.max(h.length, maxData);
  });
}

export function formatTable(result: ComparisonResult): string {
  const { headers, rows } = buildRows(result);
  const widths = computeWidths(headers, rows);

  const lines: string[] = [];
  lines.push("");
  lines.push(`MCP Server Benchmark — ${result.timestamp}`);
  lines.push(`Node ${result.nodeVersion} | ${result.os} | ${result.corpusSize} memories | ${result.queryCount} queries x ${result.runs} runs`);
  lines.push(`Corpus hash: ${result.corpusHash.slice(0, 12)}`);
  lines.push("");
  lines.push(`Sem = Semantic (natural language) | KW = Keyword (substring match)`);
  lines.push("");
  lines.push(...renderTable(headers, rows, widths));
  lines.push("");

  return lines.join("\n");
}

export function formatMarkdown(result: ComparisonResult): string {
  const { headers, rows } = buildRows(result);
  const widths = computeWidths(headers, rows);

  const lines: string[] = [];
  lines.push(`## MCP Server Benchmark`);
  lines.push("");
  lines.push(`> Node ${result.nodeVersion} | ${result.os} | ${result.corpusSize} memories | ${result.queryCount} queries x ${result.runs} runs`);
  lines.push(`> Corpus hash: \`${result.corpusHash.slice(0, 12)}\``);
  lines.push(`> **Sem** = Semantic (natural language) | **KW** = Keyword (substring match)`);
  lines.push("");
  lines.push(row(headers, widths));

  const mdSep = "| " + widths.map((w, i) => {
    return i === 0 ? "-".repeat(w) + " " : " " + "-".repeat(w);
  }).join("| ") + " |";
  lines.push(mdSep);

  for (const r of rows) {
    lines.push(row(r, widths));
  }
  lines.push("");

  return lines.join("\n");
}

export function toJSON(result: ComparisonResult): string {
  return JSON.stringify(result, null, 2);
}
