// POST /api/ai/parse-entry — sentence to structured draft entry.
// The draft is never saved by the server; the UI asks the user to
// confirm first (Phase 3).
import { parseEntryHandler } from "../_lib/gateway.js";

export default parseEntryHandler;
