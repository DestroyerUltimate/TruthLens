# TruthLens extension

This directory contains a minimal browser extension prototype (Manifest V3) that:
- Observes Instagram posts
- Extracts the written text from posts
- Calls a backend /api/verify endpoint to get a credibility verdict
- Injects a small color-coded badge into each post

How to load locally
1. Run the backend server (see web/README.md).
2. In Chrome: Menu → More Tools → Extensions → Load unpacked and select the extension/ directory.
3. Open instagram.com and sign in to test.

Notes
- The extension reads the pairing code and "autoVerify" toggle from chrome.storage.sync. Use the popup to set them.
- The extension calls http://localhost:3000/api/verify by default. Change API_BASE in content.js if needed.
