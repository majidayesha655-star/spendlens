
import { db } from "./firebase.js";

import {
    collection,
    doc,
    getDocs,
    getDoc,
    writeBatch
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

import { computeChanges } from "./sync-diff.js";

const DEFAULT_BUDGETS = [
    { category: "Inventory", limit: 25000 },
    { category: "Transport", limit: 10000 },
    { category: "Bills", limit: 8000 },
    { category: "Rent", limit: 12000 }
];

const DEFAULT_SETTINGS = { name: "My Business", budget: 50000 };
const BATCH_LIMIT = 450; // Firestore hard limit is 500 operations per batch.

function requireUid(uid) {
    if (!uid || typeof uid !== "string") {
        throw new Error("A valid authenticated user ID is required.");
    }
}

// --- Normalization -------------------------------------------------------
// Existing records are preserved. Normalization only coerces types so a
// legacy or malformed document cannot crash rendering (for example a
// missing date or an amount stored as text). Nothing is invented: unknown
// amounts become 0 and unknown dates become "" rather than fake values.

function toAmount(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? amount : 0;
}

function toDateString(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? value
        : "";
}

function toText(value, fallback = "") {
    return typeof value === "string" && value.trim() ? value : fallback;
}

function normalizeTransaction(item, docId) {
    const raw = item && typeof item === "object" ? item : {};
    return {
        ...raw,
        id: raw.id ?? docId,
        name: toText(raw.name, "Untitled"),
        amount: toAmount(raw.amount),
        type: raw.type === "income" ? "income" : "expense",
        category: toText(raw.category, "Other"),
        payment: toText(raw.payment, "Cash"),
        date: toDateString(raw.date)
    };
}

function normalizeDebt(item, docId) {
    const raw = item && typeof item === "object" ? item : {};
    return {
        ...raw,
        id: raw.id ?? docId,
        name: toText(raw.name, "Untitled"),
        phone: typeof raw.phone === "string" ? raw.phone : "",
        amount: toAmount(raw.amount),
        due: toDateString(raw.due),
        payments: (Array.isArray(raw.payments) ? raw.payments : [])
            .filter(payment => payment && typeof payment === "object")
            .map(payment => ({
                ...payment,
                amount: toAmount(payment.amount),
                date: toDateString(payment.date)
            }))
    };
}

function normalizeBudget(item) {
    const raw = item && typeof item === "object" ? item : {};
    return {
        ...raw,
        category: toText(raw.category, "Other"),
        limit: toAmount(raw.limit)
    };
}

function normalizeSettings(item) {
    const raw = item && typeof item === "object" ? item : {};
    const budget = toAmount(raw.budget);
    return {
        ...raw,
        name: toText(raw.name, DEFAULT_SETTINGS.name),
        budget: budget > 0 ? budget : DEFAULT_SETTINGS.budget
    };
}

// Load financial records belonging to one authenticated user.
// Transactions are returned newest first so "Recent Transactions" is
// correct regardless of Firestore document order.
export async function loadUserData(uid) {
    requireUid(uid);

    const userPath = `users/${uid}`;

    const [
        transactionSnap,
        debtSnap,
        budgetSnap,
        settingsSnap
    ] = await Promise.all([
        getDocs(collection(db, userPath, "transactions")),
        getDocs(collection(db, userPath, "debts")),
        getDocs(collection(db, userPath, "budgets")),
        getDoc(doc(db, userPath, "settings", "profile"))
    ]);

    const transactions = transactionSnap.docs
        .map(item => normalizeTransaction(item.data(), item.id))
        .sort((a, b) =>
            b.date.localeCompare(a.date) ||
            String(b.id).localeCompare(String(a.id)));

    const debts = debtSnap.docs
        .map(item => normalizeDebt(item.data(), item.id))
        .sort((a, b) =>
            (a.due || "9999-12-31").localeCompare(b.due || "9999-12-31"));

    const budgets = budgetSnap.empty
        ? DEFAULT_BUDGETS.map(item => ({ ...item }))
        : budgetSnap.docs
            .map(item => normalizeBudget(item.data()))
            .sort((a, b) => a.category.localeCompare(b.category));

    return {
        transactions,
        debts,
        budgets,
        settings: settingsSnap.exists()
            ? normalizeSettings(settingsSnap.data())
            : { ...DEFAULT_SETTINGS }
    };
}

// --- Per-record sync -----------------------------------------------------
// Only changed records are written, in atomic batches. A record is deleted
// only when it existed in this session's previously synced snapshot and was
// removed locally (see sync-diff.js). The old behaviour — re-reading each
// collection and deleting every document absent from the local snapshot —
// is gone, so a stale tab can no longer delete newer records.

export async function applyUserChanges(uid, changes) {
    requireUid(uid);
    if (!changes || changes.isEmpty) return { writes: 0 };

    const now = Date.now();
    const operations = [];

    for (const name of ["transactions", "debts", "budgets"]) {
        for (const { id, data } of changes[name].upserts) {
            operations.push({
                ref: doc(db, `users/${uid}`, name, id),
                data: {
                    ...data,
                    createdAt: data.createdAt ?? now,
                    updatedAt: now
                }
            });
        }
        for (const id of changes[name].deletes) {
            operations.push({
                ref: doc(db, `users/${uid}`, name, id),
                data: null
            });
        }
    }

    if (changes.settings !== null) {
        operations.push({
            ref: doc(db, `users/${uid}`, "settings", "profile"),
            data: { ...changes.settings, updatedAt: now }
        });
    }

    for (let start = 0; start < operations.length; start += BATCH_LIMIT) {
        const batch = writeBatch(db);
        for (const operation of operations.slice(start, start + BATCH_LIMIT)) {
            if (operation.data === null) {
                batch.delete(operation.ref);
            } else {
                batch.set(operation.ref, operation.data);
            }
        }
        await batch.commit();
    }

    return { writes: operations.length };
}

// Backwards-compatible entry point. With a previous snapshot it syncs only
// the diff; without one it upserts and never deletes.
export async function saveUserData(uid, data, previous = null) {
    requireUid(uid);
    return applyUserChanges(uid, computeChanges(previous, data));
}
