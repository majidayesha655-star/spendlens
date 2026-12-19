import { initializeApp } from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";

import { getAuth } from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

import { getFirestore } from
  "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// Replace these values with your Firebase Web App configuration
const firebaseConfig = {
  apiKey: "AIzaSyCrM3uBLkt8qedFuwMmZzq8y6Onerb0gRY",
  authDomain: "spendlens-918ef.firebaseapp.com",
  projectId: "spendlens-918ef",
  storageBucket: "spendlens-918ef.firebasestorage.app",
  messagingSenderId: "738326250454",
  appId: "1:738326250454:web:08fc66b02ccbb80a3dda77",
  measurementId: "G-J559Z7VEW8"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Firebase services
const auth = getAuth(app);
const db = getFirestore(app);
export { app, auth, db };