import { useEffect, useState } from 'react'

const STEPS = ['Initializing AI assistant', 'Loading knowledge base', 'Preparing your experience']

export default function Loader({ initials = '', name = '', done, onFinished }) {
  const [step, setStep] = useState(0)
  const [progress, setProgress] = useState(6)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const t = setInterval(() => {
      setProgress((p) => (done ? 100 : Math.min(p + Math.random() * 12, 88)))
      setStep((s) => Math.min(s + 1, STEPS.length - 1))
    }, 520)
    return () => clearInterval(t)
  }, [done])

  useEffect(() => {
    if (!done) return
    setProgress(100)
    const a = setTimeout(() => setLeaving(true), 350)
    const b = setTimeout(onFinished, 950)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [done, onFinished])

  return (
    <div className={`loader ${leaving ? 'leaving' : ''}`} role="status" aria-live="polite">
      <div className="loader-glow" />
      <div className="loader-core">
        <div className="loader-logo">
          <svg className="loader-ring" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="54" />
          </svg>
          <span>{initials || '·'}</span>
        </div>
        <h1 className="loader-name">{name || ' '}</h1>
        <p className="loader-step">{done ? 'Ready' : STEPS[step]}<span className="dots" /></p>
        <div className="loader-bar"><div style={{ width: `${progress}%` }} /></div>
      </div>
    </div>
  )
}
