import { Routes, Route, Navigate } from 'react-router'
import Header from './components/Header'
import Playground from './pages/Playground'
import McpConfig from './pages/McpConfig'
import Spec from './pages/Spec'
import { useState, useEffect } from 'react'

export default function App() {
  const [darkMode, setDarkMode] = useState(true)

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [darkMode])

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      <Header darkMode={darkMode} onToggleDark={() => setDarkMode(d => !d)} />
      <Routes>
        <Route path="/" element={<Navigate to="/playground" replace />} />
        <Route path="/playground" element={<Playground />} />
        <Route path="/mcp-config" element={<McpConfig />} />
        <Route path="/spec" element={<Spec />} />
      </Routes>
      <footer className="max-w-screen-xl mx-auto px-4 py-6 flex justify-center">
        <a href="https://serverdex.io/server/io-github-gordongeraghty-xron?utm_source=badge">
          <img
            src="https://serverdex.io/brand/badge.svg"
            alt="XRON Compression Engine, CLI & MCP Proxy – listed on Serverdex"
            width={123}
            height={40}
            loading="lazy"
          />
        </a>
      </footer>
    </div>
  )
}
