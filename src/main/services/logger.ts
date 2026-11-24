import { db } from "./database";

export async function logError(message: string, error?: unknown): Promise<void> {
  const stacktrace = error instanceof Error ? (error.stack || error.message) : String(error || "");
  try {
    await db().log.create({ data: { type: "ERROR", message, stacktrace } });
  } catch {
    // Logging must never turn an operational error into an application crash.
  }
}

export async function logWarn(message: string): Promise<void> {
  try {
    await db().log.create({ data: { type: "WARN", message } });
  } catch {
    // See logError.
  }
}

export async function logInfo(message: string): Promise<void> {
  try {
    await db().log.create({ data: { type: "INFO", message } });
  } catch {
    // See logError.
  }
}

