
import { auth } from "./firebase.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut,
    sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
// USER SIGN UP
export async function signUp(email, password) {
    try {
        const userCredential = await createUserWithEmailAndPassword(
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
            error: error.message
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
            error: error.message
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
            error: error.message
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
            message: "Password reset email sent. Check your inbox."
        };

    } catch (error) {
        console.error("Password reset error:", error);

        return {
            success: false,
            error: "Unable to send reset email. Check your email address and try again."
        };
    }
}
