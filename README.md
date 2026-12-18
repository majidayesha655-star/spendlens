# SpendLens

SpendLens is a browser-based business finance tracker built with HTML, CSS and vanilla JavaScript.

## Phase 1 — local prototype foundation

- Responsive single-page interface.
- Income and expense tracking.
- Budget, cash-flow, reporting and receipt OCR modules.
- Local browser persistence using `localStorage`.
- Udhaar records now support partial payment history.
- Local calendar date helpers avoid UTC date shifts in month filtering.

## Run locally

1. Install Visual Studio Code.
2. Open this folder in VS Code.
3. Install the **Live Server** extension (Ritwick Dey).
4. Right-click `index.html` and choose **Open with Live Server**.

Alternatively, open `index.html` directly in a modern browser. Live Server is recommended for consistent testing.

## Important data note

Phase 1 stores data in the current browser only. Clearing browser storage can remove it. Do not use this prototype for sensitive or business-critical records. Firebase authentication and Firestore cloud persistence are planned for Phase 2; they are not configured yet.

## Current stack

- HTML5
- CSS3
- Vanilla JavaScript
- Chart.js (CDN)
- jsPDF (CDN)
- Tesseract.js (CDN)

## Phase 2 direction

Firebase Authentication + Cloud Firestore, with per-user data isolation enforced by Firestore Security Rules. Firebase credentials must be supplied through a local configuration file that is excluded from version control where appropriate. Never put server-side secrets in browser code.


## SpendLens brand palette

- Butter `#FFEDAB`: highlights and selected emphasis.
- Cherry `#75070C`: primary actions and navigation.
- Olive `#4F6815`: secondary actions and positive UI accents.
- Oat `#F0E6DA`: main application background.
- Inter: interface typography.
- DM Serif Display: selected page and panel headings.

Financial status indicators use separate semantic green and red colors so brand colors are not confused with income, expense, success, or warning states.
