# TriviadorHelper

A Chrome extension that instantly answers trivia questions on [conquiztador2.ro](https://conquiztador2.ro) using AI (Groq / Llama 3.3 70B).

## How it works

The extension injects into the game page. When you press a key, it either extracts the question directly from the DOM or takes a screenshot — sends it to the Groq API and displays the correct answer in a green overlay (top-right corner). For open-ended questions, it automatically fills in and submits the text field.

```
Press key → extract question → Groq API (~300ms) → overlay with answer + highlight correct button
```

## Installation

### 1. Get a Groq API key (free, no credit card)

1. Go to [console.groq.com](https://console.groq.com)
2. Create an account
3. **API Keys** → **Create API Key**
4. Copy it (starts with `gsk_...`)

### 2. Load the extension in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode** (toggle top-right)
3. Click **Load unpacked**
4. Select the `extension/` folder from this repo

### 3. Configure the API key

1. Click the extension icon in the toolbar (puzzle 🧩 → ConQuiztador Helper)
2. Paste the Groq key
3. Click **Save**

### 4. Activate on the game page

1. Go to [conquiztador2.ro/game](https://conquiztador2.ro/game) and log in
2. Click the extension icon → **Activate on current page**
3. A blue toast **"CQ Helper activ ✓"** should appear

## Usage

| Key | Action |
|-----|--------|
| `R` | Extract question from DOM and send to Groq (fast, recommended) |
| `S` | Take a screenshot and send to Groq Vision (fallback) |
| `H` | Hide the overlay |

**R** works for both question types:
- **Multiple choice** — highlights the correct button in green
- **Open-ended** — automatically fills in and submits the text field

Press **R** as soon as the question popup appears.

## Groq API free tier limits

| Model | Requests/min | Requests/day |
|-------|-------------|--------------|
| llama-3.3-70b-versatile (text) | 30 | 14,400 |
| llama-4-scout (vision/screenshot) | 30 | 14,400 |

More than enough for normal use.

## Project structure

```
extension/
├── manifest.json     # Chrome extension config (MV3)
├── background.js     # Service worker: Groq API calls
├── content.js        # Injected into game page: question detection, overlay, hotkeys
├── popup.html        # Extension popup UI
└── popup.js          # Key storage, manual injection
.env.example          # API key template
```

## Security

- API keys are stored in `chrome.storage.sync` (local, encrypted by Chrome)
- `.env` is git-ignored — never commit real keys
- No data is collected or sent outside of the Groq API
