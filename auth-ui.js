
import {
    signUp,
    login,
    monitorAuthState,
    logout,
    resetPassword
} from "./auth.js";

import {
    loadUserData,
    applyUserChanges
} from "./firestore-service.js";

import {
    computeChanges,
    cloneSnapshot
} from "./sync-diff.js";

const authContainer = document.getElementById("auth-container");
const appContainer = document.getElementById("app-container");
const loginTab = document.getElementById("login-tab");
const signupTab = document.getElementById("signup-tab");
const authForm = document.getElementById("auth-form");
const nameField = document.getElementById("name-field");
const submitButton = document.getElementById("auth-submit");
const message = document.getElementById("auth-message");
const profileEmail = document.getElementById("profile-email");

let currentMode = "login";
let activeUid = null;
let authGeneration = 0;
let dataReady = false;
let saveTimer = null;
let saveQueue = Promise.resolve();
// Last snapshot confirmed synced to Firestore in this session. Diffs are
// computed against this baseline, so records created by another tab or
// device after load can never be deleted by this session.
let lastSyncedSnapshot = null;

function setMode(mode) {
    currentMode = mode;
    const signup = mode === "signup";

    nameField.style.display = signup ? "block" : "none";
    document.getElementById("name").required = signup;
    loginTab.classList.toggle("active", !signup);
    signupTab.classList.toggle("active", signup);
    submitButton.textContent = signup ? "Create Account" : "Login";
    message.textContent = "";
}

const syncStatus = document.getElementById("sync-status");

function setSyncStatus(state, text) {
    if (!syncStatus) return;
    syncStatus.dataset.state = state;
    syncStatus.textContent = text;
    syncStatus.title = state === "error"
        ? "Click to retry syncing"
        : "Firestore sync status";
}

if (syncStatus) {
    syncStatus.addEventListener("click", () => {
        if (syncStatus.dataset.state === "error") {
            window.dispatchEvent(new CustomEvent("spendlens:datachange"));
        }
    });
}

loginTab.addEventListener("click", () => setMode("login"));
signupTab.addEventListener("click", () => setMode("signup"));

authForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    submitButton.disabled = true;
    message.textContent = "Please wait...";

    try {
        const name = document.getElementById("name")?.value ?? "";
        const result = currentMode === "signup"
            ? await signUp(email, password, name)
            : await login(email, password);

        if (!result.success) {
            message.textContent = result.error || "Authentication failed.";
        }
    } catch (error) {
        console.error("SpendLens authentication error:", error);
        message.textContent = "Something went wrong. Please try again.";
    } finally {
        submitButton.disabled = false;
    }
});

function hideDashboard() {
    appContainer.hidden = true;
    authContainer.style.display = "flex";
}

function clearActiveSession() {
    authGeneration += 1;
    activeUid = null;
    dataReady = false;
    lastSyncedSnapshot = null;
    setSyncStatus("idle", "");

    if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
    }

    window.spendLensSetUser(null);
    window.spendLensClearData();

    if (profileEmail) {
        profileEmail.textContent = "Business Account";
    }

    hideDashboard();
}

async function loadAccount(user) {
    const uid = user.uid;
    const generation = ++authGeneration;

    activeUid = uid;
    dataReady = false;
    appContainer.hidden = true;
    authContainer.style.display = "flex";
    message.textContent = "Loading your secure financial records...";

    window.spendLensSetUser(uid);

    try {
        const data = await loadUserData(uid);

        if (generation !== authGeneration || activeUid !== uid) {
            return;
        }

        window.spendLensSetData(data);
        lastSyncedSnapshot = cloneSnapshot(window.spendLensGetData());
        setSyncStatus("saved", "Saved");

        if (profileEmail) {
            profileEmail.textContent = user.email || "Business Account";
        }

        dataReady = true;
        authContainer.style.display = "none";
        appContainer.hidden = false;
        message.textContent = "";

        console.log("SpendLens data loaded for authenticated account.");

    } catch (error) {
        console.error("Could not load SpendLens Firestore data:", error);

        if (generation !== authGeneration || activeUid !== uid) {
            return;
        }

        message.textContent =
            "Your account is signed in, but its Firestore data could not be loaded. Check your Firestore rules and connection, then sign in again.";

        dataReady = false;
        window.spendLensSetUser(null);
        activeUid = null;

        try {
            await logout();
        } catch (logoutError) {
            console.error(
                "Could not sign out after a data-loading error:",
                logoutError
            );
        }
    }
}

window.addEventListener("spendlens:datachange", () => {
    if (!activeUid || !dataReady) return;
    setSyncStatus("saving", "Saving\u2026");

    const uid = activeUid;
    const generation = authGeneration;

    if (saveTimer) clearTimeout(saveTimer);

    saveTimer = setTimeout(() => {
        saveTimer = null;

        if (
            uid !== activeUid ||
            generation !== authGeneration ||
            !dataReady
        ) {
            return;
        }

        const snapshot = window.spendLensGetData();

        saveQueue = saveQueue
            .catch(() => {
                // Keep the queue usable after a previous failed write.
            })
            .then(async () => {
                if (
                    uid !== activeUid ||
                    generation !== authGeneration ||
                    !dataReady
                ) {
                    return;
                }

                const changes = computeChanges(
                    lastSyncedSnapshot, snapshot);

                if (changes.isEmpty) {
                    setSyncStatus("saved", "Saved");
                    return;
                }

                setSyncStatus("saving", "Saving\u2026");
                await applyUserChanges(uid, changes);
                lastSyncedSnapshot = cloneSnapshot(snapshot);
                setSyncStatus("saved", "Saved");
            })
            .catch(error => {
                console.error(
                    "SpendLens could not sync changes to Firestore:",
                    error
                );

                if (
                    uid === activeUid &&
                    generation === authGeneration
                ) {
                    // Visible inside the app (the old code wrote this to
                    // the hidden auth screen). Baseline is unchanged, so
                    // clicking the status retries the same diff.
                    setSyncStatus("error", "Sync failed \u2014 retry");
                }
            });
    }, 350);
});

window.handleSpendLensLogout = async function () {
    clearActiveSession();

    try {
        await logout();
    } catch (error) {
        console.error("SpendLens logout failed:", error);
        message.textContent = "Logout failed. Please try again.";
    }
};

monitorAuthState(user => {
    if (user) {
        if (activeUid === user.uid && dataReady) return;
        loadAccount(user);
    } else {
        clearActiveSession();
        message.textContent = "";
    }
});

const forgotPasswordButton =
    document.getElementById("forgot-password");

forgotPasswordButton.addEventListener("click", async () => {
    const email = document.getElementById("email").value.trim();

    if (!email) {
        message.textContent =
            "Please enter your registered email address first.";
        return;
    }

    forgotPasswordButton.disabled = true;
    message.textContent = "Sending password reset email...";

    try {
        const result = await resetPassword(email);

        message.textContent = result.success
            ? result.message
            : result.error;

    } catch (error) {
        console.error("Password reset failed:", error);
        message.textContent =
            "Unable to send reset email. Please try again.";
    } finally {
        forgotPasswordButton.disabled = false;
    }
});
