import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

let enabled = false;
let logPath: string | null = null;

export function initTelemetry(enable: boolean): void {
  enabled = enable;
  if (enabled) {
    logPath = `${process.env.HOME ?? process.env.USERPROFILE}/.memory-safe/telemetry.log`;
    const dir = dirname(logPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }
}

export function log(component: string, message: string): void {
  if (!enabled || !logPath) return;
  const ts = new Date().toISOString();
  const line = `[${ts}] [${component}] ${message}\n`;
  try {
    appendFileSync(logPath, line);
  } catch {
    // Silently ignore write failures
  }
}

// Always log to stderr for critical errors (MCP transport uses stdout)
export function logError(component: string, message: string): void {
  process.stderr.write(`[memory-safe] [${component}] ERROR: ${message}\n`);
  log(component, `ERROR: ${message}`);
}
