import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity, ArrowLeft, Bot, ChevronLeft, ChevronRight, Clock, Globe, LayoutDashboard, LogOut,
  MessageCircleQuestion, MessagesSquare, RefreshCw, Search, Server, ShieldCheck, Users, X,
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api } from '../api.js'
import { useTheme } from '../hooks/useTheme.js'
import ThemeToggle from '../components/ThemeToggle.jsx'

const SERIES = [
  { key: 'requests', label: 'API requests', color: '#6366f1' },
  { key: 'questions', label: 'Questions', color: '#14b8a6' },
  { key: 'visitors', label: 'New visitors', color: '#f59e0b' },
]

// ---------- helpers ----------
const fmt = (n) => (n ?? 0).toLocaleString()
const fmtDate = (s) => new Date(s).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
function timeAgo(s) {
  const sec = Math.floor((Date.now() - new Date(s).getTime()) / 1000)
  if (sec < 60) return 'just now'
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`
  return `${Math.floor(sec / 86400)}d ago`
}
function device(ua = '') {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari' : /curl|python|bot|spider/i.test(ua) ? 'Bot / script' : 'Other'
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS'
    : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} · ${os}` : browser
}
function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

// ---------- page ----------
export default function AdminPage() {
  const { theme, toggle } = useTheme()
  const [auth, setAuth] = useState(null) // null = checking

  useEffect(() => {
    document.title = 'Admin · Portfolio'
    api.admin.me().then((d) => setAuth(d.authenticated ? d.username : false)).catch(() => setAuth(false))
  }, [])

  if (auth === null) return <div className="admin-center"><div className="spinner" /></div>
  if (!auth) return <Login theme={theme} toggle={toggle} onLogin={setAuth} />
  return <Dashboard username={auth} theme={theme} toggle={toggle} onLogout={() => setAuth(false)} />
}

function Login({ theme, toggle, onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const d = await api.admin.login(username, password)
      onLogin(d.username)
    } catch (err) {
      setError(err.message)
    } finally { setBusy(false) }
  }

  return (
    <div className="admin-center login-page">
      <div className="login-theme"><ThemeToggle theme={theme} onToggle={toggle} /></div>
      <form className="login-card" onSubmit={submit}>
        <div className="login-icon"><ShieldCheck size={22} /></div>
        <h1>Admin portal</h1>
        <p>Sign in to view analytics for your AI portfolio.</p>
        <label>Username<input autoFocus value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <Link to="/" className="back-link"><ArrowLeft size={14} /> Back to portfolio</Link>
      </form>
    </div>
  )
}

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'questions', label: 'Questions', icon: MessageCircleQuestion },
  { id: 'requests', label: 'Requests', icon: Server },
  { id: 'visitors', label: 'Visitors', icon: Users },
]

function Dashboard({ username, theme, toggle, onLogout }) {
  const [tab, setTab] = useState('overview')
  const [convId, setConvId] = useState(null)

  const logout = async () => { await api.admin.logout().catch(() => {}); onLogout() }

  return (
    <div className="admin">
      <aside className="admin-nav">
        <div className="admin-brand"><div className="login-icon sm"><ShieldCheck size={16} /></div> Admin</div>
        <nav>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              <Icon size={16} /> <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="admin-nav-foot">
          <Link to="/" className="nav-link"><Globe size={16} /> <span>View site</span></Link>
          <a href="/django-admin/" className="nav-link" target="_blank" rel="noreferrer"><Server size={16} /> <span>Django admin</span></a>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-top">
          <h2>{TABS.find((t) => t.id === tab).label}</h2>
          <div className="topbar-right">
            <span className="admin-user">{username}</span>
            <ThemeToggle theme={theme} onToggle={toggle} />
            <button className="icon-btn" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={18} /></button>
          </div>
        </header>
        <div className="admin-content">
          {tab === 'overview' && <Overview theme={theme} onOpenConversation={setConvId} onNavigate={setTab} />}
          {tab === 'questions' && <QuestionsTable onOpenConversation={setConvId} />}
          {tab === 'requests' && <RequestsTable />}
          {tab === 'visitors' && <VisitorsTable />}
        </div>
      </div>
      {convId && <ConversationDrawer id={convId} onClose={() => setConvId(null)} />}
    </div>
  )
}

