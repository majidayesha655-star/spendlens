// Pure validation for the AI gateway. No Firebase/provider imports,
// so every rule here is unit-testable.

export const MAX_QUESTION_LENGTH = 500;
export const MAX_SENTENCE_LENGTH = 300;
export const MAX_AGGREGATE_BYTES = 30000;

export function validateAskBody(body) {
    if (!body || typeof body !== "object") {
        return { ok: false, error: "Request body must be a JSON object." };
    }
    const question = typeof body.question === "string"
        ? body.question.trim() : "";
    if (!question) return { ok: false, error: "Question is required." };
    if (question.length > MAX_QUESTION_LENGTH) {
        return { ok: false, error: "Question is too long." };
    }
    if (!body.aggregates || typeof body.aggregates !== "object") {
        return { ok: false, error: "Aggregates are required." };
    }
    if (JSON.stringify(body.aggregates).length > MAX_AGGREGATE_BYTES) {
        return { ok: false, error: "Aggregates payload is too large." };
    }
    // Defence in depth: the client contract is figures only. Reject
    // payloads that smuggle raw records or contact details through.
    const text = JSON.stringify(body.aggregates);
    if (/"(phone|transactions|debts|topDebtors)"/.test(text)) {
        return { ok: false, error: "Aggregates must contain figures only." };
    }
    return { ok: true, question, aggregates: body.aggregates };
}

export function validateParseBody(body) {
    if (!body || typeof body !== "object") {
        return { ok: false, error: "Request body must be a JSON object." };
    }
    const sentence = typeof body.sentence === "string"
        ? body.sentence.trim() : "";
    if (!sentence) return { ok: false, error: "Sentence is required." };
    if (sentence.length > MAX_SENTENCE_LENGTH) {
        return { ok: false, error: "Sentence is too long." };
    }
    const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "")
        ? body.today : null;
    return { ok: true, sentence, today };
}

const CATEGORIES = [
    "Sales", "Food", "Inventory", "Transport", "Bills",
    "Rent", "Salary", "Shopping", "Other"
];
const PAYMENTS = ["Cash", "JazzCash", "Easypaisa", "Bank"];

// The model proposes; this function disposes. Anything outside the
// app's existing vocabularies is rejected, never written.
export function validateDraftEntry(value) {
    if (!value || typeof value !== "object") return null;
    const amount = Number(value.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) return null;
    if (!["income", "expense"].includes(value.type)) return null;
    const name = typeof value.name === "string" ? value.name.trim() : "";
    if (!name || name.length > 200) return null;
    return {
        name,
        amount,
        type: value.type,
        category: CATEGORIES.includes(value.category)
            ? value.category : "Other",
        payment: PAYMENTS.includes(value.payment)
            ? value.payment : "Cash",
        date: /^\d{4}-\d{2}-\d{2}$/.test(value.date ?? "")
            ? value.date : null,
        confidence: ["high", "medium", "low"].includes(value.confidence)
            ? value.confidence : "low"
    };
}

export function validateAnswer(value) {
    if (!value || typeof value !== "object") return null;
    const answer = typeof value.answer === "string"
        ? value.answer.trim() : "";
    if (!answer || answer.length > 4000) return null;
    const figuresUsed = Array.isArray(value.figuresUsed)
        ? value.figuresUsed
            .filter(item => typeof item === "string")
            .slice(0, 10)
        : [];
    return { answer, figuresUsed };
}

export function validateInsightsBody(body) {
    // Same aggregates contract as ask, without a question.
    const result = validateAskBody({
        question: "insights",
        aggregates: body?.aggregates
    });
    return result.ok
        ? { ok: true, aggregates: result.aggregates }
        : result;
}

export function validateInsights(value) {
    if (!value || typeof value !== "object") return null;
    const summary = typeof value.summary === "string"
        ? value.summary.trim() : "";
    if (!summary || summary.length > 2000) return null;
    const cleanList = list => (Array.isArray(list) ? list : [])
        .filter(item => typeof item === "string" && item.trim())
        .map(item => item.trim().slice(0, 500))
        .slice(0, 5);
    return {
        summary,
        observations: cleanList(value.observations),
        suggestions: cleanList(value.suggestions)
    };
}

export const MAX_RECEIPT_IMAGE_CHARS = 2800000; // ~2.1 MB decoded

export function validateReceiptBody(body) {
    if (!body || typeof body !== "object") {
        return { ok: false, error: "Request body must be a JSON object." };
    }
    const mimeType = body.mimeType;
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
        return { ok: false, error: "Receipt image must be JPG, PNG or WebP." };
    }
    const imageBase64 = typeof body.imageBase64 === "string"
        ? body.imageBase64 : "";
    if (!imageBase64 || imageBase64.length > MAX_RECEIPT_IMAGE_CHARS ||
        !/^[A-Za-z0-9+/=]+$/.test(imageBase64)) {
        return { ok: false, error: "Receipt image is missing or too large." };
    }
    const today = /^\d{4}-\d{2}-\d{2}$/.test(body.today ?? "")
        ? body.today : null;
    return { ok: true, mimeType, imageBase64, today };
}

export function validateReceiptDraft(value) {
    const draft = validateDraftEntry({
        ...value,
        type: "expense",
        name: value?.merchant || value?.name || "Receipt expense"
    });
    if (!draft) return null;
    return {
        ...draft,
        merchant: typeof value.merchant === "string"
            ? value.merchant.trim().slice(0, 100) : ""
    };
}

export function validateReminderBody(body) {
    if (!body || typeof body !== "object") {
        return { ok: false, error: "Request body must be a JSON object." };
    }
    // Figures only: the customer name is inserted client-side and
    // never sent to the gateway or the model.
    const amountRemaining = Number(body.amountRemaining);
    if (!Number.isFinite(amountRemaining) || amountRemaining <= 0) {
        return { ok: false, error: "A positive remaining amount is required." };
    }
    const daysOverdue = Math.max(0, Math.min(3650,
        Math.floor(Number(body.daysOverdue) || 0)));
    const tone = ["polite", "firm"].includes(body.tone)
        ? body.tone : "polite";
    return { ok: true, amountRemaining, daysOverdue, tone };
}

export function validateReminder(value) {
    if (!value || typeof value !== "object") return null;
    const message = typeof value.message === "string"
        ? value.message.trim() : "";
    if (!message || message.length > 1000) return null;
    if (!message.includes("{name}")) return null;
    return { message };
}
