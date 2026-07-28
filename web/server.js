// server.js — minimal Express server providing magic-link auth (in-memory) and /api/verify

const express = require('express');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const path = require('path');
const fetch = require('node-fetch');
const { Configuration, OpenAIApi } = require('openai');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// In-memory stores (no DB)
const magicTokens = new Map(); // token -> { email, expires }
const sessions = new Map(); // pairingCode -> { email, token, expires }
const cache = new Map(); // textHash -> result

// OpenAI client if key provided
let openai = null;
if (process.env.OPENAI_API_KEY) {
  const conf = new Configuration({ apiKey: process.env.OPENAI_API_KEY });
  openai = new OpenAIApi(conf);
}

// Nodemailer transporter (SMTP) or SendGrid via SMTP
let transporter = null;
if (process.env.SMTP_HOST && process.env.SMTP_USER) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT) : 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

function generateToken() {
  return crypto.randomBytes(20).toString('hex');
}

function generatePairingCode() {
  return Math.floor(100000 + Math.random() * 900000).toString(); // 6-digit
}

// Serve simple pages
app.get('/signin', (req, res) => {
  res.sendFile(path.join(__dirname, 'views', 'signin.html'));
});

app.get('/magic', (req, res) => {
  const { token } = req.query;
  if (!token) return res.status(400).send('missing token');
  const rec = magicTokens.get(token);
  if (!rec) return res.status(400).send('invalid or expired token');
  // consume
  magicTokens.delete(token);
  // create session pairing code
  const pairingCode = generatePairingCode();
  const sessionToken = generateToken();
  sessions.set(pairingCode, { email: rec.email, token: sessionToken, expires: Date.now() + 1000 * 60 * 60 });

  // show a simple page with the pairing code
  res.sendFile(path.join(__dirname, 'views', 'magic.html'));
});

// API: request magic link
app.post('/api/magic-link', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'missing email' });

  const token = generateToken();
  magicTokens.set(token, { email, expires: Date.now() + 1000 * 60 * 15 });

  const link = `${req.protocol}://${req.get('host')}/magic?token=${token}`;

  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || 'no-reply@truthlens.local',
        to: email,
        subject: 'TruthLens sign-in',
        text: `Click this link to sign in: ${link}`,
        html: `<p>Click this link to sign in: <a href="${link}">${link}</a></p>`
      });
      return res.json({ ok: true });
    } catch (e) {
      console.error('sendMail error', e);
      return res.status(500).json({ error: 'failed to send' });
    }
  }

  // If no transporter, return the link in the response (dev)
  return res.json({ ok: true, link });
});

// API: verify pairing code -> return session token (for extension if needed)
app.post('/api/consume-pairing', (req, res) => {
  const { pairingCode } = req.body;
  if (!pairingCode) return res.status(400).json({ error: 'missing pairingCode' });
  const rec = sessions.get(pairingCode);
  if (!rec) return res.status(400).json({ error: 'invalid code' });
  if (rec.expires < Date.now()) return res.status(400).json({ error: 'expired' });
  // return session token and email
  return res.json({ token: rec.token, email: rec.email });
});

// API: verify text
app.post('/api/verify', async (req, res) => {
  const { text, pairingCode } = req.body;
  if (!text) return res.status(400).json({ error: 'missing text' });

  // quick hash
  const hash = crypto.createHash('sha256').update(text).digest('hex');
  if (cache.has(hash)) return res.json(cache.get(hash));

  // simple heuristic fallback if no OpenAI key
  if (!openai) {
    const lower = text.toLowerCase();
    const sensational = ['shocking', 'you won\'t believe', 'breaking', 'miracle', 'cure', 'exposed'];
    const found = sensational.some(s => lower.includes(s));
    const result = {
      verdict: found ? 'Likely False / Misleading' : 'No obvious claims to verify',
      color: found ? 'red' : 'yellow',
      explanation: found ? 'This text contains sensational wording which often correlates with misinformation.' : 'No clear factual claim found; automated verification omitted.',
      sources: []
    };
    cache.set(hash, result);
    return res.json(result);
  }

  // Call OpenAI to analyze the claim
  try {
    const prompt = `You are a concise fact-check assistant. Read the following social-media post text and output a JSON object with these fields: verdict (one of \"Likely True\", \"Likely False\", \"Uncertain\"), color (green/yellow/red), explanation (1-2 sentences), sources (array of 0-3 URLs that support the judgement). Text:\n\n"""${text.replace(/"/g,'\"')}"""`;

    const completion = await openai.createChatCompletion({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 400
    });
    const reply = completion.data.choices[0].message.content.trim();
    // try to parse JSON from reply
    let parsed = null;
    try {
      parsed = JSON.parse(reply);
    } catch (e) {
      // attempt to extract JSON substring
      const first = reply.indexOf('{');
      const last = reply.lastIndexOf('}');
      if (first !== -1 && last !== -1) {
        const sub = reply.slice(first, last+1);
        parsed = JSON.parse(sub);
      }
    }
    if (!parsed) {
      // fallback: simple mapping
      const fallback = { verdict: 'Uncertain', color: 'yellow', explanation: 'Could not parse model output.', sources: [] };
      cache.set(hash, fallback);
      return res.json(fallback);
    }
    // normalize
    const result = {
      verdict: parsed.verdict || 'Uncertain',
      color: parsed.color || 'yellow',
      explanation: parsed.explanation || '',
      sources: Array.isArray(parsed.sources) ? parsed.sources : []
    };
    cache.set(hash, result);
    return res.json(result);
  } catch (err) {
    console.error('openai error', err);
    return res.status(500).json({ error: 'verification-failed' });
  }
});

// Serve static views (magic page uses the pairing code from session)
app.get('/views/magic-data/:pairing', (req, res) => {
  const { pairing } = req.params;
  const rec = sessions.get(pairing);
  if (!rec) return res.status(404).send('not found');
  res.json({ pairing, email: rec.email });
});

app.use('/views', express.static(path.join(__dirname, 'views')));

app.listen(PORT, HOST, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
