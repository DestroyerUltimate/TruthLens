// content.js — runs on instagram.com, looks for post elements, extracts text, calls backend /api/verify and injects a badge

const API_BASE = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) ? 'http://localhost:3000' : 'http://localhost:3000';
let observedPosts = new WeakSet();

function extractTextFromPost(postEl) {
  try {
    // Try to get the caption-like text: many IG captions are in <div role="button"> then spans
    const captionSpans = postEl.querySelectorAll('div[role="button"] span');
    if (captionSpans && captionSpans.length) {
      return Array.from(captionSpans).map(s=>s.innerText).join('\n').trim();
    }
    // Fallback: any span inside article
    const spans = postEl.querySelectorAll('span');
    if (spans && spans.length) {
      return Array.from(spans).map(s=>s.innerText).join('\n').trim();
    }
    // Last resort
    return postEl.innerText.trim();
  } catch (e) {
    console.error('extractTextFromPost error', e);
    return '';
  }
}

async function verifyText(text) {
  if (!text || text.length < 5) return null;
  return new Promise((resolve) => {
    chrome.storage.sync.get(['pairingCode', 'autoVerify'], async (items) => {
      if (items.autoVerify === false) return resolve(null);
      const body = { text };
      if (items.pairingCode) body.pairingCode = items.pairingCode;
      try {
        const res = await fetch(`${API_BASE}/api/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        if (!res.ok) return resolve(null);
        const data = await res.json();
        resolve(data);
      } catch (err) {
        console.error('verifyText fetch error', err);
        resolve(null);
      }
    });
  });
}

function createBadge(result) {
  const badge = document.createElement('div');
  badge.className = 'truthlens-badge';
  badge.style.position = 'absolute';
  badge.style.zIndex = 9999;
  badge.style.padding = '4px 8px';
  badge.style.borderRadius = '12px';
  badge.style.fontSize = '12px';
  badge.style.fontWeight = '600';
  badge.style.color = '#fff';
  badge.style.cursor = 'pointer';
  if (!result) {
    badge.innerText = 'TruthLens — N/A';
    badge.style.background = '#6c757d';
  } else {
    badge.innerText = result.verdict || 'Unknown';
    badge.title = (result.explanation || '') + '\n' + (result.sources ? result.sources.join('\n') : '');
    if (result.color === 'green') badge.style.background = '#28a745';
    else if (result.color === 'yellow') badge.style.background = '#ffc107';
    else if (result.color === 'red') badge.style.background = '#dc3545';
    else badge.style.background = '#6c757d';
  }

  // small details overlay on click
  badge.addEventListener('click', (e) => {
    e.stopPropagation();
    const overlay = document.createElement('div');
    overlay.className = 'truthlens-overlay';
    overlay.style.position = 'fixed';
    overlay.style.right = '20px';
    overlay.style.bottom = '20px';
    overlay.style.maxWidth = '360px';
    overlay.style.background = '#fff';
    overlay.style.color = '#000';
    overlay.style.padding = '12px';
    overlay.style.border = '1px solid #ddd';
    overlay.style.boxShadow = '0 6px 18px rgba(0,0,0,.12)';
    overlay.style.zIndex = 10000;
    overlay.style.borderRadius = '8px';

    const title = document.createElement('div');
    title.style.fontWeight = '700';
    title.style.marginBottom = '8px';
    title.innerText = result ? result.verdict : 'No data';
    overlay.appendChild(title);

    const body = document.createElement('div');
    body.style.fontSize = '13px';
    body.style.marginBottom = '8px';
    body.innerText = result ? result.explanation : 'No verification available.';
    overlay.appendChild(body);

    if (result && result.sources && result.sources.length) {
      const srcList = document.createElement('ul');
      result.sources.slice(0,3).forEach(s => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = s;
        a.innerText = s;
        a.target = '_blank';
        li.appendChild(a);
        srcList.appendChild(li);
      });
      overlay.appendChild(srcList);
    }

    const closeBtn = document.createElement('button');
    closeBtn.innerText = 'Close';
    closeBtn.style.marginTop = '8px';
    closeBtn.addEventListener('click', () => overlay.remove());
    overlay.appendChild(closeBtn);

    document.body.appendChild(overlay);
  });

  return badge;
}

function attachBadgeToPost(postEl, badge) {
  // Position the badge in top-right of the post
  postEl.style.position = postEl.style.position || 'relative';
  const container = postEl.querySelector('.truthlens-badge-container');
  if (container) container.remove();
  const wrapper = document.createElement('div');
  wrapper.className = 'truthlens-badge-container';
  wrapper.style.position = 'absolute';
  wrapper.style.top = '8px';
  wrapper.style.right = '8px';
  wrapper.appendChild(badge);
  postEl.appendChild(wrapper);
}

async function processPost(postEl) {
  if (observedPosts.has(postEl)) return;
  observedPosts.add(postEl);
  const text = extractTextFromPost(postEl);
  const result = await verifyText(text);
  const badge = createBadge(result);
  attachBadgeToPost(postEl, badge);
}

function scanForPosts(root=document) {
  const posts = Array.from(root.querySelectorAll('article'));
  posts.forEach(p => processPost(p));
}

// Observe DOM for new posts
const observer = new MutationObserver((mutations) => {
  for (const m of mutations) {
    if (m.addedNodes && m.addedNodes.length) {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        if (node.tagName && node.tagName.toLowerCase() === 'article') processPost(node);
        else scanForPosts(node);
      });
    }
  }
});
observer.observe(document, { childList: true, subtree: true });

// initial scan
window.addEventListener('load', () => scanForPosts());