// ---------- overview ----------
function Kpi({ icon: Icon, label, value, sub, tone }) {
  return (
    <div className="kpi">
      <div className={`kpi-icon ${tone || ''}`}><Icon size={18} /></div>
      <div>
        <div className="kpi-label">{label}</div>
        <div className="kpi-value">{value}</div>
        {sub && <div className="kpi-sub">{sub}</div>}
      </div>
    </div>
  )
}

function Overview({ theme, onOpenConversation, onNavigate }) {
  const [data, setData] = useState(null)
  const [days, setDays] = useState(14)
  const [loading, setLoading] = useState(false)
  const [updated, setUpdated] = useState(null)
  const [hidden, setHidden] = useState({})

  const load = useCallback(async () => {
    setLoading(true)
    try { setData(await api.admin.stats(days)); setUpdated(new Date()) } finally { setLoading(false) }
  }, [days])

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [load])

  const chartColors = theme === 'dark'
    ? { grid: '#23262f', axis: '#6b7280', tip: '#14161c', tipBorder: '#2a2e39' }
    : { grid: '#eceef2', axis: '#9ca3af', tip: '#ffffff', tipBorder: '#e5e7eb' }

  if (!data) return <div className="kpi-grid">{[...Array(8)].map((_, i) => <div key={i} className="kpi skeleton" style={{ height: 92 }} />)}</div>

  const k = data.kpis
  const totalAnswers = Object.values(data.sources).reduce((a, b) => a + b, 0) || 1
  const maxQ = Math.max(1, ...data.top_questions.map((q) => q.count))
  const st = data.status
  const totalReq = (st.ok + st.client_err + st.server_err) || 1

  return (
    <div className="overview">
      <div className="toolbar">
        <div className="segmented">
          {[7, 14, 30].map((d) => <button key={d} className={days === d ? 'active' : ''} onClick={() => setDays(d)}>{d}d</button>)}
        </div>
        <div className="toolbar-right">
          {updated && <span className="muted small">Updated {updated.toLocaleTimeString()}</span>}
          <button className="icon-btn" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={16} className={loading ? 'spin' : ''} /></button>
        </div>
      </div>

      <div className="kpi-grid">
        <Kpi icon={Users} label="Total visitors" value={fmt(k.visitors_total)} sub={`+${fmt(k.visitors_today)} today · ${fmt(k.visits_total)} visits`} />
        <Kpi icon={Activity} label="Active now" value={fmt(k.active_now)} sub="Last 5 minutes" tone="green" />
        <Kpi icon={MessageCircleQuestion} label="Questions asked" value={fmt(k.questions_total)} sub={`+${fmt(k.questions_today)} today`} tone="teal" />
        <Kpi icon={MessagesSquare} label="Conversations" value={fmt(k.conversations)} sub={k.visitors_total ? `${(k.conversations / k.visitors_total).toFixed(1)} per visitor` : '—'} />
        <Kpi icon={Server} label="API requests" value={fmt(k.requests_total)} sub={`+${fmt(k.requests_today)} today`} />
        <Kpi icon={Clock} label="Avg. response time" value={k.avg_latency_ms ? `${(k.avg_latency_ms / 1000).toFixed(1)}s` : '—'} sub="Full answer generation" tone="amber" />
        <Kpi icon={Bot} label="AI engine" value={data.llm.online ? (data.llm.model_installed ? 'Online' : 'Model missing') : 'Offline'}
          sub={data.llm.online ? data.llm.model : 'Using fallback answers'} tone={data.llm.online && data.llm.model_installed ? 'green' : 'red'} />
        <Kpi icon={ShieldCheck} label="Success rate" value={`${Math.round((st.ok / totalReq) * 100)}%`} sub={`${fmt(st.client_err)} 4xx · ${fmt(st.server_err)} 5xx`} />
      </div>

      <div className="card chart-card">
        <div className="card-head">
          <h3>Traffic</h3>
          <div className="legend">
            {SERIES.map((s) => (
              <button key={s.key} className={hidden[s.key] ? 'off' : ''} onClick={() => setHidden((h) => ({ ...h, [s.key]: !h[s.key] }))}>
                <i style={{ background: s.color }} /> {s.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ height: 280 }}>
          <ResponsiveContainer>
            <AreaChart data={data.series} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
              <defs>
                {SERIES.map((s) => (
                  <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={s.color} stopOpacity={0} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid stroke={chartColors.grid} vertical={false} />
              <XAxis dataKey="date" tickFormatter={(d) => new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                stroke={chartColors.axis} fontSize={12} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis stroke={chartColors.axis} fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={{ background: chartColors.tip, border: `1px solid ${chartColors.tipBorder}`, borderRadius: 10, fontSize: 13 }}
                labelFormatter={(d) => new Date(d + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} />
              {SERIES.filter((s) => !hidden[s.key]).map((s) => (
                <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h3>Top questions</h3><button className="link-btn" onClick={() => onNavigate('questions')}>View all</button></div>
          {data.top_questions.length === 0 ? <Empty text="No questions yet" /> : (
            <ul className="bar-list">
              {data.top_questions.map((q) => (
                <li key={q.question}>
                  <div className="bar-fill" style={{ width: `${(q.count / maxQ) * 100}%` }} />
                  <span className="bar-label" title={q.question}>{q.question}</span>
                  <span className="bar-value">{q.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="card-head"><h3>Recent questions</h3></div>
          {data.recent_questions.length === 0 ? <Empty text="No questions yet" /> : (
            <ul className="feed">
              {data.recent_questions.map((q) => (
                <li key={q.id} onClick={() => onOpenConversation(q.conversation_id)}>
                  <MessageCircleQuestion size={15} />
                  <span className="feed-text">{q.content}</span>
                  <span className="feed-time">{timeAgo(q.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="card-head"><h3>Answer source</h3></div>
          <div className="split-bar">
            <div style={{ width: `${((data.sources.ollama || 0) / totalAnswers) * 100}%`, background: '#6366f1' }} />
            <div style={{ width: `${((data.sources.fallback || 0) / totalAnswers) * 100}%`, background: '#f59e0b' }} />
          </div>
          <div className="split-legend">
            <span><i style={{ background: '#6366f1' }} /> Ollama LLM <b>{fmt(data.sources.ollama || 0)}</b></span>
            <span><i style={{ background: '#f59e0b' }} /> Profile fallback <b>{fmt(data.sources.fallback || 0)}</b></span>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>Top endpoints</h3><button className="link-btn" onClick={() => onNavigate('requests')}>View log</button></div>
          {data.top_paths.length === 0 ? <Empty text="No requests yet" /> : (
            <table className="mini-table">
              <tbody>
                {data.top_paths.map((p) => (
                  <tr key={p.path}><td className="mono">{p.path}</td><td className="num">{fmt(p.count)}</td><td className="num muted">{p.avg_ms} ms</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

const Empty = ({ text }) => <div className="empty">{text}</div>

// ---------- generic paginated table ----------
function usePaged(kind, filters) {
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const key = JSON.stringify(filters)
  useEffect(() => setPage(1), [key])
  useEffect(() => {
    let alive = true
    setLoading(true)
    api.admin.list(kind, { ...filters, page })
      .then((d) => alive && setData(d))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [kind, key, page]) // eslint-disable-line react-hooks/exhaustive-deps
  return { data, page, setPage, loading }
}

function Pager({ data, page, setPage }) {
  if (!data || data.pages <= 1) return data ? <div className="pager"><span className="muted small">{fmt(data.count)} total</span></div> : null
  return (
    <div className="pager">
      <span className="muted small">{fmt(data.count)} total · page {data.page} of {data.pages}</span>
      <div>
        <button className="icon-btn" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <button className="icon-btn" disabled={page >= data.pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </div>
  )
}

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="search boxed">
      <Search size={14} />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  )
}

function TableShell({ loading, children, empty }) {
  return (
    <div className={`card table-card ${loading ? 'is-loading' : ''}`}>
      <div className="table-scroll">{children}</div>
      {empty && <Empty text="Nothing to show yet" />}
    </div>
  )
}

function QuestionsTable({ onOpenConversation }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const filters = useMemo(() => ({ q: dq }), [dq])
  const { data, page, setPage, loading } = usePaged('questions', filters)
  const [open, setOpen] = useState(null)

  return (
    <>
      <div className="toolbar"><SearchBox value={q} onChange={setQ} placeholder="Search questions…" /></div>
      <TableShell loading={loading} empty={data && data.results.length === 0}>
        <table className="table">
          <thead><tr><th>Question</th><th>Source</th><th className="num">Latency</th><th>Visitor</th><th>Asked</th><th /></tr></thead>
          <tbody>
            {data?.results.map((r) => (
              <Fragment key={r.id}>
                <tr className="clickable" onClick={() => setOpen(open === r.id ? null : r.id)}>
                  <td className="wrap strong">{r.question}</td>
                  <td>{r.source && <span className={`badge ${r.source}`}>{r.source}</span>}</td>
                  <td className="num">{r.latency_ms != null ? `${(r.latency_ms / 1000).toFixed(1)}s` : '—'}</td>
                  <td className="mono muted">{r.visitor_id.slice(0, 8)}</td>
                  <td className="nowrap muted" title={fmtDate(r.created_at)}>{timeAgo(r.created_at)}</td>
                  <td><button className="link-btn" onClick={(e) => { e.stopPropagation(); onOpenConversation(r.conversation_id) }}>Thread</button></td>
                </tr>
                {open === r.id && (
                  <tr className="answer-row">
                    <td colSpan={6}><div className="markdown small"><ReactMarkdown remarkPlugins={[remarkGfm]}>{r.answer || '_No answer recorded._'}</ReactMarkdown></div></td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </TableShell>
      <Pager data={data} page={page} setPage={setPage} />
    </>
  )
}

function RequestsTable() {
  const [q, setQ] = useState('')
  const [method, setMethod] = useState('')
  const [status, setStatus] = useState('')
  const dq = useDebounced(q)
  const filters = useMemo(() => ({ q: dq, method, status }), [dq, method, status])
  const { data, page, setPage, loading } = usePaged('requests', filters)

  return (
    <>
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} placeholder="Filter by path or IP…" />
        <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Method">
          <option value="">All methods</option>{['GET', 'POST', 'PATCH', 'DELETE'].map((m) => <option key={m}>{m}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>{['2xx', '3xx', '4xx', '5xx'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <TableShell loading={loading} empty={data && data.results.length === 0}>
        <table className="table">
          <thead><tr><th>Time</th><th>Method</th><th>Path</th><th>Status</th><th className="num">Duration</th><th>IP</th><th>Client</th></tr></thead>
          <tbody>
            {data?.results.map((r) => (
              <tr key={r.id}>
                <td className="nowrap muted">{fmtDate(r.created_at)}</td>
                <td><span className={`method ${r.method.toLowerCase()}`}>{r.method}</span></td>
                <td className="mono">{r.path}</td>
                <td><span className={`status-code s${String(r.status)[0]}`}>{r.status}</span></td>
                <td className="num">{r.duration_ms} ms</td>
                <td className="mono muted">{r.ip}</td>
                <td className="muted nowrap">{device(r.user_agent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableShell>
      <Pager data={data} page={page} setPage={setPage} />
    </>
  )
}

function VisitorsTable() {
  const filters = useMemo(() => ({}), [])
  const { data, page, setPage, loading } = usePaged('visitors', filters)
  return (
    <>
      <TableShell loading={loading} empty={data && data.results.length === 0}>
        <table className="table">
          <thead><tr><th>Visitor</th><th>Device</th><th>IP</th><th className="num">Visits</th><th className="num">Chats</th><th className="num">Questions</th><th>First seen</th><th>Last seen</th></tr></thead>
          <tbody>
            {data?.results.map((v) => (
              <tr key={v.id}>
                <td className="mono"><span className={`dot ${v.active ? 'on' : ''}`} title={v.active ? 'Active now' : 'Inactive'} />{v.id.slice(0, 8)}</td>
                <td className="nowrap">{device(v.user_agent)}</td>
                <td className="mono muted">{v.ip}</td>
                <td className="num">{v.visits}</td>
                <td className="num">{v.conversations}</td>
                <td className="num">{v.questions}</td>
                <td className="nowrap muted">{fmtDate(v.first_seen)}</td>
                <td className="nowrap muted">{timeAgo(v.last_seen)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableShell>
      <Pager data={data} page={page} setPage={setPage} />
    </>
  )
}

function ConversationDrawer({ id, onClose }) {
  const [conv, setConv] = useState(null)
  useEffect(() => { api.admin.conversation(id).then(setConv) }, [id])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div className="scrim show" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-label="Conversation">
        <div className="drawer-head">
          <div>
            <h3>{conv?.title || 'Loading…'}</h3>
            {conv && <span className="muted small">Visitor {conv.visitor_id.slice(0, 8)} · {fmtDate(conv.created_at)}</span>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="drawer-body">
          {conv?.messages.map((m) => (
            <div key={m.id} className={`drawer-msg ${m.role}`}>
              <div className="drawer-meta">
                {m.role === 'user' ? 'Visitor' : 'Assistant'} · {fmtDate(m.created_at)}
                {m.source && <span className={`badge ${m.source}`}>{m.source}</span>}
              </div>
              <div className="markdown small"><ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown></div>
            </div>
          ))}
        </div>
      </aside>
    </>
  )
}
