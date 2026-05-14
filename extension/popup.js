const groqInput = document.getElementById('groqKey');
const status = document.getElementById('status');

chrome.storage.sync.get('groqKey', r => {
  if (r.groqKey) groqInput.value = r.groqKey;
});

document.getElementById('save').addEventListener('click', () => {
  const key = groqInput.value.trim();
  if (!key.startsWith('gsk_')) {
    setStatus('Key invalid (trebuie gsk_...)', '#ef4444'); return;
  }
  chrome.storage.sync.set({ groqKey: key }, () => setStatus('Salvat!', '#22c55e'));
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
