# SpendLens Phase 5 — Polish, Security, Rollout

Built 2026-12-20 after Alice reported Phase 4 passed. Cumulative
package (Phases 1–5), not deployed by Tilly. This completes the
agreed roadmap.

## What's new

- **Edit & delete.** Transactions have Edit/Delete actions; udhaar
  records and budgets can be deleted. Every delete asks for
  confirmation, and deleting an udhaar-linked income warns that the
  payment record stays. Deletions sync through the Phase 1 diff
  engine, so a stale tab still cannot delete other records.
- **Toasts instead of alerts.** All 20 `alert()` calls in the app are
  now non-blocking toasts (confirmations for destructive actions
  remain). Screen-reader announced via `aria-live`.
- **Accessibility.** Visible focus outlines, darker muted text for
  contrast, minimum 11px text, dialog roles on modals, Escape to
  close, focus moves into the entry form, aria-labels on search,
  filter and chat inputs.
- **Pinned CDN + SRI.** Chart.js 4.4.7, jsPDF 2.5.1 and
  Tesseract.js 5.1.1 are pinned with sha384 integrity hashes
  computed from the live CDN files on 2026-12-20.
- **Security headers** in the new `vercel.json`: CSP restricting
  script/style/connect sources to SpendLens, jsDelivr, Google Fonts
  and Firebase; `frame-ancestors 'none'`, nosniff, referrer policy,
  camera/mic/geolocation off. Inline scripts still need
  `'unsafe-inline'` — removing that is a future refactor, noted
  honestly rather than hidden.
- **AI evaluation set** in `tests/ai-eval-cases.json`: 14 cases with
  known-data expectations, including no-invention, off-topic,
  question-vs-entry and kill-switch checks. Re-run after any prompt
  or model change.
- Version `1.6.0-phase5-polish`.

## Verified here

- 32/32 unit tests pass; inline syntax clean; zero `alert()` left.
- SRI hashes computed from the actual CDN files.
- CSP and headers need the preview: if anything is blocked, the
  browser console names the directive — share that line, not secrets.

## Alice's test checklist (Vercel preview)

- [ ] Edit a transaction amount; dashboard and sync status update.
- [ ] Delete a test transaction, a test budget and a test udhaar
      record; each asks first, then disappears after refresh.
- [ ] Toasts appear instead of popups; Escape closes modals.
- [ ] Charts, PDF export and receipt OCR still load (SRI + CSP).
- [ ] Run the AI eval cases in `tests/ai-eval-cases.json`.
- [ ] Browser console shows no CSP violations on main flows.

## Staged production rollout

1. Preview passes the checklist above, including two-tab sync test.
2. Publish the validated `firestore.rules` (test in Rules Playground
   first) if not already published.
3. Confirm all six env vars exist for **Production**; keep
   `AI_DAILY_LIMIT_PER_USER=50` initially.
4. Merge to the production branch; watch Vercel function logs and
   the `aiUsage` collection for the first days.
5. Rollback: redeploy the previous Vercel deployment, or set
   `AI_ENABLED=false` to disable AI instantly without a deploy.
   Data format is backward compatible, so rollback loses no records.
6. Later, when ready: Firebase App Check, API-key restrictions in
   Google Cloud Console, and realtime `onSnapshot` sync.
