# TruthLens server

This is a minimal Express server used by the TruthLens extension prototype.

Environment variables
- SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (optional) — if provided, the server will send magic links via SMTP. If not provided, the /api/magic-link endpoint returns the link in JSON (dev mode).
- SMTP_FROM (optional) — from address used when sending mail.
- OPENAI_API_KEY (optional) — if provided, the server will call OpenAI to produce a verdict. If not provided, a heuristic fallback is used.

Install & run

1. cd web
2. npm install
3. npm start

Endpoints
- GET /signin — simple sign-in page to request a magic link
- POST /api/magic-link { email } — generates (in-memory) magic link; uses SMTP if configured otherwise returns link in JSON
- GET /magic?token=... — consumes token and creates a 6-digit pairing code in memory (user should copy it into the extension popup)
- POST /api/verify { text, pairingCode? } — verifies the given text and returns a verdict

Notes
- This prototype stores tokens and sessions in memory only. Restarting the server clears them.
- Replace the OpenAI model and call pattern to match your preferred API and pricing model.
