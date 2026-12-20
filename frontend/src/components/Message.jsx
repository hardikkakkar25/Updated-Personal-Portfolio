import { memo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Copy, RotateCcw } from 'lucide-react'

const mdComponents = {
  a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
}

function Message({ msg, initials, onRetry }) {
  const [copied, setCopied] = useState(false)
  const isUser = msg.role === 'user'

  const copy = async () => {
    await navigator.clipboard.writeText(msg.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  if (isUser) {
    return (
      <div className="msg user">
        <div className="bubble">{msg.content}</div>
      </div>
    )
  }

  return (
    <div className="msg assistant">
      <div className="avatar">{initials}</div>
      <div className="msg-body">
        {msg.error ? (
          <div className="msg-error">
            <span>{msg.error}</span>
            {onRetry && <button className="link-btn" onClick={onRetry}><RotateCcw size={13} /> Retry</button>}
          </div>
        ) : msg.content ? (
          <div className={`markdown ${msg.streaming ? 'streaming' : ''}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>{msg.content}</ReactMarkdown>
          </div>
        ) : (
          <div className="typing" aria-label="Assistant is typing"><span /><span /><span /></div>
        )}
        {!msg.streaming && !msg.error && msg.content && (
          <div className="msg-actions">
            <button className="icon-btn xs" onClick={copy} aria-label="Copy answer" title="Copy">
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default memo(Message)
