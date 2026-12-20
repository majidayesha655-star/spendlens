// Run: node --test tests/analytics.test.mjs
// All fixtures below are synthetic test data. They are never written
// to any user account.
import test from "node:test";
import assert from "node:assert/strict";
import {
    periodRange, summarize, monthlySeries, budgetStatus,
    udhaarSummary, detectAnomalies, forecastInputs, aiAggregatePayload
} from "../analytics.js";

const TODAY = "2026-12-20";
const tx = (date, type, amount, category = "Sales", payment = "Cash", name = "Entry") =>
    ({ id: `${date}-${amount}-${name}`, date, type, amount, category, payment, name });

const SAMPLE = [
    tx("2026-12-01", "income", 10000),
    tx("2026-12-05", "income", 5000, "Sales", "JazzCash"),
    tx("2026-12-03", "expense", 4000, "Inventory"),
    tx("2026-12-10", "expense", 1000, "Transport", "Cash"),
    tx("2026-11-15", "income", 8000),
    tx("2026-11-20", "expense", 3000, "Inventory"),
    tx("bad-date", "income", 99999)
];

test("periodRange handles month boundaries", () => {
    assert.deepEqual(periodRange("this-month", TODAY),
        { from: "2026-12-01", to: "2026-12-31" });
    assert.deepEqual(periodRange("last-month", "2026-01-15"),
        { from: "2025-12-01", to: "2025-12-31" });
    assert.deepEqual(periodRange("last-3-months", TODAY),
        { from: "2026-10-01", to: "2026-12-31" });
    assert.deepEqual(periodRange("all", TODAY), { from: null, to: null });
});

test("summarize matches hand-computed totals and ignores bad dates", () => {
    const all = summarize(SAMPLE);
    assert.equal(all.income, 23000);
    assert.equal(all.expenses, 8000);
    assert.equal(all.net, 15000);
    assert.equal(all.expensesByCategory.Inventory, 7000);
    assert.equal(all.incomeByPayment.JazzCash, 5000);

    const december = summarize(SAMPLE, periodRange("this-month", TODAY));
    assert.equal(december.income, 15000);
    assert.equal(december.expenses, 5000);
    assert.equal(december.net, 10000);
});

test("monthlySeries is oldest-first and sums correctly", () => {
    const series = monthlySeries(SAMPLE, 6, TODAY);
    assert.equal(series.length, 6);
    assert.equal(series.at(-1).key, "2026-12");
    assert.equal(series.at(-1).net, 10000);
    assert.equal(series.at(-2).key, "2026-11");
    assert.equal(series.at(-2).net, 5000);
});

test("budgetStatus computes percent and projection", () => {
    const status = budgetStatus(
        [{ category: "Inventory", limit: 5000 }],
        SAMPLE, { budget: 10000 }, TODAY);
    assert.equal(status.monthExpenses, 5000);
    assert.equal(status.overall.percentUsed, 50);
    const inventory = status.categories[0];
    assert.equal(inventory.spent, 4000);
    assert.equal(inventory.percentUsed, 80);
    assert.equal(inventory.status, "near-limit");
    assert.ok(inventory.projectedMonthEnd > 4000);
});

test("udhaarSummary ages overdue amounts", () => {
    const debts = [
        { name: "A", amount: 10000, due: "2026-12-25", payments: [{ amount: 4000, date: "2026-12-01" }] },
        { name: "B", amount: 3000, due: "2026-12-01", payments: [] },
        { name: "C", amount: 2000, due: "2026-09-01", payments: [] },
        { name: "D", amount: 1000, due: "2026-11-01", payments: [{ amount: 1000, date: "2026-11-02" }] }
    ];
    const summary = udhaarSummary(debts, TODAY);
    assert.equal(summary.outstanding, 11000);
    assert.equal(summary.overdue, 5000);
    assert.equal(summary.collected, 5000);
    assert.equal(summary.aging.current, 6000);
    assert.equal(summary.aging.overdue1To30, 3000);
    assert.equal(summary.aging.overdue60Plus, 2000);
    assert.equal(summary.openCount, 3);
});

test("detectAnomalies flags budget and largest category with figures", () => {
    const flags = detectAnomalies(
        SAMPLE, [{ category: "Inventory", limit: 3000 }],
        { budget: 10000 }, TODAY);
    const exceeded = flags.find(f => f.type === "budget-exceeded");
    assert.ok(exceeded);
    assert.equal(exceeded.figures.spent, 4000);
    const largest = flags.find(f => f.type === "largest-expense-category");
    assert.equal(largest.category, "Inventory");
});

test("forecastInputs average matches existing report behaviour", () => {
    const inputs = forecastInputs(SAMPLE, TODAY);
    assert.equal(inputs.monthsWithData, 2);
    assert.equal(inputs.averageMonthlyNet, 7500);
});

test("aiAggregatePayload contains no names or phone numbers", () => {
    const payload = aiAggregatePayload({
        transactions: SAMPLE,
        debts: [{ name: "Secret Customer", phone: "03001234567", amount: 5000, due: "2026-12-01", payments: [] }],
        budgets: [{ category: "Inventory", limit: 5000 }],
        settings: { name: "My Business", budget: 10000 }
    }, TODAY);
    const text = JSON.stringify(payload);
    assert.ok(!text.includes("Secret Customer"));
    assert.ok(!text.includes("03001234567"));
    assert.equal(payload.udhaar.outstanding, 5000);
    assert.equal(payload.thisMonth.net, 10000);
});

test("empty data is safe", () => {
    assert.equal(summarize([]).net, 0);
    assert.equal(udhaarSummary([], TODAY).outstanding, 0);
    assert.deepEqual(detectAnomalies([], [], {}, TODAY), []);
});

import { forecastScenarios } from "../analytics.js";

test("forecastScenarios produces ordered scenarios", () => {
    const data = [
        tx("2026-09-10", "income", 10000), tx("2026-09-12", "expense", 6000),
        tx("2026-10-10", "income", 12000), tx("2026-10-12", "expense", 6000),
        tx("2026-11-10", "income", 14000), tx("2026-11-12", "expense", 6000),
        tx("2026-12-10", "income", 15000), tx("2026-12-12", "expense", 5000)
    ];
    const f = forecastScenarios(data, TODAY);
    assert.ok(f.conservative <= f.base && f.base <= f.optimistic);
    assert.ok(f.trendPerMonth > 0);
    assert.equal(f.monthsWithData, 4);
});

test("forecastScenarios is safe with no data", () => {
    const f = forecastScenarios([], TODAY);
    assert.equal(f.base, 0);
    assert.equal(f.confidence, "low");
});
