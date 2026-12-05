import { useState, type FormEvent } from 'react'
import { Smartphone } from 'lucide-react'
import { useApp } from './appContext'

/** A sensible default name for this device ("Android phone", "iPhone"...). */
function guessDeviceName(): string {
  const ua = navigator.userAgent
  if (/iPhone/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua)) return 'iPad'
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet'
  return 'Other device'
}

/**
 * Shown on a phone that isn't paired yet. SAKI can read your memories and
 * control your PC, so a new device needs the 6-digit code from the PC once.
 */
export function PairingScreen() {
  const { saki } = useApp()
  const [code, setCode] = useState('')
  const [name, setName] = useState(guessDeviceName)
  const [sent, setSent] = useState(false)
  const online = saki.status === 'online'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (code.length !== 6) return
    if (saki.pairWithCode(code, name)) setSent(true)
  }

  // A new error (wrong code) means the server answered: allow another try.
  const error = saki.authError
  const waiting = sent && !error

  return (
    <div className="pairing-backdrop">
      <form className="pairing card" onSubmit={submit}>
        <Smartphone size={34} strokeWidth={1.5} className="pairing-icon" />
        <h2>Pair this device with SAKI</h2>
        <p className="muted">
          On your PC, open SAKI → <b>Devices</b> → <b>Pair a phone</b>, then type the 6-digit code here.
          You only do this once.
        </p>
        <input className="pairing-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*"
               maxLength={6} placeholder="000000" value={code} aria-label="Pairing code"
               onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setSent(false) }} />
        <label className="pairing-name">
          <span className="muted">Name this device</span>
          <input value={name} maxLength={40} onChange={e => setName(e.target.value)} />
        </label>
        {error && sent && <div className="pairing-error" role="alert">{error}</div>}
        <button className="btn btn-primary" type="submit" disabled={!online || code.length !== 6 || waiting}>
          {!online ? 'Connecting to SAKI…' : waiting ? 'Pairing…' : 'Pair'}
        </button>
      </form>
    </div>
  )
}
