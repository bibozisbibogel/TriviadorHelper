# TriviadorHelper

A Chrome extension that instantly answers trivia questions on [conquiztador2.ro](https://conquiztador2.ro) using AI — Groq for text questions, Gemini for screenshots.

## How it works

The extension injects into the game page. When you press a key, it either extracts the question directly from the DOM or takes a screenshot — sends it to the relevant API and displays the correct answer in a green overlay (top-right corner). For open-ended questions, it automatically fills in and submits the text field.

```
Press key → extract question → API (~300ms) → overlay with answer + highlight correct button
```

Two providers, because Groq's free tier no longer serves a vision-capable model:

| Path | Key | Provider | Model |
|------|-----|----------|-------|
| `R` — DOM text | Groq | `api.groq.com` | `qwen/qwen3.8-27b` |
| `S` — screenshot | Gemini | `generativelanguage.googleapis.com` | `gemini-flash-latest` |

Both model names live as constants at the top of `extension/background.js`. Providers retire models often — if you get a "model does not exist" error, change it there.

The Gemini side is built to survive that on its own:

- `gemini-flash-latest` is an alias Google repoints at the current Flash model, so it doesn't rot the way a pinned version does.
- If it 404s anyway, the extension queries the live model list, picks a working one, and caches it. It explicitly skips the model that just failed — the API lists retired models that then 404 on use, so trusting the list alone isn't enough.
- Some models reject the `thinkingConfig` tuning with a generic "invalid argument", so any 400 triggers one retry without it.

## Installation

### 1. Get the API keys (both free, no credit card)

**Groq** — for text questions (`R`):
1. Go to [console.groq.com](https://console.groq.com)
2. Create an account
3. **API Keys** → **Create API Key**
4. Copy it (starts with `gsk_...`)

**Gemini** — for screenshots (`S`):
1. Go to [aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. **Create API key**
3. Copy it (Google issues more than one format — `AIza...` and `AQ....` both work)

Either key works on its own — with only Groq, `R` works and `S` errors; with only Gemini, the reverse.

### 2. Load the extension in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode** (toggle top-right)
3. Click **Load unpacked**
4. Select the `extension/` folder from this repo

### 3. Configure the API key

1. Click the extension icon in the toolbar (puzzle 🧩 → ConQuiztador Helper)
2. Paste the Groq key and the Gemini key
3. Click **Save**

### 4. Activate on the game page

1. Go to [conquiztador2.ro/game](https://conquiztador2.ro/game) and log in
2. Click the extension icon → **Activate on current page**
3. A blue toast **"CQ Helper activ ✓"** should appear

## Usage

| Key | Action |
|-----|--------|
| `R` | Extract question from DOM and send to Groq (fast, recommended) |
| `S` | Take a screenshot and send to Gemini vision (fallback) |
| `H` | Hide the overlay |

**R** works for both question types:
- **Multiple choice** — highlights the correct button in green
- **Open-ended** — automatically fills in and submits the text field

Press **R** as soon as the question popup appears.

## Free tier limits

Both providers publish their own quotas and change them without notice — check
[console.groq.com](https://console.groq.com) and
[ai.google.dev/pricing](https://ai.google.dev/gemini-api/docs/pricing) for current numbers.
Both free tiers are comfortably more than enough for normal play.

## Project structure

```
extension/
├── manifest.json     # Chrome extension config (MV3)
├── background.js     # Service worker: Groq (text) + Gemini (vision) API calls
├── content.js        # Injected into game page: question detection, overlay, hotkeys
├── popup.html        # Extension popup UI
└── popup.js          # Key storage, manual injection
.env.example          # API key template
```

## Security

- API keys are stored in `chrome.storage.sync` (local, encrypted by Chrome)
- `.env` is git-ignored — never commit real keys
- No data is collected or sent anywhere except the Groq and Gemini APIs
- Pressing `S` uploads a screenshot of the visible tab to Google — don't use it with anything private on screen
