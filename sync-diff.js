// SpendLens Phase 1: pure diff logic for per-record Firestore sync.
// No Firebase imports here, so this file is unit-testable in Node.
//
// Safety property: a record is only deleted when it was present in the
// previously synced snapshot for THIS session and is absent from the new
// snapshot. Records created by another tab/device after this session loaded
// are never in the previous snapshot, so they can never be deleted by a
// stale session. This replaces the old full-collection rewrite, which
// deleted every Firestore document missing from the local snapshot.

function stableStringify(value) {
    if (value === null || typeof value !== "object") {
        return JSON.stringify(value) ?? "null";
    }
    if (Array.isArray(value)) {
        return "[" + value.map(stableStringify).join(",") + "]";
    }
    const keys = Object.keys(value).sort();
    return "{" + keys
        .map(key => JSON.stringify(key) + ":" + stableStringify(value[key]))
        .join(",") + "}";
}

export function transactionDocId(item) {
    return item?.id == null ? null : String(item.id);
}

export function debtDocId(item) {
    return item?.id == null ? null : String(item.id);
}

export function budgetDocId(item) {
    if (!item?.category || !String(item.category).trim()) return null;
    return encodeURIComponent(String(item.category).trim().toLowerCase());
}

function diffCollection(previousItems, nextItems, getDocId) {
    const previous = new Map();
    for (const item of previousItems ?? []) {
        const id = getDocId(item);
        if (id) previous.set(id, item);
    }

    const upserts = [];
    const seen = new Set();
    for (const item of nextItems ?? []) {
        const id = getDocId(item);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const before = previous.get(id);
        if (!before || stableStringify(before) !== stableStringify(item)) {
            upserts.push({ id, data: item });
        }
    }

    const deletes = [];
    for (const id of previous.keys()) {
        if (!seen.has(id)) deletes.push(id);
    }

    return { upserts, deletes };
}

// previous: last snapshot confirmed synced for this session (or null).
// next: current in-memory snapshot from the dashboard.
// When previous is null (first sync of a session with no baseline),
// nothing is ever deleted.
export function computeChanges(previous, next) {
    const baseline = previous ?? {
        transactions: [],
        debts: [],
        budgets: [],
        settings: null
    };

    const settingsChanged =
        stableStringify(baseline.settings ?? null) !==
        stableStringify(next?.settings ?? null);

    return {
        transactions: diffCollection(
            baseline.transactions, next?.transactions, transactionDocId),
        debts: diffCollection(
            baseline.debts, next?.debts, debtDocId),
        budgets: diffCollection(
            baseline.budgets, next?.budgets, budgetDocId),
        settings: settingsChanged ? (next?.settings ?? null) : null,
        get isEmpty() {
            return !this.transactions.upserts.length &&
                !this.transactions.deletes.length &&
                !this.debts.upserts.length &&
                !this.debts.deletes.length &&
                !this.budgets.upserts.length &&
                !this.budgets.deletes.length &&
                this.settings === null;
        }
    };
}

export function cloneSnapshot(data) {
    return data == null ? null : JSON.parse(JSON.stringify(data));
}
