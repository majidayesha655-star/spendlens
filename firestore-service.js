
import { db } from "./firebase.js";

import {
    collection,
    doc,
    getDocs,
    getDoc,
    setDoc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const DEFAULT_BUDGETS = [
    { category: "Inventory", limit: 25000 },
    { category: "Transport", limit: 10000 },
    { category: "Bills", limit: 8000 },
    { category: "Rent", limit: 12000 }
];

function requireUid(uid) {
    if (!uid || typeof uid !== "string") {
        throw new Error("A valid authenticated user ID is required.");
    }
}

function cleanDebt(debt) {
    return {
        ...debt,
        payments: Array.isArray(debt.payments) ? debt.payments : []
    };
}

// Load financial records belonging to one authenticated user.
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

    return {
        transactions: transactionSnap.docs.map(item => item.data()),

        debts: debtSnap.docs.map(item =>
            cleanDebt(item.data())
        ),

        budgets: budgetSnap.empty
            ? DEFAULT_BUDGETS.map(item => ({ ...item }))
            : budgetSnap.docs.map(item => item.data()),

        settings: settingsSnap.exists()
            ? settingsSnap.data()
            : { name: "My Business", budget: 50000 }
    };
}

// Synchronize a Firestore collection with the current dashboard data.
async function syncCollection(
    uid,
    collectionName,
    items,
    getDocumentId
) {
    const target = collection(
        db,
        `users/${uid}`,
        collectionName
    );

    const existingSnap = await getDocs(target);

    const existingIds = new Set(
        existingSnap.docs.map(item => item.id)
    );

    const desiredIds = new Set();
    const writes = [];

    for (const item of items ?? []) {
        const id = getDocumentId(item);

        if (!id) continue;

        desiredIds.add(id);

        writes.push(
            setDoc(
                doc(db, `users/${uid}`, collectionName, id),
                item
            )
        );
    }

    // Remove records deleted from the dashboard.
    for (const existingId of existingIds) {
        if (!desiredIds.has(existingId)) {
            writes.push(
                deleteDoc(
                    doc(
                        db,
                        `users/${uid}`,
                        collectionName,
                        existingId
                    )
                )
            );
        }
    }

    await Promise.all(writes);
}

// Save dashboard data to the signed-in user's Firestore account.
export async function saveUserData(uid, data) {
    requireUid(uid);

    const transactions = Array.isArray(data?.transactions)
        ? data.transactions
        : [];

    const debts = Array.isArray(data?.debts)
        ? data.debts.map(cleanDebt)
        : [];

    const budgets = Array.isArray(data?.budgets)
        ? data.budgets
        : [];

    await Promise.all([
        syncCollection(
            uid,
            "transactions",
            transactions,
            item => item.id == null ? null : String(item.id)
        ),

        syncCollection(
            uid,
            "debts",
            debts,
            item => item.id == null ? null : String(item.id)
        ),

        syncCollection(
            uid,
            "budgets",
            budgets,
            item => !item.category
                ? null
                : encodeURIComponent(
                    item.category.trim().toLowerCase()
                )
        ),

        setDoc(
            doc(db, `users/${uid}`, "settings", "profile"),
            data?.settings ?? {
                name: "My Business",
                budget: 50000
            }
        )
    ]);
}
