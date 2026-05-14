// Guard against double-injection (SPA re-routes or manual inject)
if (window._cqHelperLoaded) {
  // Already running — just re-show the toast to confirm
  window._cqShowOverlay?.('CQ activ ✓', '#3b82f6', 2000);
} else {
  window._cqHelperLoaded = true;
  initCQHelper();
}

function initCQHelper() {
  let overlay = null;
  let isProcessing = false;
  let lastQuestion = '';
  let pendingInputField = null;

  // ── Overlay UI ──────────────────────────────────────────────────────────────

  function ensureOverlay() {
    // Re-create if missing or detached from DOM
    if (!overlay || !document.body.contains(overlay)) {
      overlay = document.createElement('div');
      overlay.id = 'cq-helper-overlay';
      Object.assign(overlay.style, {
        position:      'fixed',
        top:           '16px',
        right:         '16px',
        padding:       '14px 22px',
        borderRadius:  '12px',
        fontSize:      '22px',
        fontWeight:    'bold',
        fontFamily:    'sans-serif',
        zIndex:        '2147483647',
        boxShadow:     '0 4px 24px rgba(0,0,0,0.6)',
        maxWidth:      '340px',
        textAlign:     'center',
        display:       'none',
        pointerEvents: 'none',
      });
      document.body.appendChild(overlay);
    }
  }

  function showOverlay(text, color = '#22c55e', duration = 20000) {
    ensureOverlay();
    overlay.textContent = text;
    overlay.style.background = color;
    overlay.style.color = '#fff';
    overlay.style.display = 'block';
    clearTimeout(overlay._timer);
    overlay._timer = setTimeout(() => { overlay.style.display = 'none'; }, duration);
  }
  window._cqShowOverlay = showOverlay;

  function hideOverlay() {
    if (overlay) overlay.style.display = 'none';
  }

  // ── Highlight correct button ─────────────────────────────────────────────────

  function highlightCorrect(answer) {
    document.querySelectorAll('[data-cq-hl]').forEach(el => {
      el.style.outline = '';
      el.style.backgroundColor = '';
      delete el.dataset.cqHl;
    });

    const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    const a = norm(answer);

    document.querySelectorAll('button, [role="button"], li, td').forEach(el => {
      const t = norm(el.innerText || '');
      if (!t || t.length > 120) return;
      if (a.includes(t) || t.includes(a)) {
        el.style.outline = '4px solid #22c55e';
        el.style.backgroundColor = 'rgba(34,197,94,0.35)';
        el.dataset.cqHl = '1';
      }
    });
  }

  // ── DOM question extractor ───────────────────────────────────────────────────

  function findQuestionData() {
    const candidates = [...document.querySelectorAll('p, h1, h2, h3, h4, span, div')]
      .filter(el => {
        if (el.children.length > 0) return false;
        const t = el.innerText?.trim() || '';
        return t.endsWith('?') && t.length > 15 && t.length < 400;
      });

    if (!candidates.length) return null;

    const question = candidates.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (rb.width * rb.height) - (ra.width * ra.height);
    })[0];

    if (!question) return null;
    const questionText = question.innerText.trim();

    let container = question.parentElement;
    for (let i = 0; i < 8; i++) {
      if (!container) break;

      const inputField = container.querySelector('input[type="text"], input:not([type]), textarea');
      if (inputField) return { questionText, options: [], isOpenEnded: true, inputField };

      const btns = [...container.querySelectorAll('button, [role="button"], li')]
        .map(b => (b.innerText || '').trim())
        .filter(t => t.length > 0 && t.length < 120 && !t.includes('?'));

      if (btns.length >= 2) return { questionText, options: [...new Set(btns)], isOpenEnded: false };

      container = container.parentElement;
    }
    return null;
  }

  function fillOpenEnded(inputField, answer) {
    inputField.focus();
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(inputField, answer);
      inputField.dispatchEvent(new Event('input', { bubbles: true }));
      inputField.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      inputField.value = answer;
    }
    const submitBtn = inputField.closest('form, div, section')
      ?.querySelector('button[type="submit"], button:not([disabled])');
    if (submitBtn && submitBtn.innerText.length < 30) {
      setTimeout(() => submitBtn.click(), 120);
    }
  }

  // ── Core answer flow ─────────────────────────────────────────────────────────

  function requestAnswer(mode) {
    if (isProcessing) return;

    if (mode === 'dom') {
      const data = findQuestionData();
      if (!data) return; // nu face screenshot automat — prea scump
      if (data.questionText === lastQuestion) return;
      lastQuestion = data.questionText;
      pendingInputField = data.inputField || null;

      isProcessing = true;
      showOverlay('⏳', '#f97316');
      chrome.runtime.sendMessage(
        { type: 'ANSWER_FROM_DOM', data: { question: data.questionText, options: data.options, isOpenEnded: data.isOpenEnded } },
        onAnswer
      );
    } else {
      pendingInputField = null;
      isProcessing = true;
      showOverlay('📸', '#f97316');
      chrome.runtime.sendMessage({ type: 'ANSWER_FROM_SCREENSHOT' }, onAnswer);
    }
  }
  window._cqRequestAnswer = requestAnswer;

  function onAnswer(response) {
    isProcessing = false;
    if (response?.answer) {
      showOverlay('✓ ' + response.answer, '#22c55e');
      if (pendingInputField) {
        fillOpenEnded(pendingInputField, response.answer);
        pendingInputField = null;
      } else {
        highlightCorrect(response.answer);
      }
    } else {
      showOverlay('❌ ' + (response?.error || 'eroare'), '#ef4444', 6000);
    }
  }

  // ── Messages from background ──────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'TRIGGER_SCREENSHOT') requestAnswer('screenshot');
    if (msg.type === 'TRIGGER_DOM') { lastQuestion = ''; requestAnswer('dom'); }
  });

  // ── MutationObserver ─────────────────────────────────────────────────────────

  // Auto-detectare dezactivată — folosește S (screenshot) sau R (DOM) manual

  // Taste: folosim keyup ca să evităm interceptarea de joc (AudioProvider folosește keydown)
  document.addEventListener('keyup', e => {
    const tag = document.activeElement?.tagName?.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 's' || e.key === 'S') { e.preventDefault(); isProcessing = false; requestAnswer('screenshot'); }
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); isProcessing = false; lastQuestion = ''; requestAnswer('dom'); }
    if (e.key === 'h' || e.key === 'H') { e.preventDefault(); hideOverlay(); }
  }, true);

  // ── Startup toast ─────────────────────────────────────────────────────────

  // Wait for body if not ready yet
  if (document.body) {
    showOverlay('CQ Helper activ ✓', '#3b82f6', 2500);
  } else {
    document.addEventListener('DOMContentLoaded', () => showOverlay('CQ Helper activ ✓', '#3b82f6', 2500));
  }
}
