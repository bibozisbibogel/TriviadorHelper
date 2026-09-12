// Modelele se schimbă des la furnizori — ține-le aici, într-un singur loc.
// Dacă un model dispare, îl schimbi o dată și merge din nou.
const GROQ_TEXT_MODEL = 'qwen/qwen3.8-27b';
// Aliasul "-latest" urmărește automat modelul flash curent de la Google,
// deci nu moare când se retrage o versiune.
const GEMINI_VISION_MODEL = 'gemini-flash-latest';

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

function getStored(keys) {
  return new Promise(resolve => chrome.storage.sync.get(keys, resolve));
}

// ── Groq (text) ──────────────────────────────────────────────────────────────

async function callGroq(messages, model = GROQ_TEXT_MODEL) {
  const { groqKey } = await getStored('groqKey');
  if (!groqKey) throw new Error('Lipsește cheia Groq — deschide popup-ul');

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${groqKey}`
    },
    body: JSON.stringify({ model, messages, max_tokens: 80, temperature: 0 })
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const msg = err.error?.message || `HTTP ${res.status}`;
    if (res.status === 404) {
      throw new Error(`Modelul "${model}" nu mai există pe Groq. Schimbă GROQ_TEXT_MODEL în background.js.`);
    }
    throw new Error(msg);
  }

  const data = await res.json();
  const answer = data.choices?.[0]?.message?.content?.trim();
  // Modelele cu "reasoning" pot consuma tot bugetul de tokeni și întorc text gol.
  if (!answer) throw new Error('Răspuns gol de la Groq (modelul a consumat tot bugetul de tokeni)');
  return answer;
}

// ── Gemini (vision) ──────────────────────────────────────────────────────────

async function geminiRequest(model, key, body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

// Modele care apar în listă dar nu fac ce ne trebuie (imagine/audio/video/research).
const GEMINI_EXCLUDE = /embedding|aqa|imagen|veo|tts|lyria|nano-banana|image|robotics|computer-use|transcribe|deep-research|antigravity|gemma/i;

// Caută un model Gemini care chiar există pe cheia asta, dacă cel implicit a dispărut.
// Atenție: ListModels întoarce și modele retrase (2.5-flash apare, dar dă 404 la
// generateContent), deci sar peste cel care tocmai a eșuat.
async function findVisionModel(key, failedModel) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=200`
  );
  if (!res.ok) return null;
  const data = await res.json().catch(() => ({}));

  const usable = (data.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(n => !GEMINI_EXCLUDE.test(n) && n !== failedModel);

  // Aliasurile "-latest" sunt cele mai sigure: Google le mută pe modelul curent.
  return usable.find(n => n === 'gemini-flash-latest')
      || usable.find(n => n.includes('flash') && n.endsWith('-latest'))
      || usable.find(n => n.endsWith('-latest'))
      || usable.find(n => n.includes('flash') && !n.includes('preview'))
      || usable[0]
      || null;
}

async function callGemini(base64, prompt) {
  const { geminiKey, geminiModel } = await getStored(['geminiKey', 'geminiModel']);
  if (!geminiKey) throw new Error('Lipsește cheia Gemini — deschide popup-ul');

  const body = {
    contents: [{
      parts: [
        { inline_data: { mime_type: 'image/jpeg', data: base64 } },
        { text: prompt }
      ]
    }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 256,
      // Gemini 2.5 gândește implicit și poate consuma tot bugetul înainte să răspundă.
      thinkingConfig: { thinkingBudget: 0 }
    }
  };

  let model = geminiModel || GEMINI_VISION_MODEL;
  let { ok, status, data } = await geminiRequest(model, geminiKey, body);

  // Unele modele resping thinkingConfig, dar Google întoarce doar
  // "Request contains an invalid argument." — fără să zică de ce.
  // Deci la ORICE 400 încercăm din nou fără el.
  if (!ok && status === 400 && body.generationConfig.thinkingConfig) {
    delete body.generationConfig.thinkingConfig;
    ({ ok, status, data } = await geminiRequest(model, geminiKey, body));
  }

  // Modelul a dispărut? Caută unul valid și ține-l minte.
  if (!ok && (status === 404 || data.error?.status === 'NOT_FOUND')) {
    const found = await findVisionModel(geminiKey, model);
    if (!found) throw new Error('Niciun model Gemini disponibil pe cheia asta');
    model = found;
    ({ ok, status, data } = await geminiRequest(model, geminiKey, body));

    // Reîncearcă și aici fără thinkingConfig — modelul nou poate să nu-l accepte.
    if (!ok && status === 400 && body.generationConfig.thinkingConfig) {
      delete body.generationConfig.thinkingConfig;
      ({ ok, status, data } = await geminiRequest(model, geminiKey, body));
    }
    if (ok) chrome.storage.sync.set({ geminiModel: model });
  }

  if (!ok) throw new Error(data.error?.message || `Gemini HTTP ${status}`);

  const candidate = data.candidates?.[0];
  const answer = candidate?.content?.parts?.map(p => p.text).filter(Boolean).join(' ').trim();

  if (!answer) {
    if (candidate?.finishReason === 'MAX_TOKENS') {
      throw new Error('Gemini a rămas fără tokeni înainte de răspuns');
    }
    if (candidate?.finishReason === 'SAFETY' || data.promptFeedback?.blockReason) {
      throw new Error('Gemini a blocat imaginea (safety)');
    }
    throw new Error('Răspuns gol de la Gemini');
  }
  return answer;
}

// ── Fluxuri ──────────────────────────────────────────────────────────────────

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

    const answer = await callGemini(
      base64,
      'Acesta este un screenshot dintr-un joc de trivia românesc. Citește întrebarea și variantele din popup. Răspunde DOAR cu textul variantei corecte, exact cum e scris, fără litera variantei (A/B/C/D) și fără explicații.'
    );

    sendResponse({ answer });
  } catch (e) {
    sendResponse({ error: e.message });
  }
}
