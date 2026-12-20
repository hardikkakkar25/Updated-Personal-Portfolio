import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, Mail, PanelLeftOpen, SquarePen } from 'lucide-react'
import { api } from '../api.js'
import { useTheme } from '../hooks/useTheme.js'
import Loader from '../components/Loader.jsx'
import Sidebar from '../components/Sidebar.jsx'
import Message from '../components/Message.jsx'
import Composer from '../components/Composer.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { promptIcon } from '../components/Icons.jsx'

const isMobile = () => window.matchMedia('(max-width: 900px)').matches
const MIN_LOADER_MS = 1600

export default function ChatPage() {
  const { theme, toggle } = useTheme()
  const [booted, setBooted] = useState(false)
  const [showLoader, setShowLoader] = useState(true)
  const [profile, setProfile] = useState(null)
  const [llmOnline, setLlmOnline] = useState(null)
  const [conversations, setConversations] = useState([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [activeId, setActiveId] = useState(null)
  const [messages, setMessages] = useState([])
  const [streaming, setStreaming] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => !isMobile())
  const [atBottom, setAtBottom] = useState(true)
  const [bootError, setBootError] = useState(null)

  const abortRef = useRef(null)
  const scrollRef = useRef(null)
  const composerRef = useRef(null)

  // ---------- boot ----------
  const boot = useCallback(async () => {
    setBootError(null)
    const started = Date.now()
    try {
      const [p] = await Promise.all([api.profile(), api.startSession()])
      setProfile(p)
      document.title = `${p.name} · AI Portfolio`
      api.health().then((h) => setLlmOnline(h.llm.online && h.llm.model_installed)).catch(() => setLlmOnline(false))
      api.conversations()
        .then((d) => setConversations(d.results))
        .catch(() => {})
        .finally(() => setHistoryLoading(false))
      await new Promise((r) => setTimeout(r, Math.max(0, MIN_LOADER_MS - (Date.now() - started))))
      setBooted(true)
    } catch {
      setBootError('Unable to reach the server. Please check your connection.')
    }
  }, [])

  useEffect(() => { boot() }, [boot])

  // ---------- scrolling ----------
  const scrollToBottom = useCallback((behavior = 'smooth') => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior })
  }, [])

  useEffect(() => {
    if (atBottom) scrollToBottom(streaming ? 'auto' : 'smooth')
  }, [messages, atBottom, streaming, scrollToBottom])

  const onScroll = () => {
    const el = scrollRef.current
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80)
  }

  // ---------- actions ----------
  const newChat = useCallback(() => {
    abortRef.current?.abort()
    setActiveId(null)
    setMessages([])
    if (isMobile()) setSidebarOpen(false)
    setTimeout(() => composerRef.current?.focus(), 50)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); newChat() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [newChat])

  const selectConversation = async (id) => {
    if (id === activeId) { if (isMobile()) setSidebarOpen(false); return }
    abortRef.current?.abort()
    setActiveId(id)
    setMessages([])
    if (isMobile()) setSidebarOpen(false)
    try {
      const data = await api.conversation(id)
      setMessages(data.messages)
      setAtBottom(true)
      setTimeout(() => scrollToBottom('auto'), 0)
    } catch {
      setConversations((cs) => cs.filter((c) => c.id !== id))
      setActiveId(null)
    }
  }

  const deleteConversation = async (id) => {
    setConversations((cs) => cs.filter((c) => c.id !== id))
    if (id === activeId) newChat()
    try { await api.deleteConversation(id) } catch { /* already gone */ }
  }

  const send = async (text) => {
    if (streaming) return
    const controller = new AbortController()
    abortRef.current = controller
    setStreaming(true)
    setAtBottom(true)
    setMessages((m) => [...m, { role: 'user', content: text }, { role: 'assistant', content: '', streaming: true }])
    const patchLast = (fn) => setMessages((m) => { const c = [...m]; c[c.length - 1] = fn(c[c.length - 1]); return c })

    try {
      await api.chat({
        message: text,
        conversationId: activeId,
        signal: controller.signal,
        onEvent: (ev) => {
          if (ev.type === 'meta') {
            const conv = ev.conversation
            setActiveId(conv.id)
            setConversations((cs) => [{ ...conv, updated_at: new Date().toISOString() }, ...cs.filter((c) => c.id !== conv.id)])
          } else if (ev.type === 'token') {
            patchLast((last) => ({ ...last, content: last.content + ev.content }))
          } else if (ev.type === 'done') {
            patchLast((last) => ({ ...last, streaming: false, source: ev.source }))
          }
        },
      })
    } catch (err) {
      if (err.name === 'AbortError') {
        patchLast((last) => ({ ...last, streaming: false, content: last.content || '_Stopped._' }))
      } else {
        if (err.status === 401) api.startSession().catch(() => {})
        patchLast((last) => ({ ...last, streaming: false, error: err.message, retry: text }))
      }
    } finally {
      setStreaming(false)
      abortRef.current = null
    }
  }

  const retry = (text) => {
    setMessages((m) => m.slice(0, -2))
    setTimeout(() => send(text), 0)
  }

  // Deep link: /?q=Your+question asks it automatically (handy for sharing links)
  const deepLinked = useRef(false)
  useEffect(() => {
    if (!booted || deepLinked.current) return
    deepLinked.current = true
    const params = new URLSearchParams(window.location.search)
    const q = params.get('q')?.trim()
    if (q) {
      window.history.replaceState(null, '', window.location.pathname)
      send(q.slice(0, 2000))
    }
  }, [booted]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- render ----------
  const prompts = profile?.suggested_prompts || []
  const asked = new Set(messages.filter((m) => m.role === 'user').map((m) => m.content))
  const followUps = prompts.filter((p) => !asked.has(p.prompt)).slice(0, 4)
  const empty = messages.length === 0

  return (
    <>
      {showLoader && (
        <Loader initials={profile?.initials} name={profile?.name} done={booted} onFinished={() => setShowLoader(false)} />
      )}
      {bootError && (
        <div className="boot-error">
          <p>{bootError}</p>
          <button className="btn primary" onClick={boot}>Try again</button>
        </div>
      )}

      {booted && (
        <div className={`app ${sidebarOpen ? 'sidebar-open' : ''}`}>
          <Sidebar
            profile={profile}
            conversations={conversations}
            activeId={activeId}
            loading={historyLoading}
            open={sidebarOpen}
            onClose={() => setSidebarOpen(false)}
            onSelect={selectConversation}
            onNew={newChat}
            onDelete={deleteConversation}
          />

          <main className="main">
            <header className="topbar">
              <div className="topbar-left">
                {!sidebarOpen && (
                  <>
                    <button className="icon-btn" onClick={() => setSidebarOpen(true)} aria-label="Open history" title="Open history">
                      <PanelLeftOpen size={18} />
                    </button>
                    <button className="icon-btn" onClick={newChat} aria-label="New chat" title="New chat">
                      <SquarePen size={18} />
                    </button>
                  </>
                )}
                <div className="topbar-title">
                  <span>{profile.name}</span>
                  <span className={`status ${llmOnline === false ? 'limited' : ''}`}>
                    <i /> {llmOnline === false ? 'Quick answers mode' : 'AI online'}
                  </span>
                </div>
              </div>
              <div className="topbar-right">
                {profile.contact?.resume && (
                  <a className="btn ghost hide-sm" href={profile.contact.resume} target="_blank" rel="noreferrer">Resume</a>
                )}
                {profile.contact?.email && (
                  <a className="btn primary hide-sm" href={`mailto:${profile.contact.email}`}><Mail size={15} /> Contact</a>
                )}
                <ThemeToggle theme={theme} onToggle={toggle} />
              </div>
            </header>

            <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
              {empty ? (
                <section className="welcome">
                  <div className="welcome-avatar"><img src={profile.image} alt={profile.name} /></div>
                  <h1>Hi, I'm {profile.name.split(' ')[0]} 👋</h1>
                  <p className="welcome-sub">{profile.tagline} Ask my AI assistant anything about my work.</p>
                  <div className="prompt-grid">
                    {prompts.map((p, i) => {
                      const Icon = promptIcon(p.icon)
                      return (
                        <button key={p.label} className="prompt-card" style={{ animationDelay: `${i * 60}ms` }} onClick={() => send(p.prompt)}>
                          <span className="prompt-icon"><Icon size={18} /></span>
                          <span className="prompt-text">
                            <strong>{p.label}</strong>
                            <small>{p.hint || p.prompt}</small>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ) : (
                <div className="thread">
                  {messages.map((m, i) => (
                    <Message key={m.id ?? `l${i}`} msg={m} initials={profile.initials}
                      onRetry={m.retry ? () => retry(m.retry) : undefined} />
                  ))}
                </div>
              )}
            </div>

            <div className="bottom">
              {!atBottom && !empty && (
                <button className="jump" onClick={() => { setAtBottom(true); scrollToBottom() }} aria-label="Scroll to latest">
                  <ArrowDown size={16} />
                </button>
              )}
              {!empty && !streaming && followUps.length > 0 && (
                <div className="chips">
                  {followUps.map((p) => (
                    <button key={p.label} className="chip" onClick={() => send(p.prompt)}>{p.label}</button>
                  ))}
                </div>
              )}
              <Composer ref={composerRef} onSend={send} onStop={() => abortRef.current?.abort()} streaming={streaming} />
            </div>
          </main>
        </div>
      )}
    </>
  )
}
