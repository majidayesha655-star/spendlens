
import { auth } from "./firebase.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut,
    sendPasswordResetEmail,
    sendEmailVerification,
    updateProfile
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

// Friendly, non-enumerating error messages. Raw Firebase messages are
// never shown to the user (they leak whether an account exists and read
// like developer errors).
function friendlyAuthError(error) {
    switch (error?.code) {
        case "auth/invalid-email":
            return "Please enter a valid email address.";
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
            return "Email or password is incorrect.";
        case "auth/email-already-in-use":
            return "An account with this email may already exist. Try logging in instead.";
        case "auth/weak-password":
            return "Please choose a stronger password (at least 6 characters).";
        case "auth/too-many-requests":
            return "Too many attempts. Please wait a few minutes and try again.";
        case "auth/network-request-failed":
            return "Network problem. Check your connection and try again.";
        case "auth/user-disabled":
            return "This account has been disabled. Please contact support.";
        default:
            return "Something went wrong. Please try again.";
    }
}

// USER SIGN UP
// The full name collected by the sign-up form is now saved to the
// Firebase Auth profile instead of being discarded. A verification
// email is sent, but access is not blocked on it in Phase 1.
export async function signUp(email, password, name = "") {
    try {
        const userCredential = await createUserWithEmailAndPassword(
            auth,
            email,
            password
        );

        const displayName = typeof name === "string" ? name.trim() : "";
        if (displayName) {
            try {
                await updateProfile(userCredential.user, { displayName });
            } catch (profileError) {
                console.error("Could not save display name:", profileError);
            }
        }

        try {
            await sendEmailVerification(userCredential.user);
        } catch (verificationError) {
            console.error(
                "Could not send verification email:", verificationError);
        }

        return {
            success: true,
            user: userCredential.user
        };

    } catch (error) {
        return {
            success: false,
            error: friendlyAuthError(error)
        };
    }
}

// USER LOGIN
export async function login(email, password) {
    try {
        const userCredential = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        return {
            success: true,
            user: userCredential.user
        };

    } catch (error) {
        return {
            success: false,
            error: friendlyAuthError(error)
        };
    }
}

// USER LOGOUT
export async function logout() {
    try {
        await signOut(auth);

        return { success: true };

    } catch (error) {
        return {
            success: false,
            error: friendlyAuthError(error)
        };
    }
}

// MONITOR AUTHENTICATION STATE
export function monitorAuthState(callback) {
    return onAuthStateChanged(auth, callback);
}

export async function resetPassword(email) {
    try {
        if (!email || !email.trim()) {
            return {
                success: false,
                error: "Please enter your registered email address."
            };
        }

        await sendPasswordResetEmail(auth, email.trim());

        return {
            success: true,
            // Deliberately identical whether or not the account exists.
            message: "If an account exists for this email, a password reset link has been sent. Check your inbox."
        };

    } catch (error) {
        console.error("Password reset error:", error);

        return {
            success: false,
            error: friendlyAuthError(error)
        };
    }
}
