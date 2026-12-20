// POST /api/ai/receipt — structured receipt extraction (Gemini vision).
// The image is processed in memory and never stored.
import { receiptHandler } from "../_lib/gateway.js";
export default receiptHandler;
