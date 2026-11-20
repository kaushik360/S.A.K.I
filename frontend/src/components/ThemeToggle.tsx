import { useState } from 'react'

interface ThemeToggleProps {
  onThemeChange: (isDark: boolean) => void
}

function ThemeToggle({ onThemeChange }: ThemeToggleProps) {
  const [isDark, setIsDark] = useState(false)

  const handleToggle = () => {
    const newTheme = !isDark
    setIsDark(newTheme)
    onThemeChange(newTheme)
  }

  return (
    <button
      onClick={handleToggle}
      style={{
        position: 'fixed',
        top: '20px',
        right: '20px',
        width: '50px',
        height: '50px',
        borderRadius: '50%',
        border: isDark ? '2px solid #ffffff' : '2px solid #000000',
        background: isDark ? '#1a1a1a' : '#ffffff',
        color: isDark ? '#ffffff' : '#000000',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '24px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
        transition: 'all 0.3s ease',
        zIndex: 1000
      }}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
    >
      {isDark ? '☀️' : '🌙'}
    </button>
  )
}

export default ThemeToggle
