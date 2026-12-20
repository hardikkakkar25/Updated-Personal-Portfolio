import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ArrowUp, Square } from 'lucide-react'

const Composer = forwardRef(function Composer({ onSend, onStop, streaming, disabled }, ref) {
  const [value, setValue] = useState('')
  const taRef = useRef(null)

  useImperativeHandle(ref, () => ({ focus: () => taRef.current?.focus() }))

  useEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px'
  }, [value])

  const submit = () => {
    const text = value.trim()
    if (!text || streaming || disabled) return
    onSend(text)
    setValue('')
  }

  return (
    <div className="composer-wrap">
      <form className="composer" onSubmit={(e) => { e.preventDefault(); submit() }}>
        <textarea
          ref={taRef}
          rows={1}
          value={value}
          maxLength={2000}
          placeholder="Ask me anything about my work, projects or experience…"
          aria-label="Message"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit() }
          }}
        />
        {streaming ? (
          <button type="button" className="send-btn stop" onClick={onStop} aria-label="Stop generating" title="Stop">
            <Square size={14} fill="currentColor" />
          </button>
        ) : (
          <button type="submit" className="send-btn" disabled={!value.trim() || disabled} aria-label="Send message" title="Send">
            <ArrowUp size={18} />
          </button>
        )}
      </form>
      <p className="composer-hint">AI answers are generated from my profile and may be imperfect. Press <kbd>Enter</kbd> to send, <kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line.</p>
    </div>
  )
})

export default Composer
