import { Moon, Sun } from 'lucide-react'

export default function ThemeToggle({ theme, onToggle }) {
  const dark = theme === 'dark'
  return (
    <button className="icon-btn theme-toggle" onClick={onToggle}
      aria-label={`Switch to ${dark ? 'light' : 'dark'} mode`} title={`Switch to ${dark ? 'light' : 'dark'} mode`}>
      <span className={`theme-icon ${dark ? 'show' : ''}`}><Moon size={18} /></span>
      <span className={`theme-icon ${!dark ? 'show' : ''}`}><Sun size={18} /></span>
    </button>
  )
}
