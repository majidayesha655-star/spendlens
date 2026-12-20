// Run: node --test tests/gateway.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {
    validateAskBody, validateParseBody,
    validateAnswer, validateDraftEntry
} from "../api/_lib/validate.js";
import { callProvider } from "../api/_lib/provider.js";

test("ask body rejects raw records and contact details", () => {
    assert.equal(validateAskBody({
        question: "Profit?",
        aggregates: { thisMonth: { net: 100 } }
    }).ok, true);
    assert.equal(validateAskBody({
        question: "Profit?",
        aggregates: { transactions: [{ name: "x" }] }
    }).ok, false);
    assert.equal(validateAskBody({
        question: "Profit?",
        aggregates: { phone: "0300" }
    }).ok, false);
    assert.equal(validateAskBody({ question: "", aggregates: {} }).ok, false);
});

test("parse body enforces length and date shape", () => {
    assert.equal(validateParseBody({
        sentence: "Petrol pe 2500 kharcha", today: "2026-12-20"
    }).ok, true);
    assert.equal(validateParseBody({ sentence: "x".repeat(301) }).ok, false);
});

test("draft entry validation constrains model output", () => {
    const draft = validateDraftEntry({
        name: "Petrol", amount: "2500", type: "expense",
        category: "Transport", payment: "Cash",
        date: "2026-12-20", confidence: "high"
    });
    assert.equal(draft.amount, 2500);
    assert.equal(validateDraftEntry({
        name: "x", amount: 0, type: "expense"
    }), null);
    assert.equal(validateDraftEntry({
        name: "x", amount: 100, type: "transfer"
    }), null);
    const coerced = validateDraftEntry({
        name: "x", amount: 100, type: "income",
        category: "Crypto", payment: "Barter", date: "soon"
    });
    assert.equal(coerced.category, "Other");
    assert.equal(coerced.payment, "Cash");
    assert.equal(coerced.date, null);
});

test("answer validation trims and caps", () => {
    assert.equal(validateAnswer({ answer: "  Net is Rs. 100. " }).answer,
        "Net is Rs. 100.");
    assert.equal(validateAnswer({ answer: "" }), null);
});

test("gemini adapter sends key in header, parses JSON and usage", async () => {
    let seenUrl = "";
    let seenOptions = null;
    const mockFetch = async (url, options) => {
        seenUrl = url;
        seenOptions = options;
        return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
                candidates: [{
                    content: { parts: [{ text: '{"answer":"ok","figuresUsed":[]}' }] }
                }],
                usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 20 }
            })
        };
    };
    const result = await callProvider(
        { system: "s", user: "u" },
        { provider: "gemini", apiKey: "test-key", model: "gemini-test", enabled: true },
        mockFetch);
    assert.ok(seenUrl.includes("models/gemini-test:generateContent"));
    assert.ok(!seenUrl.includes("test-key"));
    assert.equal(seenOptions.headers["x-goog-api-key"], "test-key");
    assert.equal(result.json.answer, "ok");
    assert.equal(result.usage.inputTokens, 120);
});

test("provider refuses when disabled or unconfigured", async () => {
    await assert.rejects(
        callProvider({ system: "s", user: "u" },
            { provider: "gemini", apiKey: "k", model: "m", enabled: false }),
        /disabled/);
    await assert.rejects(
        callProvider({ system: "s", user: "u" },
            { provider: "gemini", apiKey: "", model: "m", enabled: true }),
        /not configured/);
});

test("provider surfaces HTTP errors without leaking the key", async () => {
    const mockFetch = async () => ({
        ok: false, status: 429, text: async () => "{}"
    });
    await assert.rejects(
        callProvider({ system: "s", user: "u" },
            { provider: "gemini", apiKey: "secret-key", model: "m", enabled: true },
            mockFetch),
        error => error.status === 429 &&
            !error.message.includes("secret-key"));
});

import {
    validateInsights, validateReceiptBody, validateReceiptDraft,
    validateReminderBody, validateReminder
} from "../api/_lib/validate.js";

test("insights validation caps lists", () => {
    const result = validateInsights({
        summary: "Stable month.",
        observations: ["a", "b", 42],
        suggestions: ["Save more"]
    });
    assert.equal(result.observations.length, 2);
    assert.equal(validateInsights({ summary: "" }), null);
});

test("receipt body enforces mime and size", () => {
    assert.equal(validateReceiptBody({
        mimeType: "image/jpeg", imageBase64: "aGVsbG8=", today: "2026-12-20"
    }).ok, true);
    assert.equal(validateReceiptBody({
        mimeType: "application/pdf", imageBase64: "aGVsbG8="
    }).ok, false);
    assert.equal(validateReceiptBody({
        mimeType: "image/png", imageBase64: "not base64!"
    }).ok, false);
});

test("receipt draft forces expense and keeps merchant", () => {
    const draft = validateReceiptDraft({
        merchant: "City Store", amount: 1250, type: "income",
        category: "Inventory", payment: "Cash",
        date: "2026-12-19", confidence: "high"
    });
    assert.equal(draft.type, "expense");
    assert.equal(draft.merchant, "City Store");
    assert.equal(validateReceiptDraft({ merchant: "x", amount: 0 }), null);
});

test("reminder body is figures-only and output needs placeholder", () => {
    assert.equal(validateReminderBody({
        amountRemaining: 5000, daysOverdue: 40, tone: "firm"
    }).ok, true);
    assert.equal(validateReminderBody({ amountRemaining: -1 }).ok, false);
    assert.ok(validateReminder({
        message: "Assalam-o-Alaikum {name}, Rs. 5,000 baqi hain."
    }));
    assert.equal(validateReminder({ message: "No placeholder" }), null);
});

test("gemini adapter attaches receipt image as inlineData", async () => {
    let seenBody = null;
    const mockFetch = async (url, options) => {
        seenBody = JSON.parse(options.body);
        return {
            ok: true, status: 200,
            text: async () => JSON.stringify({
                candidates: [{ content: { parts: [{ text: '{"merchant":"S","amount":10}' }] } }],
                usageMetadata: {}
            })
        };
    };
    await callProvider(
        { system: "s", user: "u", image: { mimeType: "image/jpeg", imageBase64: "aGVsbG8=" } },
        { provider: "gemini", apiKey: "k", model: "m", enabled: true },
        mockFetch);
    const parts = seenBody.contents[0].parts;
    assert.equal(parts[1].inlineData.mimeType, "image/jpeg");
});
