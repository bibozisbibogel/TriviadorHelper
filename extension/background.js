chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'ANSWER_FROM_DOM') {
    answerFromText(message.data, sendResponse);
    return true;
  }
  if (message.type === 'ANSWER_FROM_SCREENSHOT') {
    answerFromScreenshot(sender.tab.id, sendResponse);
    return true;
  }
});

async function getGroqKey() {
  return new Promise(resolve => {
    chrome.storage.sync.get('groqKey', r => resolve(r.groqKey || null));
  });
}

async function callGroq(messages, model = 'llama-3.3-70b-versatile') {
  const key = await getGroqKey();
  if (!key) throw new Error('Lipsește cheia Groq — deschide popup-ul');

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`
    },
    body: JSON.stringify({ model, messages, max_tokens: 80, temperature: 0 })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }
  const data = await res.json();
  return data.choices[0].message.content.trim();
}

async function answerFromText({ question, options, isOpenEnded }, sendResponse) {
  try {
    const prompt = isOpenEnded
      ? `Întrebare quiz românesc: "${question}"\nRăspunde DOAR cu răspunsul corect, cât mai scurt (un cuvânt, număr sau dată). Fără explicații.`
      : `Întrebare quiz românesc: "${question}"\nVariante: ${options.join(' | ')}\nRăspunde DOAR cu textul exact al variantei corecte, nimic altceva.`;
    const answer = await callGroq([{ role: 'user', content: prompt }]);
    sendResponse({ answer });
  } catch (e) {
    sendResponse({ error: e.message });
  }
}

async function answerFromScreenshot(tabId, sendResponse) {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab({ format: 'jpeg', quality: 80 });
    const base64 = dataUrl.split(',')[1];

    const answer = await callGroq([{
      role: 'user',
      content: [
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64}` } },
        { type: 'text', text: 'Acesta este un screenshot dintr-un joc de trivia românesc. Citește întrebarea și variantele din popup. Răspunde DOAR cu textul variantei corecte, fără explicații.' }
      ]
    }], 'meta-llama/llama-4-scout-17b-16e-instruct');

    sendResponse({ answer });
  } catch (e) {
    sendResponse({ error: e.message });
  }
}
