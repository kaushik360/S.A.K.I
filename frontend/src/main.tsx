import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

// ?mode=desktop: only the avatar, for the Electron desktop app (desktop/).
const DesktopApp = lazy(() => import('./DesktopApp'))
const desktop = new URLSearchParams(window.location.search).get('mode') === 'desktop'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {desktop ? <Suspense fallback={null}><DesktopApp /></Suspense> : <App />}
  </React.StrictMode>,
)
