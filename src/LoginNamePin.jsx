import React, { useState } from 'react'
import { login } from './lib/api'

export default function LoginNamePin({ onLogin }) {
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const handleLogin = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const user = await login(name, pin)
      await onLogin(user)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <form className="card form login__card" onSubmit={handleLogin}>
        <div className="brand brand--center">STRACH <span>pod Prahou</span></div>
        <h1 className="login__title">Přihlášení brigádníka</h1>
        <label className="label">Jméno</label>
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" autoFocus />
        <label className="label">PIN</label>
        <input type="password" inputMode="numeric" value={pin}
          onChange={(e) => setPin(e.target.value)} autoComplete="current-password" />
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
          {busy ? 'Přihlašuji…' : 'Přihlásit'}
        </button>
        {error && <p className="msg msg--error">{error}</p>}
        <p className="hint">Přihlášení si zařízení pamatuje 30 dní. Na sdíleném počítači se odhlas.</p>
      </form>
    </div>
  )
}
