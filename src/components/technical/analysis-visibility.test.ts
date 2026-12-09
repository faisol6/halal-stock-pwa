import assert from "node:assert/strict";
import test from "node:test";

import type { SetupAnalysis } from "../../types/analysis.ts";
import { analysisHeadline, shouldExposeTradeLevels } from "./analysis-visibility.ts";

const readyPlan = {
  status: "ready" as const, entry:100, stop:98, targets:[102,103,104] as [number,number,number],
  targetMultiples:[1,1.5,2] as [1,1.5,2], portfolioUsd:10_000, riskPercent:2 as const,
  riskAmountUsd:200, perShareRiskUsd:2, sharesByRisk:100, sharesByAllocation:15,
  plannedShares:15, positionValueUsd:1_500, modeledMaxLossUsd:30,
  availableRewardRisk:2, disclaimer:"paper only",
};
const analysis = (overrides:Partial<SetupAnalysis>={}):SetupAnalysis => ({
  symbol:"TEST",mode:"day",evaluatedAt:"2026-09-27T10:00:00.000Z",rawScore:80,
  rawLabel:"SETUP",finalLabel:"SETUP",factors:[],missingEvidence:[],blockers:[],riskPlan:readyPlan,
  strategy:{version:"hybrid-v1",validationStatus:"UNVALIDATED",sampleSize:0},...overrides,
});

test("trade levels are exposed only for an unblocked actionable setup",()=>{
  assert.equal(shouldExposeTradeLevels(analysis()),true);
  assert.equal(shouldExposeTradeLevels(analysis({finalLabel:"WATCH"})),false);
  assert.equal(shouldExposeTradeLevels(analysis({finalLabel:"NO_SETUP",blockers:[{code:"STALE_DATA",message:"old"}]})),false);
  assert.equal(shouldExposeTradeLevels(analysis({riskPlan:{status:"blocked",reason:"invalid"}})),false);
});

test("analysis headline explains stale and halal-review blockers in plain Thai",()=>{
  assert.match(analysisHeadline(analysis({finalLabel:"NO_SETUP",blockers:[{code:"STALE_DATA",message:"old"}]})),/ข้อมูลราคาเก่า/);
  assert.match(analysisHeadline(analysis({finalLabel:"NO_SETUP",blockers:[{code:"HALAL_REVIEW",message:"review"}]})),/Halal/);
  assert.match(analysisHeadline(analysis()),/ผ่านเงื่อนไข/);
});
