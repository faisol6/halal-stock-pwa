import assert from "node:assert/strict";
import test from "node:test";
import { isSameOriginRequest } from "./same-origin.ts";

const req = (headers: Record<string, string>, url = "http://localhost:3210/api/x") => new Request(url, { method: "POST", headers });

test("the desktop app at 127.0.0.1 is accepted even though Next reports localhost", () => {
  assert.equal(isSameOriginRequest(req({ origin: "http://127.0.0.1:3210", host: "127.0.0.1:3210" })), true);
  assert.equal(isSameOriginRequest(req({ origin: "http://localhost:3210", host: "127.0.0.1:3210" })), true);
  assert.equal(isSameOriginRequest(req({ origin: "http://localhost:3006", host: "localhost:3006" }, "http://localhost:3006/api")), true);
  assert.equal(isSameOriginRequest(req({})), true, "no Origin header: not a browser page");
});

test("other sites, other ports and cross-site fetches are rejected", () => {
  assert.equal(isSameOriginRequest(req({ origin: "https://evil.com", host: "127.0.0.1:3210" })), false);
  assert.equal(isSameOriginRequest(req({ origin: "http://127.0.0.1:9999", host: "127.0.0.1:3210" })), false);
  assert.equal(isSameOriginRequest(req({ origin: "http://127.0.0.1:3210", host: "127.0.0.1:3210", "sec-fetch-site": "cross-site" })), false);
  assert.equal(isSameOriginRequest(req({ origin: "null", host: "127.0.0.1:3210" })), false);
});
