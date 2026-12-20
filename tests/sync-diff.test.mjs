// Run: node --test tests/sync-diff.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { computeChanges } from "../sync-diff.js";

const tx = (id, amount = 100) => ({
    id, name: "Sale", amount, type: "income",
    category: "Sales", payment: "Cash", date: "2026-12-20"
});
const snap = (transactions = [], extra = {}) => ({
    transactions, debts: [], budgets: [],
    settings: { name: "My Business", budget: 50000 }, ...extra
});

test("no change produces an empty diff", () => {
    const changes = computeChanges(snap([tx(1)]), snap([tx(1)]));
    assert.equal(changes.isEmpty, true);
});

test("only the changed record is upserted", () => {
    const changes = computeChanges(
        snap([tx(1), tx(2)]), snap([tx(1), tx(2, 250)]));
    assert.deepEqual(changes.transactions.upserts.map(u => u.id), ["2"]);
    assert.deepEqual(changes.transactions.deletes, []);
});

test("new record is upserted, existing ones untouched", () => {
    const changes = computeChanges(snap([tx(1)]), snap([tx(1), tx(2)]));
    assert.deepEqual(changes.transactions.upserts.map(u => u.id), ["2"]);
    assert.deepEqual(changes.transactions.deletes, []);
});

test("record removed locally is deleted only if it was in the baseline", () => {
    const changes = computeChanges(snap([tx(1), tx(2)]), snap([tx(1)]));
    assert.deepEqual(changes.transactions.deletes, ["2"]);
});

test("stale tab cannot delete records it never loaded", () => {
    // Tab A loaded [1]. Another device added 2 in Firestore.
    // Tab A then adds 3 and syncs with baseline [1] -> next [1, 3].
    // Record 2 is absent from both, so it must not be deleted.
    const changes = computeChanges(snap([tx(1)]), snap([tx(1), tx(3)]));
    assert.deepEqual(changes.transactions.deletes, []);
    assert.deepEqual(changes.transactions.upserts.map(u => u.id), ["3"]);
});

test("first sync with no baseline never deletes", () => {
    const changes = computeChanges(null, snap([tx(1)]));
    assert.deepEqual(changes.transactions.deletes, []);
    assert.equal(changes.transactions.upserts.length, 1);
});

test("settings sync only when changed", () => {
    assert.equal(computeChanges(snap(), snap()).settings, null);
    const changed = computeChanges(
        snap(), snap([], { settings: { name: "Shop", budget: 60000 } }));
    assert.equal(changed.settings.name, "Shop");
});

test("budgets are keyed by lowercase category", () => {
    const before = snap([], { budgets: [{ category: "Rent", limit: 12000 }] });
    const after = snap([], { budgets: [{ category: "Rent", limit: 15000 }] });
    const changes = computeChanges(before, after);
    assert.deepEqual(changes.budgets.upserts.map(u => u.id), ["rent"]);
    assert.deepEqual(changes.budgets.deletes, []);
});

test("key order does not create false changes", () => {
    const a = tx(1);
    const b = Object.fromEntries(Object.entries(tx(1)).reverse());
    assert.equal(computeChanges(snap([a]), snap([b])).isEmpty, true);
});
