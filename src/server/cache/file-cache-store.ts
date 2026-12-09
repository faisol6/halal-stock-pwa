import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import type {
  CacheRecord,
  CacheStore,
  PayloadValidator,
} from "./contracts.ts";

export interface PruneOptions {
  /** Delete cache entries older than this age. Defaults to 14 days. */
  maxAgeMs?: number;
  /** Cap total JSON cache files kept on disk (oldest removed first). Defaults to 2,000. */
  maxFiles?: number;
  now?: Date;
}

export interface PruneResult {
  scanned: number;
  removedExpired: number;
  removedOverflow: number;
}

const DEFAULT_MAX_AGE_MS = 14 * 86_400_000;
const DEFAULT_MAX_FILES = 2_000;
const AUTO_PRUNE_INTERVAL_MS = 6 * 3_600_000;
const AUTO_PRUNE_WRITE_THRESHOLD = 100;
const CACHE_FILE_PATTERN = /^[a-f0-9]{64}\.json$/;

export function cacheFilenameForKey(key: string) {
  return `${createHash("sha256").update(key).digest("hex")}.json`;
}

function isCacheRecord(value: unknown): value is CacheRecord<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.schemaVersion === "number" &&
    typeof record.provider === "string" &&
    typeof record.sourceLabel === "string" &&
    "payload" in record &&
    (typeof record.marketTime === "string" || record.marketTime === null) &&
    typeof record.fetchedAt === "string" &&
    typeof record.isDelayed === "boolean" &&
    (typeof record.warning === "string" || record.warning === null)
  );
}

export class FileCacheStore implements CacheStore {
  private readonly baseDirectory: string;
  private readonly schemaVersion: number;
  private lastAutoPruneAt = Date.now();
  private writesSincePrune = 0;
  private pruning = false;

  constructor(
    baseDirectory: string,
    schemaVersion = 1,
  ) {
    this.baseDirectory = baseDirectory;
    this.schemaVersion = schemaVersion;
  }

  private filePath(key: string) {
    return path.join(this.baseDirectory, cacheFilenameForKey(key));
  }

  async read<T>(
    key: string,
    validate?: PayloadValidator<T>,
  ): Promise<CacheRecord<T> | null> {
    try {
      const parsed: unknown = JSON.parse(
        await readFile(this.filePath(key), "utf8"),
      );
      if (!isCacheRecord(parsed) || parsed.schemaVersion !== this.schemaVersion) {
        return null;
      }
      if (validate && !validate(parsed.payload)) return null;
      return parsed as CacheRecord<T>;
    } catch {
      return null;
    }
  }

  async write<T>(key: string, record: CacheRecord<T>): Promise<void> {
    await mkdir(this.baseDirectory, { recursive: true });
    const destination = this.filePath(key);
    const temporary = `${destination}.tmp-${randomUUID()}`;
    try {
      await writeFile(temporary, JSON.stringify(record), {
        encoding: "utf8",
        flag: "wx",
      });
      await rename(temporary, destination);
    } finally {
      await rm(temporary, { force: true });
    }
    this.maybeSchedulePrune();
  }

  private maybeSchedulePrune() {
    this.writesSincePrune += 1;
    const nowMs = Date.now();
    if (this.pruning) return;
    if (this.writesSincePrune < AUTO_PRUNE_WRITE_THRESHOLD && nowMs - this.lastAutoPruneAt < AUTO_PRUNE_INTERVAL_MS) return;
    this.lastAutoPruneAt = nowMs;
    this.writesSincePrune = 0;
    this.pruning = true;
    void this.prune().catch(() => undefined).finally(() => {
      this.pruning = false;
    });
  }

  /** Remove stale or overflow cache files without touching in-flight temporary files. */
  async prune(options: PruneOptions = {}): Promise<PruneResult> {
    const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
    const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
    const nowMs = (options.now ?? new Date()).getTime();
    let entries: string[];
    try {
      entries = (await readdir(this.baseDirectory)).filter((name) => CACHE_FILE_PATTERN.test(name));
    } catch {
      return { scanned: 0, removedExpired: 0, removedOverflow: 0 };
    }

    const kept: Array<{ file: string; timestamp: number }> = [];
    let removedExpired = 0;

    for (const name of entries) {
      const file = path.join(this.baseDirectory, name);
      try {
        const info = await stat(file);
        let timestamp = info.mtimeMs;
        try {
          const parsed: unknown = JSON.parse(await readFile(file, "utf8"));
          if (isCacheRecord(parsed)) {
            const parsedTime = Date.parse(parsed.fetchedAt);
            if (Number.isFinite(parsedTime)) timestamp = parsedTime;
          }
        } catch {
          // Corrupt JSON files fall back to mtime so they are still eligible for cleanup.
        }
        if (nowMs - timestamp > maxAgeMs) {
          await rm(file, { force: true });
          removedExpired += 1;
        } else {
          kept.push({ file, timestamp });
        }
      } catch {
        // Ignore files removed concurrently.
      }
    }

    let removedOverflow = 0;
    if (kept.length > maxFiles) {
      kept.sort((a, b) => a.timestamp - b.timestamp);
      const excess = kept.slice(0, kept.length - maxFiles);
      for (const item of excess) {
        await rm(item.file, { force: true }).catch(() => undefined);
        removedOverflow += 1;
      }
    }

    return { scanned: entries.length, removedExpired, removedOverflow };
  }
}
