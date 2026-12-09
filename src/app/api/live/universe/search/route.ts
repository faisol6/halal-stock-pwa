import { createUniverseSearchHandler } from "../../../../../server/api/endpoint-handlers.ts";
import { universeService } from "../../../../../server/personal-data-services.ts";

export const runtime = "nodejs";
export const GET = createUniverseSearchHandler(universeService);
