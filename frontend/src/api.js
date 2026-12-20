const VISITOR_KEY = 'visitor_id'

export const getVisitorId = () => localStorage.getItem(VISITOR_KEY)

function getCookie(name) {
  return document.cookie.split('; ').find((c) => c.startsWith(name + '='))?.split('=')[1]
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  const vid = getVisitorId()
  if (vid) headers['X-Visitor-Id'] = vid
  const csrf = getCookie('csrftoken')
  if (csrf && method !== 'GET') headers['X-CSRFToken'] = csrf
  const res = await fetch(path, {
    method, headers, signal, credentials: 'same-origin',
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`)
    err.status = res.status
    throw err
  }
  return data
}

export const api = {
  health: () => request('/api/health/'),
  profile: () => request('/api/profile/'),
  async startSession() {
    const data = await request('/api/session/', {
      method: 'POST',
      body: { visitor_id: getVisitorId(), referrer: document.referrer },
    })
    localStorage.setItem(VISITOR_KEY, data.visitor_id)
    return data.visitor_id
  },
  conversations: () => request('/api/conversations/'),
  conversation: (id) => request(`/api/conversations/${id}/`),
  deleteConversation: (id) => request(`/api/conversations/${id}/`, { method: 'DELETE' }),
  renameConversation: (id, title) => request(`/api/conversations/${id}/`, { method: 'PATCH', body: { title } }),

  /** Streams an answer. Calls onEvent for each NDJSON event: meta | token | done. */
  async chat({ message, conversationId, signal, onEvent }) {
    const res = await fetch('/api/chat/', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', 'X-Visitor-Id': getVisitorId() || '' },
      body: JSON.stringify({ message, conversation_id: conversationId, visitor_id: getVisitorId() }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      const err = new Error(data.error || 'Something went wrong. Please try again.')
      err.status = res.status
      throw err
    }
    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) if (line.trim()) onEvent(JSON.parse(line))
    }
    if (buffer.trim()) onEvent(JSON.parse(buffer))
  },

  admin: {
    me: () => request('/api/admin/me/'),
    login: (username, password) => request('/api/admin/login/', { method: 'POST', body: { username, password } }),
    logout: () => request('/api/admin/logout/', { method: 'POST' }),
    stats: (days = 14) => request(`/api/admin/stats/?days=${days}`),
    list: (kind, params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))
      return request(`/api/admin/${kind}/?${qs}`)
    },
    conversation: (id) => request(`/api/admin/conversations/${id}/`),
  },
}
