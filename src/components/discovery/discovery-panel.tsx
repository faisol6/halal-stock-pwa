"use client";
import type {TerminalApiClient} from "../../services/http/terminal-api-client";
import {EventWatchPanel} from "./event-watch-panel";

export function DiscoveryPanel(props:{client:TerminalApiClient;onSelect:(ticker:string)=>void;onAdd:(ticker:string)=>void|Promise<void>}){
  return <EventWatchPanel {...props}/>;
}
