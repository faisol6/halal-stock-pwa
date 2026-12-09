import test from "node:test";
import assert from "node:assert/strict";
import {Children,createElement,isValidElement,type ComponentType,type ReactNode} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {loadComponent} from "../../test/render-component.ts";
import {emptyEventSnapshot} from "../../server/event-watch/file-event-store.ts";
import {testEvidence,testNow} from "../../lib/event-watch/test-fixtures.ts";
import {evaluateEventEvidence} from "../../lib/event-watch/event-ranking.ts";
import type {EventView,EventWatchResult} from "../../types/event-watch.ts";
import type {TerminalApiClient} from "../../services/http/terminal-api-client.ts";
type Props={result:EventWatchResult|null;view:EventView;busy:boolean;onReview:()=>void;onSelect:(ticker:string)=>void;onAdd:(ticker:string)=>void};
function render(view:EventView,result:EventWatchResult|null){
 const {EventResults}=loadComponent<{EventResults:ComponentType<Props>}>(new URL("./event-results.tsx",import.meta.url));
 return renderToStaticMarkup(createElement(EventResults,{view,result,busy:false,onReview:()=>{},onSelect:()=>{},onAdd:()=>{}}));
}
function saved():EventWatchResult{
 const progress=emptyEventSnapshot(testNow).progress;progress.state="RUNNING";progress.eligible=12;progress.review=1;
 const card=evaluateEventEvidence(testEvidence("ARCHIVE"),testNow);
 return {progress,cards:[],historicalCards:[{...card,historical:true,halalStatus:"REVIEW_REQUIRED"}],coverage:{companies:1,officialSources:1,documents:1,errors:[]}};
}
test("empty shortlist names selected view and uses its own count, not global eligible count",()=>{
 for(const [view,title] of [["DAILY","หุ้นเด่นวันนี้"],["WEEKLY","หุ้นเด่นสัปดาห์นี้"]] as const){
  const html=render(view,saved());assert.match(html,new RegExp(title));assert.match(html,/0 ตัว/);assert.doesNotMatch(html,/12 ตัว/);
  assert.match(html,/ไปที่ “ต้องตรวจเพิ่ม”/);assert.match(html,/<details/);assert.doesNotMatch(html,/<details[^>]* open/);
 }
});
test("historical stocks never appear below daily or weekly picks but remain accessible in review",()=>{
 for(const view of ["DAILY","WEEKLY"] as const)assert.doesNotMatch(render(view,saved()),/ARCHIVE/);
 const html=render("REVIEW",saved());assert.match(html,/ARCHIVE/);assert.match(html,/ข้อมูลย้อนหลัง/);assert.doesNotMatch(html,/<details[^>]* open/);
});
test("unstarted or unreadable results are not presented as a completed zero-pick scan",()=>{
 const r=saved();r.progress.state="IDLE";assert.match(render("DAILY",r),/ยังไม่ได้เริ่มสแกน/);
 assert.doesNotMatch(render("DAILY",null),/0 ตัว/);
});

test("populated view counts visible cards rather than the entire radar",()=>{
 const result=saved();
 result.cards=[{...result.historicalCards[0],ticker:"CURRENT",historical:false}];
 const html=render("REVIEW",result);
 assert.match(html,/1 ตัว/);assert.match(html,/CURRENT/);assert.doesNotMatch(html,/12 ตัว/);
 assert.doesNotMatch(html,/ยังไม่มีรายการข้อมูลปัจจุบัน/);
});

test("empty-view review button invokes navigation callback",()=>{
 const {EventResults}=loadComponent<{EventResults:(props:Props)=>ReactNode}>(new URL("./event-results.tsx",import.meta.url));
 let navigations=0;
 const tree=EventResults({result:saved(),view:"DAILY",busy:false,onReview:()=>{navigations++;},onSelect:()=>{},onAdd:()=>{}});
 const clickButton=(node:ReactNode)=>Children.forEach(node,child=>{
  if(!isValidElement<{children?:ReactNode;onClick?:()=>void}>(child))return;
  if(child.type==="button")child.props.onClick?.();
  else clickButton(child.props.children);
 });
 clickButton(tree);assert.equal(navigations,1);
});

test("main navigation exposes daily, weekly and review before collapsed extra filters",()=>{
 const {EventWatchPanel}=loadComponent<{EventWatchPanel:ComponentType<{client:TerminalApiClient;onSelect:()=>void;onAdd:()=>void}>}>(new URL("./event-watch-panel.tsx",import.meta.url));
 const html=renderToStaticMarkup(createElement(EventWatchPanel,{client:{} as TerminalApiClient,onSelect:()=>{},onAdd:()=>{}}));
 const primary=html.slice(0,html.indexOf("<details"));
 assert.match(primary,/เด่นวันนี้/);assert.match(primary,/เด่นสัปดาห์นี้/);assert.match(primary,/ต้องตรวจเพิ่ม/);
 assert.match(primary,/ข้อมูลยังไม่ครบ ไม่ใช่หุ้นเด่น/);
 assert.match(html,/<summary[^>]*>ตัวกรองเพิ่มเติม/);
 assert.doesNotMatch(html,/<details[^>]* open/);
});
