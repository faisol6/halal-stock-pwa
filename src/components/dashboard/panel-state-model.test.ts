import assert from "node:assert/strict";
import test from "node:test";

import { resolvePanelView } from "./panel-state-model.ts";

test("resolves loading, ready, empty, and error independently", () => {
  assert.equal(resolvePanelView({ loading: true, error: false, hasData: false }), "loading");
  assert.equal(resolvePanelView({ loading: false, error: false, hasData: true }), "ready");
  assert.equal(resolvePanelView({ loading: false, error: false, hasData: false }), "empty");
  assert.equal(resolvePanelView({ loading: false, error: true, hasData: false }), "error");
});

test("an error takes precedence so a failed panel does not spin forever", () => {
  assert.equal(resolvePanelView({ loading: true, error: true, hasData: false }), "error");
});
