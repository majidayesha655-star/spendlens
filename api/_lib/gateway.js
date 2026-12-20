// Shared gateway flow: kill switch -> auth -> validate -> quota ->
// provider -> local output validation. Nothing here writes financial
// records; the only Firestore write is the aiUsage counter.

import { verifyRequestUser, consumeQuota } from "./firebase-admin.js";
import { callProvider, providerConfig } from "./provider.js";
import {
    validateAskBody, validateParseBody,
    validateAnswer, validateDraftEntry,
    validateInsightsBody, validateInsights,
    validateReceiptBody, validateReceiptDraft,
    validateReminderBody, validateReminder
} from "./validate.js";
import {
    askPrompt, parseEntryPrompt,
    insightsPrompt, receiptPrompt, reminderPrompt
} from "./prompts.js";

const VALIDATORS = {
    ask: validateAskBody,
    "parse-entry": validateParseBody,
    insights: validateInsightsBody,
    receipt: validateReceiptBody,
    reminder: validateReminderBody
};

function sendError(res, status, message) {
    res.status(status).json({ ok: false, error: message });
}

function readBody(req) {
    if (req.body && typeof req.body === "object") return req.body;
    if (typeof req.body === "string") {
        try { return JSON.parse(req.body); } catch { return null; }
    }
    return null;
}

async function handle(req, res, kind) {
    if (req.method !== "POST") {
        return sendError(res, 405, "Method not allowed.");
    }
    if (!providerConfig().enabled) {
        return sendError(res, 503, "AI is currently disabled.");
    }

    let uid;
    try {
        uid = await verifyRequestUser(req);
    } catch (error) {
        return sendError(res, 401, error.message);
    }

    const body = readBody(req);
    const validated = VALIDATORS[kind](body);
    if (!validated.ok) return sendError(res, 400, validated.error);

    let remaining;
    try {
        remaining = await consumeQuota(uid);
    } catch (error) {
        if (error.code === "AI_QUOTA_EXCEEDED") {
            return sendError(res, 429, error.message);
        }
        console.error("AI quota check failed:", error.code ?? error.message);
        return sendError(res, 503, "AI is temporarily unavailable.");
    }

    const prompt = kind === "ask"
        ? askPrompt(validated.question, validated.aggregates)
        : kind === "parse-entry"
            ? parseEntryPrompt(validated.sentence, validated.today)
            : kind === "insights"
                ? insightsPrompt(validated.aggregates)
                : kind === "receipt"
                    ? {
                        ...receiptPrompt(validated.today),
                        image: {
                            mimeType: validated.mimeType,
                            imageBase64: validated.imageBase64
                        }
                    }
                    : reminderPrompt(
                        validated.amountRemaining,
                        validated.daysOverdue,
                        validated.tone);

    let result;
    try {
        result = await callProvider(prompt);
    } catch (error) {
        console.error("AI provider call failed:",
            error.code ?? error.status ?? error.message);
        return sendError(res, 502,
            "AI could not respond just now. Please try again.");
    }

    const output = kind === "ask"
        ? validateAnswer(result.json)
        : kind === "parse-entry"
            ? validateDraftEntry(result.json)
            : kind === "insights"
                ? validateInsights(result.json)
                : kind === "receipt"
                    ? validateReceiptDraft(result.json)
                    : validateReminder(result.json);
    if (!output) {
        return sendError(res, 502,
            "AI returned an unusable response. Please rephrase and retry.");
    }

    // Usage metadata only — never prompts, answers, or figures.
    console.log(JSON.stringify({
        event: "ai_request",
        kind,
        model: providerConfig().model,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens
    }));

    return res.status(200).json({
        ok: true,
        ...(["parse-entry", "receipt"].includes(kind)
            ? { draft: output }
            : output),
        remainingToday: remaining
    });
}

export function askHandler(req, res) {
    return handle(req, res, "ask");
}

export function parseEntryHandler(req, res) {
    return handle(req, res, "parse-entry");
}

export function insightsHandler(req, res) {
    return handle(req, res, "insights");
}

export function receiptHandler(req, res) {
    return handle(req, res, "receipt");
}

export function reminderHandler(req, res) {
    return handle(req, res, "reminder");
}
