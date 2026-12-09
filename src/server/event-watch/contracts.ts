import type {EventSourceResult,EventSnapshot} from "../../types/event-watch.ts";
import type {UniverseSecurity} from "../../types/universe.ts";
export interface DocumentOptions {allowedHosts:ReadonlySet<string>;headers?:Record<string,string>;signal?:AbortSignal;}
export interface DocumentClient {read(url:URL,options:DocumentOptions):Promise<{text:string;contentType:string;url:string}>;}
export interface EventProvider {load(company:UniverseSecurity,forceRefresh?:boolean,signal?:AbortSignal):Promise<EventSourceResult>;}
export interface EventStore {load():Promise<EventSnapshot|null>;save(snapshot:EventSnapshot):Promise<void>;}
export interface IssuerSource {ticker:string;cik:string;url:string;verifiedAt:string;verificationUrl:string;format:"HTML"|"RSS";}
