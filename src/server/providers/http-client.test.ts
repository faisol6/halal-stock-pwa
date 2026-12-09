import assert from "node:assert/strict";
import test from "node:test";

import { ProviderError } from "./errors.ts";
import { ProviderHttpClient } from "./http-client.ts";

const jsonResponse = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });

function client(
  fetchImpl: typeof fetch,
  overrides: Partial<ConstructorParameters<typeof ProviderHttpClient>[0]> = {},
) {
  return new ProviderHttpClient({
    fetchImpl,
    timeoutMs: 100,
    retryCount: 2,
    delay: async () => {},
    now: () => 1_000,
    circuitFailureThreshold: 3,
    circuitCooldownMs: 30_000,
    ...overrides,
  });
}

test("provider client aborts an upstream request after its timeout", async () => {
  const fetchImpl = ((_input: URL | RequestInfo, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    })) as typeof fetch;

  await assert.rejects(
    () =>
      client(fetchImpl, { timeoutMs: 5, retryCount: 0 }).getJson(
        new URL("https://example.test/slow"),
      ),
    (error: unknown) =>
      error instanceof ProviderError && error.code === "TIMEOUT",
  );
});

test("provider client retries network, 429, and 5xx failures", async () => {
  const cases: Array<Error | Response> = [
    new TypeError("network down"),
    jsonResponse({ error: "rate limited" }, 429),
    jsonResponse({ error: "upstream" }, 503),
  ];

  for (const first of cases) {
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls === 1) {
        if (first instanceof Error) throw first;
        return first;
      }
      return jsonResponse({ ok: true });
    }) as typeof fetch;

    const result = await client(fetchImpl).getJson<{ ok: boolean }>(
      new URL("https://example.test/data"),
    );
    assert.deepEqual(result, { ok: true });
    assert.equal(calls, 2);
  }
});

test("provider client stops after the configured retry budget", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return jsonResponse({ error: "upstream" }, 500);
  }) as typeof fetch;

  await assert.rejects(() =>
    client(fetchImpl).getJson(new URL("https://example.test/data")),
  );
  assert.equal(calls, 3);
});

test("network permission denial retains its cause and does not waste retries", async () => {
  let calls = 0;
  const provider = client((async () => {
    calls++;
    throw new TypeError("fetch failed", { cause: Object.assign(new Error("private endpoint details"), {code:"EACCES"}) });
  }) as typeof fetch);
  await assert.rejects(() => provider.getJson(new URL("https://example.test/data")), error => {
    assert.ok(error instanceof ProviderError);
    assert.match(error.message, /network access denied.*EACCES/i);
    assert.doesNotMatch(error.message, /private endpoint/);
    return true;
  });
  assert.equal(calls, 1);
});

test("provider client does not retry ordinary 4xx responses", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return jsonResponse({ error: "bad request" }, 400);
  }) as typeof fetch;

  await assert.rejects(
    () => client(fetchImpl).getJson(new URL("https://example.test/data")),
    (error: unknown) =>
      error instanceof ProviderError &&
      error.code === "HTTP" &&
      error.status === 400,
  );
  assert.equal(calls, 1);
});

test("provider client serializes simultaneous upstream requests", async () => {
  let active = 0;
  let maximumActive = 0;
  const fetchImpl = (async () => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    return jsonResponse({ ok: true });
  }) as typeof fetch;
  const provider = client(fetchImpl);

  await Promise.all([
    provider.getJson(new URL("https://example.test/one")),
    provider.getJson(new URL("https://example.test/two")),
  ]);

  assert.equal(maximumActive, 1);
});

test("provider client coalesces simultaneous requests for the same URL", async () => {
  let calls=0;
  const fetchImpl=(async()=>{calls+=1;await new Promise((resolve)=>setTimeout(resolve,5));return jsonResponse({ok:true});}) as typeof fetch;
  const provider=client(fetchImpl);
  const url=new URL("https://example.test/same");
  const [first,second]=await Promise.all([provider.getJson(url),provider.getJson(url)]);
  assert.equal(calls,1);
  assert.deepEqual(first,second);
});

test("provider client opens and later half-opens its circuit", async () => {
  let currentTime = 1_000;
  let calls = 0;
  let shouldFail = true;
  const fetchImpl = (async () => {
    calls += 1;
    if (shouldFail) throw new TypeError("network down");
    return jsonResponse({ recovered: true });
  }) as typeof fetch;
  const provider = client(fetchImpl, {
    retryCount: 0,
    now: () => currentTime,
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await assert.rejects(() =>
      provider.getJson(new URL("https://example.test/data")),
    );
  }
  await assert.rejects(
    () => provider.getJson(new URL("https://example.test/data")),
    (error: unknown) =>
      error instanceof ProviderError && error.code === "CIRCUIT_OPEN",
  );
  assert.equal(calls, 3);

  currentTime += 30_001;
  shouldFail = false;
  assert.deepEqual(
    await provider.getJson(new URL("https://example.test/data")),
    { recovered: true },
  );
  assert.equal(calls, 4);
});
