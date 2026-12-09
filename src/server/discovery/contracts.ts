import type { HalalAssessment } from "../../lib/halal.ts";
import type { DataSourceMeta } from "../../types/data-source.ts";
import type { DiscoveryMetrics } from "../../types/discovery.ts";

export type ScanState="IDLE"|"RUNNING"|"PAUSED"|"COMPLETED"|"FAILED";
export interface ScanProgress {runId:string;universeFingerprint:string;total:number;completed:number;startedAt:string;updatedAt:string;cursor:number;failures:Record<string,string>;state:ScanState;oldestSourceTime:string|null;}
export interface ScanSnapshot {ticker:string;metrics:DiscoveryMetrics|null;halal:HalalAssessment|null;meta:DataSourceMeta|null;status:"COMPLETE"|"FAILED";updatedAt:string;error:string|null;}
export interface ScanRecord {version:1;progress:ScanProgress;snapshots:Record<string,ScanSnapshot>;archivedSnapshots?:Record<string,ScanSnapshot>;universe:string[];}
export interface ScanStore {load():Promise<ScanRecord|null>;save(record:ScanRecord):Promise<void>;}
