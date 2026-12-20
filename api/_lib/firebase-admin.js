// Firebase Admin singleton for Vercel Functions.
// The service account JSON comes only from the
// FIREBASE_SERVICE_ACCOUNT_JSON environment variable.

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function parseServiceAccount() {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) {
        const error = new Error("Firebase Admin is not configured.");
        error.code = "AI_NOT_CONFIGURED";
        throw error;
    }
    const parsed = JSON.parse(raw);
    // Vercel env values often store the PEM with escaped newlines.
    if (typeof parsed.private_key === "string") {
        parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    }
    return parsed;
}

export function adminApp() {
    if (!getApps().length) {
        initializeApp({ credential: cert(parseServiceAccount()) });
    }
    return getApps()[0];
}

// Returns the verified uid, or throws with code AI_UNAUTHORIZED.
// The uid always comes from the token, never from the request body.
export async function verifyRequestUser(req) {
    const header = req.headers?.authorization ?? "";
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) {
        const error = new Error("Sign in required.");
        error.code = "AI_UNAUTHORIZED";
        throw error;
    }
    try {
        const decoded = await getAuth(adminApp())
            .verifyIdToken(match[1].trim());
        return decoded.uid;
    } catch {
        const error = new Error("Session expired. Sign in again.");
        error.code = "AI_UNAUTHORIZED";
        throw error;
    }
}

// Per-user daily quota in a server-only collection. Client Firestore
// rules deny aiUsage/**; only the Admin SDK can read or write it, so
// users cannot reset their own quota. Returns remaining requests.
export async function consumeQuota(uid) {
    const limit = Number(process.env.AI_DAILY_LIMIT_PER_USER) || 50;
    const day = new Date().toISOString().slice(0, 10);
    const ref = getFirestore(adminApp())
        .doc(`aiUsage/${uid}/days/${day}`);

    return getFirestore(adminApp()).runTransaction(async transaction => {
        const snapshot = await transaction.get(ref);
        const used = snapshot.exists ? (snapshot.data().count ?? 0) : 0;
        if (used >= limit) {
            const error = new Error(
                "Daily AI limit reached. Try again tomorrow.");
            error.code = "AI_QUOTA_EXCEEDED";
            throw error;
        }
        transaction.set(ref, {
            count: used + 1,
            updatedAt: new Date().toISOString()
        }, { merge: true });
        return limit - used - 1;
    });
}
