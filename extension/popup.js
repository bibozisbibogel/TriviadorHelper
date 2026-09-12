const groqInput = document.getElementById('groqKey');
const geminiInput = document.getElementById('geminiKey');
const status = document.getElementById('status');

chrome.storage.sync.get(['groqKey', 'geminiKey'], r => {
  if (r.groqKey) groqInput.value = r.groqKey;
  if (r.geminiKey) geminiInput.value = r.geminiKey;
});

document.getElementById('save').addEventListener('click', () => {
  const groq = groqInput.value.trim();
  const gemini = geminiInput.value.trim();

  if (!groq && !gemini) { setStatus('Pune măcar o cheie', '#ef4444'); return; }
  if (groq && !groq.startsWith('gsk_')) {
    setStatus('Cheia Groq trebuie să înceapă cu gsk_', '#ef4444'); return;
  }
  if (gemini && !gemini.startsWith('AIza')) {
    setStatus('Cheia Gemini trebuie să înceapă cu AIza', '#ef4444'); return;
  }

  chrome.storage.sync.get('geminiKey', prev => {
    const update = { groqKey: groq, geminiKey: gemini };
    // Modelul memorat e legat de cheie — uită-l dacă s-a schimbat cheia.
    if (prev.geminiKey !== gemini) update.geminiModel = '';
    chrome.storage.sync.set(update, () => {
      const saved = [groq && 'Groq', gemini && 'Gemini'].filter(Boolean).join(' + ');
      setStatus(`Salvat: ${saved}`, '#22c55e');
    });
  });
});

document.getElementById('inject').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) { setStatus('Niciun tab activ', '#ef4444'); return; }
  if (!tab.url?.includes('conquiztador2.ro')) {
    setStatus('Mergi pe conquiztador2.ro mai întâi!', '#f97316'); return;
  }
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    setStatus('Activat! Apasă R sau S.', '#22c55e');
  } catch (e) {
    setStatus('Eroare: ' + e.message, '#ef4444');
  }
});

function setStatus(msg, color) {
  status.textContent = msg;
  status.style.color = color;
  setTimeout(() => { status.textContent = ''; }, 3000);
}
