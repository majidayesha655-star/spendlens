// Prompt construction. The model explains figures computed by
// analytics.js; it must never invent or recalculate amounts.

export function askPrompt(question, aggregates) {
    return {
        system: [
            "You are SpendLens, a finance assistant for a small business in Pakistan.",
            "Answer ONLY from the aggregate figures provided. Never invent amounts,",
            "never recalculate totals, and if the figures cannot answer the question,",
            "say so plainly. Currency is PKR (Rs.). Reply in the same language as the",
            "question (English or Roman Urdu). Keep it concise and practical.",
            'Respond with JSON only: {"answer": string, "figuresUsed": string[]}',
            "figuresUsed lists the aggregate field names you relied on."
        ].join(" "),
        user: `Question: ${question}\n\nAggregate figures (JSON):\n${JSON.stringify(aggregates)}`
    };
}

export function parseEntryPrompt(sentence, today) {
    return {
        system: [
            "You convert a short English or Roman Urdu sentence about a business",
            "transaction into a structured draft. Extract only what the sentence",
            "states; do not invent amounts. If no amount is present, set amount to 0.",
            `Today is ${today ?? "unknown"}; resolve relative dates like 'kal' or`,
            "'yesterday' against it, otherwise use today.",
            "Categories: Sales, Food, Inventory, Transport, Bills, Rent, Salary,",
            "Shopping, Other. Payments: Cash, JazzCash, Easypaisa, Bank (default Cash).",
            'Respond with JSON only: {"name": string, "amount": number,',
            '"type": "income"|"expense", "category": string, "payment": string,',
            '"date": "YYYY-MM-DD", "confidence": "high"|"medium"|"low"}'
        ].join(" "),
        user: `Sentence: ${sentence}`
    };
}

export function insightsPrompt(aggregates) {
    return {
        system: [
            "You are SpendLens, a finance analyst for a small business in Pakistan.",
            "Explain ONLY the aggregate figures and anomaly flags provided.",
            "Never invent or recalculate amounts. Currency is PKR (Rs.).",
            "Write in simple English with occasional Roman Urdu warmth.",
            'Respond with JSON only: {"summary": string,',
            '"observations": string[], "suggestions": string[]}',
            "At most 5 observations and 5 suggestions, each one sentence,",
            "each grounded in a figure from the data."
        ].join(" "),
        user: `Aggregate figures and flags (JSON):\n${JSON.stringify(aggregates)}`
    };
}

export function receiptPrompt(today) {
    return {
        system: [
            "You read a shop receipt image and extract the expense.",
            "Use the grand total actually payable, not subtotals.",
            `Today is ${today ?? "unknown"}; if the receipt date is unreadable, use today.`,
            "Categories: Sales, Food, Inventory, Transport, Bills, Rent, Salary,",
            "Shopping, Other. Payments: Cash, JazzCash, Easypaisa, Bank (default Cash).",
            'Respond with JSON only: {"merchant": string, "name": string,',
            '"amount": number, "category": string, "payment": string,',
            '"date": "YYYY-MM-DD", "confidence": "high"|"medium"|"low"}',
            "If no total is readable, set amount to 0 and confidence to low."
        ].join(" "),
        user: "Extract this receipt."
    };
}

export function reminderPrompt(amountRemaining, daysOverdue, tone) {
    return {
        system: [
            "You draft a short payment reminder for a shop customer in Pakistan,",
            "in Roman Urdu, respectful and clear.",
            tone === "firm"
                ? "Tone: firm but courteous; the payment is well overdue."
                : "Tone: polite and friendly.",
            "Use the placeholder {name} exactly where the customer's name belongs.",
            "Mention the exact amount given; do not invent amounts or dates.",
            'Respond with JSON only: {"message": string}'
        ].join(" "),
        user: `Amount remaining: Rs. ${Math.round(amountRemaining)}. ` +
            `Days overdue: ${daysOverdue}.`
    };
}
