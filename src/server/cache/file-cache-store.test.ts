import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import type { CacheRecord } from "./contracts.ts";
import { cacheFilenameForKey, FileCacheStore } from "./file-cache-store.ts";

interface ExamplePayload {
  price: number;
}

const isExamplePayload = (value: unknown): value is ExamplePayload =>
  typeof value === "object" &&
  value !== null &&
  "price" in value &&
  typeof value.price === "number";

function exampleRecord(overrides: Partial<CacheRecord<ExamplePayload>> = {}) {
  return {
    schemaVersion: 1,
    provider: "example",
    sourceLabel: "Example source",
    payload: { price: 42 },
    marketTime: "2026-09-27T02:00:00.000Z",
    fetchedAt: "2026-09-27T02:00:01.000Z",
    isDelayed: false,
    warning: null,
    ...overrides,
  } satisfies CacheRecord<ExamplePayload>;
}

async function withTempStore(
  run: (directory: string, store: FileCacheStore) => Promise<void>,
) {
  const directory = await mkdtemp(path.join(tmpdir(), "halal-cache-test-"));
  try {
    await run(directory, new FileCacheStore(directory));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("file cache atomically round-trips a validated record", async () => {
  await withTempStore(async (_directory, store) => {
    const record = exampleRecord();

    await store.write("quote:SNDK", record);
    const restored = await store.read("quote:SNDK", isExamplePayload);

    assert.deepEqual(restored, record);
  });
});

test("file cache hashes user-controlled keys into one safe filename", async () => {
  await withTempStore(async (directory, store) => {
    await store.write("../../secret", exampleRecord());

    const files = await readdir(directory);
    assert.equal(files.length, 1);
    assert.match(files[0]!, /^[a-f0-9]{64}\.json$/);
    assert.equal(files[0], cacheFilenameForKey("../../secret"));
    assert.equal(await store.read("../secret", isExamplePayload), null);
  });
});

test("file cache ignores corrupt, incompatible, or invalid payloads", async () => {
  await withTempStore(async (directory, store) => {
    const corruptKey = "corrupt";
    const oldKey = "old-schema";
    const invalidKey = "invalid-payload";
    await writeFile(path.join(directory, cacheFilenameForKey(corruptKey)), "{broken");
    await writeFile(
      path.join(directory, cacheFilenameForKey(oldKey)),
      JSON.stringify(exampleRecord({ schemaVersion: 0 })),
    );
    await writeFile(
      path.join(directory, cacheFilenameForKey(invalidKey)),
      JSON.stringify(exampleRecord({ payload: { price: Number.NaN } })),
    );

    assert.equal(await store.read(corruptKey, isExamplePayload), null);
    assert.equal(await store.read(oldKey, isExamplePayload), null);
    assert.equal(
      await store.read(
        invalidKey,
        (value): value is ExamplePayload =>
          isExamplePayload(value) && Number.isFinite(value.price),
      ),
      null,
    );
  });
});

test("file cache never treats an interrupted temporary file as a hit", async () => {
  await withTempStore(async (directory, store) => {
    const key = "quote:CRDO";
    await writeFile(
      path.join(directory, `${cacheFilenameForKey(key)}.tmp-interrupted`),
      JSON.stringify(exampleRecord()),
    );

    assert.equal(await store.read(key, isExamplePayload), null);
  });
});

test("file cache prunes expired entries and enforces maxFiles while sparing temporary files", async () => {
  await withTempStore(async (directory, store) => {
    const now = new Date("2026-10-20T00:00:00.000Z");
    await store.write("old", exampleRecord({ fetchedAt: "2026-10-01T00:00:00.000Z" }));
    await store.write("keep-1", exampleRecord({ fetchedAt: "2026-10-18T00:00:00.000Z" }));
    await store.write("keep-2", exampleRecord({ fetchedAt: "2026-10-19T00:00:00.000Z" }));
    await store.write("keep-3", exampleRecord({ fetchedAt: "2026-10-19T12:00:00.000Z" }));
    const tmpName = `${cacheFilenameForKey("inflight")}.tmp-active`;
    await writeFile(path.join(directory, tmpName), JSON.stringify(exampleRecord()));

    const result = await store.prune({ maxAgeMs: 14 * 86_400_000, maxFiles: 2, now });

    assert.equal(result.scanned, 4);
    assert.equal(result.removedExpired, 1);
    assert.equal(result.removedOverflow, 1);
    assert.equal(await store.read("old", isExamplePayload), null);
    assert.equal(await store.read("keep-1", isExamplePayload), null);
    assert.ok(await store.read("keep-2", isExamplePayload));
    assert.ok(await store.read("keep-3", isExamplePayload));
    const remaining = await readdir(directory);
    assert.ok(remaining.includes(tmpName));
  });
});
