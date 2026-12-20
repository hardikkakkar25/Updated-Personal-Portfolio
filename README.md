# AI Portfolio

A conversational portfolio: visitors chat with an AI version of you. Built with a **React** (Vite) frontend, a **Django** backend and **Ollama** for local LLM answers, plus an **admin analytics dashboard**.

## Features
- **Intro loader**: branded animation while the session, profile and AI status load.
- **AI chat**: answers stream in token by token, with Markdown, copy, stop and retry, and auto-scroll with a "jump to latest" button.
- **History sidebar**: conversations grouped by date, with search and delete. History is kept per browser, so returning visitors see their past chats.
- **Ready-to-ask prompts**: who I am, what I do, projects, skills, experience and contact, plus follow-up chips after each answer.
- **Dark/light mode**: follows the system setting, remembers the visitor's choice, no flash on load.
- **Always answers**: if Ollama is down, the bot falls back to answers built from your profile, so the site never breaks.
- **Shareable questions**: `/?q=Tell+me+about+your+projects` opens the site and asks that question.
- **Keyboard**: `⌘K` / `Ctrl+K` starts a new chat; `Enter` sends; `Shift+Enter` adds a new line.
- **Admin portal** (`/admin`): visitors (total, today, active now, visits), questions asked, API request log, average response time, AI engine status, a traffic chart (7/14/30 days), top questions, recent questions and top endpoints. Click any question to read the full conversation. Refreshes every 15 s.

## 1. Add your details
Edit **`backend/data/profile.json`**: name, title, summary, skills, projects, experience, education, contact and the suggested prompts. The bot answers **only** from this file, and changes apply without a restart.

## 2. Install Ollama (for real AI answers)
```bash
brew install ollama        # or download from https://ollama.com
ollama serve               # leave running
ollama pull llama3.2       # ~2 GB; any model works, set OLLAMA_MODEL to match
```

## 3. Run it
```bash
./start.sh
```
Open http://localhost:5173 for the portfolio and http://localhost:5173/admin for the dashboard.

To run the two servers yourself instead:
```bash
cd backend && .venv/bin/python manage.py runserver      # API on :8000
cd frontend && npm run dev                              # UI on :5173 (proxies /api to :8000)
```

### Admin account
```bash
cd backend && .venv/bin/python manage.py createsuperuser
# or change the password of the existing one:
.venv/bin/python manage.py changepassword admin
```
The raw database is also available in Django's own admin at `/django-admin/`.

## Configuration (`backend/.env`, see `.env.example`)
| Variable | Default | Purpose |
|---|---|---|
| `OLLAMA_URL` | `http://localhost:11434` | Ollama server |
| `OLLAMA_MODEL` | `llama3.2` | Model used for answers |
| `CHAT_RATE_LIMIT_PER_MIN` | `20` | Messages per visitor per minute |
| `DJANGO_SECRET_KEY` / `DJANGO_DEBUG` / `DJANGO_ALLOWED_HOSTS` | dev values | Set these properly in production |

## Project layout
```
backend/
  config/            Django settings & urls
  chat/models.py     Visitor, Conversation, Message, RequestLog
  chat/views.py      Public chat API + admin analytics API
  chat/llm.py        Ollama streaming client (with fallback)
  chat/knowledge.py  System prompt + offline answerer, built from profile.json
  chat/middleware.py Logs every API request for the dashboard
  data/profile.json  ← your content
frontend/src/
  pages/ChatPage.jsx   Loader → chat UI
  pages/AdminPage.jsx  Login + dashboard (lazy-loaded)
  components/          Loader, Sidebar, Message, Composer, ThemeToggle
  styles/global.css    Design tokens for light & dark themes
```

## Production notes
- `npm run build` writes static files to `frontend/dist/`. Serve them with nginx (or similar), and proxy `/api` and `/django-admin` to Django running under gunicorn.
- Set `DJANGO_DEBUG=0`, a strong `DJANGO_SECRET_KEY`, your domain in `DJANGO_ALLOWED_HOSTS`, and add it to `CSRF_TRUSTED_ORIGINS` in `config/settings.py`.
- Turn off proxy buffering for `/api/chat/` (`proxy_buffering off;` in nginx) so answers keep streaming.
- "Visitors" are anonymous browser sessions (no sign-up), which keeps the experience frictionless. "Active now" means seen in the last 5 minutes.
