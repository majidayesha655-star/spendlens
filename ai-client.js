// Browser client for the AI gateway. Phase 3 wires this into the
// assistant UI; in Phase 2B it exists for preview testing, e.g. from
// the browser console after signing in:
//   const { askAi } = await import("./ai-client.js");

import { auth } from "./firebase.js";
import { aiAggregatePayload, todayString } from "./analytics.js";

async function postAi(path, payload) {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in required.");
    const idToken = await user.getIdToken();

    const response = await fetch(path, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.ok) {
        throw new Error(data?.error || "AI request failed.");
    }
    return data;
}

// data: { transactions, debts, budgets, settings } from the dashboard.
// Only aggregate figures leave the browser — see analytics.js.
export function askAi(question, data) {
    return postAi("/api/ai/ask", {
        question,
        aggregates: aiAggregatePayload(data, todayString())
    });
}

export function parseEntryAi(sentence) {
    return postAi("/api/ai/parse-entry", {
        sentence,
        today: todayString()
    });
}

export function insightsAi(data) {
    return postAi("/api/ai/insights", {
        aggregates: aiAggregatePayload(data, todayString())
    });
}

// imageBase64: resized JPEG/PNG/WebP without the data: prefix.
export function receiptAi(imageBase64, mimeType) {
    return postAi("/api/ai/receipt", {
        imageBase64,
        mimeType,
        today: todayString()
    });
}

export function reminderAi(amountRemaining, daysOverdue, tone = "polite") {
    return postAi("/api/ai/reminder", {
        amountRemaining,
        daysOverdue,
        tone
    });
}
