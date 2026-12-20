// SpendLens Phase 2A: deterministic analytics engine.
// Pure and dependency-free: runs in the browser and in Vercel Functions.
// Every number the AI later explains is computed here, never by a model.
// Dates are local-calendar strings (YYYY-MM-DD); no timezone conversion.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value) {
    return typeof value === "string" && DATE_RE.test(value);
}

export function monthKeyOf(dateString) {
    return isValidDateString(dateString) ? dateString.slice(0, 7) : "";
}

export function todayString(now = new Date()) {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function shiftMonth(year, monthIndex, delta) {
    const total = year * 12 + monthIndex + delta;
    return { year: Math.floor(total / 12), month: total % 12 };
}

function monthStart(year, monthIndex) {
    return `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
}

function monthEnd(year, monthIndex) {
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

// period: "all" | "this-month" | "last-month" | "last-3-months" |
//         "last-6-months" | "last-12-months" | { from, to }
export function periodRange(period, today = todayString()) {
    if (period && typeof period === "object") {
        return {
            from: isValidDateString(period.from) ? period.from : null,
            to: isValidDateString(period.to) ? period.to : null
        };
    }
    if (!period || period === "all" || !isValidDateString(today)) {
        return { from: null, to: null };
    }
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7)) - 1;

    if (period === "this-month") {
        return { from: monthStart(year, month), to: monthEnd(year, month) };
    }
    if (period === "last-month") {
        const p = shiftMonth(year, month, -1);
        return { from: monthStart(p.year, p.month), to: monthEnd(p.year, p.month) };
    }
    const match = /^last-(\d+)-months$/.exec(period);
    if (match) {
        const start = shiftMonth(year, month, -(Number(match[1]) - 1));
        return {
            from: monthStart(start.year, start.month),
            to: monthEnd(year, month)
        };
    }
    return { from: null, to: null };
}

export function inRange(dateString, range) {
    if (!isValidDateString(dateString)) return false;
    if (range?.from && dateString < range.from) return false;
    if (range?.to && dateString > range.to) return false;
    return true;
}

function amountOf(item) {
    const amount = Number(item?.amount);
    return Number.isFinite(amount) ? amount : 0;
}

function addTo(map, key, amount) {
    const name = typeof key === "string" && key.trim() ? key : "Other";
    map[name] = (map[name] ?? 0) + amount;
}

export function summarize(transactions, range = { from: null, to: null }) {
    const result = {
        income: 0,
        expenses: 0,
        net: 0,
        count: 0,
        incomeCount: 0,
        expenseCount: 0,
        averageIncome: 0,
        averageExpense: 0,
        incomeByCategory: {},
        expensesByCategory: {},
        incomeByPayment: {},
        expensesByPayment: {},
        largestExpense: null,
        largestIncome: null
    };

    for (const tx of transactions ?? []) {
        if (!inRange(tx?.date, range)) continue;
        const amount = amountOf(tx);
        result.count += 1;
        if (tx.type === "income") {
            result.income += amount;
            result.incomeCount += 1;
            addTo(result.incomeByCategory, tx.category, amount);
            addTo(result.incomeByPayment, tx.payment, amount);
            if (!result.largestIncome || amount > result.largestIncome.amount) {
                result.largestIncome = { name: tx.name ?? "", amount, date: tx.date };
            }
        } else if (tx.type === "expense") {
            result.expenses += amount;
            result.expenseCount += 1;
            addTo(result.expensesByCategory, tx.category, amount);
            addTo(result.expensesByPayment, tx.payment, amount);
            if (!result.largestExpense || amount > result.largestExpense.amount) {
                result.largestExpense = { name: tx.name ?? "", amount, date: tx.date };
            }
        }
    }

    result.net = result.income - result.expenses;
    result.averageIncome = result.incomeCount
        ? result.income / result.incomeCount : 0;
    result.averageExpense = result.expenseCount
        ? result.expenses / result.expenseCount : 0;
    return result;
}

// Oldest-first monthly series ending with today's month.
export function monthlySeries(transactions, months = 6, today = todayString()) {
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7)) - 1;
    const series = [];

    for (let i = months - 1; i >= 0; i -= 1) {
        const p = shiftMonth(year, month, -i);
        const key = `${p.year}-${String(p.month + 1).padStart(2, "0")}`;
        const label = new Date(p.year, p.month, 1)
            .toLocaleDateString("en", { month: "short" });
        series.push({ key, label, income: 0, expenses: 0, net: 0 });
    }

    const byKey = new Map(series.map(entry => [entry.key, entry]));
    for (const tx of transactions ?? []) {
        const entry = byKey.get(monthKeyOf(tx?.date));
        if (!entry) continue;
        if (tx.type === "income") entry.income += amountOf(tx);
        else if (tx.type === "expense") entry.expenses += amountOf(tx);
    }
    for (const entry of series) entry.net = entry.income - entry.expenses;
    return series;
}

export function budgetStatus(budgets, transactions, settings, today = todayString()) {
    const range = periodRange("this-month", today);
    const month = summarize(transactions, range);
    const dayOfMonth = Number(today.slice(8, 10)) || 1;
    const daysInMonth = Number(range.to.slice(8, 10)) || 30;
    const elapsedRatio = Math.min(1, dayOfMonth / daysInMonth);

    const categories = (budgets ?? []).map(budget => {
        const limit = Number(budget?.limit) || 0;
        const spent = month.expensesByCategory[budget?.category] ?? 0;
        return {
            category: budget?.category ?? "Other",
            limit,
            spent,
            remaining: limit - spent,
            percentUsed: limit > 0 ? (spent / limit) * 100 : 0,
            projectedMonthEnd: elapsedRatio > 0 ? spent / elapsedRatio : spent,
            status: limit > 0 && spent > limit ? "exceeded"
                : limit > 0 && spent >= limit * 0.8 ? "near-limit"
                : "within"
        };
    });

    const overallLimit = Number(settings?.budget) || 0;
    return {
        monthExpenses: month.expenses,
        overall: {
            limit: overallLimit,
            spent: month.expenses,
            remaining: overallLimit - month.expenses,
            percentUsed: overallLimit > 0
                ? (month.expenses / overallLimit) * 100 : 0,
            projectedMonthEnd: elapsedRatio > 0
                ? month.expenses / elapsedRatio : month.expenses
        },
        categories
    };
}

export function paidAmount(debt) {
    return (Array.isArray(debt?.payments) ? debt.payments : [])
        .reduce((sum, payment) => sum + amountOf(payment), 0);
}

export function remainingAmount(debt) {
    return Math.max(0, amountOf(debt) - paidAmount(debt));
}

function daysBetween(fromDate, toDate) {
    const ms = Date.parse(toDate + "T00:00:00") -
        Date.parse(fromDate + "T00:00:00");
    return Number.isFinite(ms) ? Math.round(ms / 86400000) : 0;
}

// Names are included for client-side display only. The AI gateway
// contract sends totals/counts/aging, never names or phone numbers.
export function udhaarSummary(debts, today = todayString()) {
    const aging = { current: 0, overdue1To30: 0, overdue31To60: 0, overdue60Plus: 0 };
    let outstanding = 0;
    let overdue = 0;
    let collected = 0;
    let openCount = 0;

    const debtors = [];
    for (const debt of debts ?? []) {
        const remaining = remainingAmount(debt);
        collected += paidAmount(debt);
        if (remaining <= 0) continue;
        openCount += 1;
        outstanding += remaining;
        const daysOverdue = isValidDateString(debt?.due)
            ? daysBetween(debt.due, today) : 0;
        if (daysOverdue > 0) {
            overdue += remaining;
            if (daysOverdue <= 30) aging.overdue1To30 += remaining;
            else if (daysOverdue <= 60) aging.overdue31To60 += remaining;
            else aging.overdue60Plus += remaining;
        } else {
            aging.current += remaining;
        }
        debtors.push({
            name: debt?.name ?? "",
            remaining,
            due: debt?.due ?? "",
            daysOverdue: Math.max(0, daysOverdue)
        });
    }

    debtors.sort((a, b) => b.remaining - a.remaining);
    return {
        outstanding,
        overdue,
        collected,
        customerCount: (debts ?? []).length,
        openCount,
        aging,
        topDebtors: debtors.slice(0, 5)
    };
}

// Deterministic flags with exact figures. AI narrates these later;
// it never decides whether something is anomalous.
export function detectAnomalies(transactions, budgets, settings, today = todayString()) {
    const flags = [];
    const current = summarize(transactions, periodRange("this-month", today));
    const trailing = monthlySeries(transactions, 4, today).slice(0, 3);
    const trailingMonths = trailing.filter(m => m.income || m.expenses);

    if (current.net < 0) {
        flags.push({
            type: "negative-month",
            severity: "warning",
            figures: { income: current.income, expenses: current.expenses, net: current.net }
        });
    }

    if (trailingMonths.length) {
        const avgExpenses = trailingMonths
            .reduce((sum, m) => sum + m.expenses, 0) / trailingMonths.length;
        if (avgExpenses > 0 && current.expenses > avgExpenses * 1.5) {
            flags.push({
                type: "expense-spike",
                severity: "warning",
                figures: { currentExpenses: current.expenses, averageExpenses: avgExpenses }
            });
        }
        const avgIncome = trailingMonths
            .reduce((sum, m) => sum + m.income, 0) / trailingMonths.length;
        if (avgIncome > 0 && current.income < avgIncome * 0.5) {
            flags.push({
                type: "income-drop",
                severity: "warning",
                figures: { currentIncome: current.income, averageIncome: avgIncome }
            });
        }
    }

    const status = budgetStatus(budgets, transactions, settings, today);
    for (const category of status.categories) {
        if (category.status === "exceeded") {
            flags.push({
                type: "budget-exceeded",
                severity: "warning",
                category: category.category,
                figures: { spent: category.spent, limit: category.limit }
            });
        } else if (category.status === "near-limit") {
            flags.push({
                type: "budget-near-limit",
                severity: "info",
                category: category.category,
                figures: {
                    spent: category.spent,
                    limit: category.limit,
                    projectedMonthEnd: category.projectedMonthEnd
                }
            });
        }
    }

    const biggest = Object.entries(current.expensesByCategory)
        .sort((a, b) => b[1] - a[1])[0];
    if (biggest && current.expenses > 0) {
        flags.push({
            type: "largest-expense-category",
            severity: "info",
            category: biggest[0],
            figures: {
                amount: biggest[1],
                shareOfExpenses: biggest[1] / current.expenses
            }
        });
    }

    return flags;
}

// Inputs for Phase 4 forecasting. Average uses only months that have
// recorded activity, matching the existing report behaviour.
export function forecastInputs(transactions, today = todayString()) {
    const series = monthlySeries(transactions, 12, today)
        .filter(m => m.income || m.expenses);
    const monthsWithData = new Set(
        (transactions ?? [])
            .map(tx => monthKeyOf(tx?.date))
            .filter(Boolean)
    ).size;
    const all = summarize(transactions);
    const averageMonthlyNet = all.net / Math.max(1, monthsWithData);

    let trendPerMonth = 0;
    if (series.length >= 2) {
        const n = series.length;
        const meanX = (n - 1) / 2;
        const meanY = series.reduce((sum, m) => sum + m.net, 0) / n;
        let numerator = 0;
        let denominator = 0;
        series.forEach((entry, index) => {
            numerator += (index - meanX) * (entry.net - meanY);
            denominator += (index - meanX) ** 2;
        });
        trendPerMonth = denominator ? numerator / denominator : 0;
    }

    return { series, monthsWithData, averageMonthlyNet, trendPerMonth };
}

// Aggregate payload for the AI gateway: figures only, no names,
// no phone numbers, no transaction descriptions.
export function aiAggregatePayload(data, today = todayString()) {
    const transactions = data?.transactions ?? [];
    const strip = summary => ({
        income: summary.income,
        expenses: summary.expenses,
        net: summary.net,
        count: summary.count,
        incomeByCategory: summary.incomeByCategory,
        expensesByCategory: summary.expensesByCategory,
        expensesByPayment: summary.expensesByPayment
    });
    const udhaar = udhaarSummary(data?.debts, today);
    return {
        currency: "PKR",
        today,
        allTime: strip(summarize(transactions)),
        thisMonth: strip(summarize(transactions, periodRange("this-month", today))),
        lastMonth: strip(summarize(transactions, periodRange("last-month", today))),
        monthlySeries: monthlySeries(transactions, 6, today),
        budgets: budgetStatus(data?.budgets, transactions, data?.settings, today),
        udhaar: {
            outstanding: udhaar.outstanding,
            overdue: udhaar.overdue,
            collected: udhaar.collected,
            openCount: udhaar.openCount,
            aging: udhaar.aging
        },
        anomalies: detectAnomalies(
            transactions, data?.budgets, data?.settings, today)
    };
}

// Scenario forecast for next month's net result. Deterministic:
// base = average monthly net + trend; spread = one standard
// deviation of monthly net. With under two months of data the
// scenarios collapse to the average and confidence is low.
export function forecastScenarios(transactions, today = todayString()) {
    const inputs = forecastInputs(transactions, today);
    const nets = inputs.series.map(entry => entry.net);
    const base = inputs.averageMonthlyNet + inputs.trendPerMonth;
    let spread = 0;
    if (nets.length >= 2) {
        const mean = nets.reduce((sum, n) => sum + n, 0) / nets.length;
        spread = Math.sqrt(
            nets.reduce((sum, n) => sum + (n - mean) ** 2, 0) / nets.length);
    }
    return {
        base,
        conservative: base - spread,
        optimistic: base + spread,
        spread,
        monthsWithData: inputs.monthsWithData,
        trendPerMonth: inputs.trendPerMonth,
        confidence: inputs.monthsWithData >= 6 ? "medium"
            : inputs.monthsWithData >= 3 ? "low-medium" : "low"
    };
}
