import test from "node:test";
import assert from "node:assert/strict";
import { researchToolsSummary } from "./research-tools-model.ts";
import { createInitialLiveDashboardState, beginLiveRequest, resolveLivePanel, failLivePanel } from "./live-dashboard-model.ts";
import type { SetupAnalysis } from "../../types/analysis.ts";
import type { DataEnvelope } from "../../types/data-source.ts";

test("failed reanalysis never presents the retained successful setup as ready", () => {
  const analysis: SetupAnalysis = {symbol:"TEST",mode:"day",evaluatedAt:"2026-09-30T03:00:00Z",rawScore:80,rawLabel:"SETUP",finalLabel:"SETUP",blockers:[],factors:[],missingEvidence:[],riskPlan:{status:"blocked",reason:"fixture"},strategy:{version:"hybrid-v1",validationStatus:"UNVALIDATED",sampleSize:0}};
  const envelope: DataEnvelope<SetupAnalysis> = {data:analysis,meta:{provider:"Yahoo",sourceLabel:"public",status:"LIVE",marketTime:analysis.evaluatedAt,fetchedAt:analysis.evaluatedAt,cacheAgeMs:0,isDelayed:false,warning:null,errorReason:null}};
  let live = beginLiveRequest(createInitialLiveDashboardState(), {ticker:"TEST"});
  live = resolveLivePanel(live, live.generation, "analysis", envelope);
  const summary = () => researchToolsSummary({selected:true, loading:live.panels.analysis.loading, error:live.panels.analysis.error, analysis:live.panels.analysis.envelope?.data as SetupAnalysis|null});
  assert.match(summary(), /ผ่านเงื่อนไข/);
  live = beginLiveRequest(live, {ticker:"TEST"});
  assert.match(summary(), /กำลังตรวจ/);
  live = failLivePanel(live, live.generation, "analysis", "network failed");
  assert.match(summary(), /อัปเดตผลวิเคราะห์ไม่สำเร็จ/);
  assert.match(summary(), /ผลเดิม/);
  assert.doesNotMatch(summary(), /ผ่านเงื่อนไข/);
  assert.match(researchToolsSummary({selected:false,loading:false,error:null,analysis:null}), /เลือกหุ้น/);
  assert.match(researchToolsSummary({selected:true,loading:false,error:null,analysis:null}), /ยังไม่มีผล/);
});
