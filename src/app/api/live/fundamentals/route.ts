import { createEndpointHandlers } from "../../../../server/api/endpoint-handlers.ts";
import { liveTerminalService } from "../../../../server/terminal-service.ts";
export const runtime = "nodejs";
export const GET = createEndpointHandlers(liveTerminalService).fundamentals;
