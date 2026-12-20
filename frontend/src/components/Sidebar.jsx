import { useMemo, useState } from 'react'
import { MessageSquare, PanelLeftClose, Plus, Search, Trash2, Mail } from 'lucide-react'
import { GithubIcon, LinkedinIcon } from './Icons.jsx'

function groupByDate(items) {
  const now = new Date()
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const day = 86400000
  const groups = { Today: [], Yesterday: [], 'Previous 7 days': [], Older: [] }
  for (const c of items) {
    const t = new Date(c.updated_at).getTime()
    if (t >= startOfDay) groups.Today.push(c)
    else if (t >= startOfDay - day) groups.Yesterday.push(c)
    else if (t >= startOfDay - 7 * day) groups['Previous 7 days'].push(c)
    else groups.Older.push(c)
  }
  return Object.entries(groups).filter(([, v]) => v.length)
}

export default function Sidebar({ profile, conversations, activeId, loading, open, onClose, onSelect, onNew, onDelete }) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(
    () => conversations.filter((c) => c.title.toLowerCase().includes(query.toLowerCase())),
    [conversations, query],
  )
  const groups = useMemo(() => groupByDate(filtered), [filtered])
  const contact = profile?.contact || {}

  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Chat history">
        <div className="sidebar-head">
          <div className="brand">
            <div className="avatar sm">{profile?.initials}</div>
            <div className="brand-text">
              <strong>{profile?.name}</strong>
              <span>{profile?.title}</span>
            </div>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
            <PanelLeftClose size={18} />
          </button>
        </div>

        <button className="new-chat" onClick={onNew}>
          <Plus size={16} /> New chat <kbd>⌘K</kbd>
        </button>

        <div className="search">
          <Search size={14} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search history" aria-label="Search history" />
        </div>

        <nav className="history">
          {loading && [0, 1, 2].map((i) => <div key={i} className="skeleton history-skel" />)}
          {!loading && conversations.length === 0 && (
            <div className="history-empty">
              <MessageSquare size={20} />
              <p>No conversations yet.<br />Your chats will appear here.</p>
            </div>
          )}
          {!loading && conversations.length > 0 && filtered.length === 0 && (
            <div className="history-empty"><p>No chats match “{query}”.</p></div>
          )}
          {groups.map(([label, items]) => (
            <div key={label} className="history-group">
              <div className="history-label">{label}</div>
              {items.map((c) => (
                <div key={c.id} className={`history-item ${c.id === activeId ? 'active' : ''}`}>
                  <button className="history-title" onClick={() => onSelect(c.id)} title={c.title}>
                    {c.title}
                  </button>
                  <button className="history-del" onClick={() => onDelete(c.id)} aria-label={`Delete ${c.title}`} title="Delete">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          {contact.linkedin && <a className="icon-btn" href={contact.linkedin} target="_blank" rel="noreferrer" aria-label="LinkedIn" title="LinkedIn"><LinkedinIcon /></a>}
          {contact.github && <a className="icon-btn" href={contact.github} target="_blank" rel="noreferrer" aria-label="GitHub" title="GitHub"><GithubIcon /></a>}
          {contact.email && <a className="icon-btn" href={`mailto:${contact.email}`} aria-label="Email" title="Email"><Mail size={16} /></a>}
          <span className="foot-note">Powered by local AI</span>
        </div>
      </aside>
    </>
  )
}
