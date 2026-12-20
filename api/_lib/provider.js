// Provider adapter over plain fetch — no provider SDK, no lock-in.
// Selected by AI_PROVIDER (gemini | openai). Keys come only from
// server environment variables and are never logged or returned.

const TIMEOUT_MS = 20000;
const MAX_OUTPUT_TOKENS = 800;

export function providerConfig(env = process.env) {
    return {
        provider: (env.AI_PROVIDER || "gemini").toLowerCase(),
        apiKey: env.AI_API_KEY || "",
        model: env.AI_MODEL || "gemini-3.1-flash-lite",
        enabled: env.AI_ENABLED !== "false"
    };
}

async function fetchJson(url, options, fetchImpl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const response = await fetchImpl(url, {
            ...options,
            signal: controller.signal
        });
        const text = await response.text();
        let data = null;
        try { data = JSON.parse(text); } catch { /* handled below */ }
        if (!response.ok) {
            const error = new Error(
                `AI provider returned ${response.status}.`);
            error.status = response.status;
            throw error;
        }
        if (!data) throw new Error("AI provider returned invalid JSON.");
        return data;
    } finally {
        clearTimeout(timer);
    }
}

function parseModelJson(text) {
    if (typeof text !== "string") return null;
    const cleaned = text.trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
    try { return JSON.parse(cleaned); } catch { return null; }
}

async function callGemini(config, system, user, fetchImpl, image = null) {
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
        `${encodeURIComponent(config.model)}:generateContent`;
    const data = await fetchJson(url, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": config.apiKey
        },
        body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{
                role: "user",
                parts: [
                    { text: user },
                    ...(image ? [{
                        inlineData: {
                            mimeType: image.mimeType,
                            data: image.imageBase64
                        }
                    }] : [])
                ]
            }],
            generationConfig: {
                responseMimeType: "application/json",
                maxOutputTokens: MAX_OUTPUT_TOKENS
            }
        })
    }, fetchImpl);

    const text = data.candidates?.[0]?.content?.parts
        ?.map(part => part.text ?? "").join("");
    return {
        json: parseModelJson(text),
        usage: {
            inputTokens: data.usageMetadata?.promptTokenCount ?? null,
            outputTokens: data.usageMetadata?.candidatesTokenCount ?? null
        }
    };
}

async function callOpenAi(config, system, user, fetchImpl) {
    const data = await fetchJson(
        "https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${config.apiKey}`
            },
            body: JSON.stringify({
                model: config.model,
                messages: [
                    { role: "system", content: system },
                    { role: "user", content: user }
                ],
                response_format: { type: "json_object" },
                max_tokens: MAX_OUTPUT_TOKENS
            })
        }, fetchImpl);

    return {
        json: parseModelJson(data.choices?.[0]?.message?.content),
        usage: {
            inputTokens: data.usage?.prompt_tokens ?? null,
            outputTokens: data.usage?.completion_tokens ?? null
        }
    };
}

export async function callProvider(
    { system, user, image = null },
    config = providerConfig(), fetchImpl = fetch) {
    if (!config.enabled) {
        const error = new Error("AI is disabled.");
        error.code = "AI_DISABLED";
        throw error;
    }
    if (!config.apiKey) {
        const error = new Error("AI is not configured.");
        error.code = "AI_NOT_CONFIGURED";
        throw error;
    }
    if (config.provider === "openai") {
        if (image) {
            const error = new Error(
                "Receipt vision needs the Gemini provider.");
            error.code = "AI_UNSUPPORTED";
            throw error;
        }
        return callOpenAi(config, system, user, fetchImpl);
    }
    return callGemini(config, system, user, fetchImpl, image);
}
