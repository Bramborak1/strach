import React, { useState } from 'react'
import { supabase } from './supabaseClient'

export default function ChangePin({ user }) {
  const [oldPin, setOldPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [message, setMessage] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMessage(null)
    if (newPin !== confirmPin) return setMessage({ error: true, text: 'Nové PINy se neshodují.' })
    if (!/^\d{4,}$/.test(newPin)) return setMessage({ error: true, text: 'PIN musí mít aspoň 4 číslice.' })

    const { data } = await supabase
      .from('users').select('id').eq('name', user.name).eq('pin', oldPin).maybeSingle()
    if (!data) return setMessage({ error: true, text: 'Současný PIN není správný.' })

    const { error } = await supabase.from('users').update({ pin: newPin }).eq('id', data.id)
    if (error) return setMessage({ error: true, text: 'PIN se nepodařilo změnit.' })
    setMessage({ error: false, text: 'PIN byl změněn.' })
    setOldPin(''); setNewPin(''); setConfirmPin('')
  }

  return (
    <div className="narrow">
      <form className="card form" onSubmit={handleSubmit}>
        <h2 className="card__title">Změna PINu</h2>
        <label className="label">Současný PIN</label>
        <input type="password" inputMode="numeric" value={oldPin} onChange={(e) => setOldPin(e.target.value)} />
        <label className="label">Nový PIN</label>
        <input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNewPin(e.target.value)} />
        <label className="label">Nový PIN znovu</label>
        <input type="password" inputMode="numeric" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value)} />
        <button type="submit" className="btn btn--primary btn--block">Změnit PIN</button>
        {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}
      </form>
    </div>
  )
}
