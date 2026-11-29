import React, { useState } from 'react'
import { supabase } from './supabaseClient'
import { TYPES, PAYMENTS } from './lib/calc'

const FORM_TYPES = [
  ['hra', 'Hra', '600 Kč'],
  ['lastminute', 'Last minute', '700 Kč'],
  ['noshow', 'No-show', '200 Kč'],
  ['uklid', 'Úklid / pláště', '50 Kč/h'],
  ['jine', 'Jiné', 'vlastní částka'],
]

export default function EarningsForm({ user, onSubmitted }) {
  const [type, setType] = useState('hra')
  const [hours, setHours] = useState('')
  const [payment, setPayment] = useState('kartou')
  const [amount, setAmount] = useState('')
  const [customAmount, setCustomAmount] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState(null)
  const [saving, setSaving] = useState(false)

  const isGame = type === 'hra' || type === 'lastminute'

  const reset = () => {
    setType('hra'); setHours(''); setPayment('kartou')
    setAmount(''); setCustomAmount(''); setNote('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMessage(null)

    let finalAmount = 0
    if (type === 'uklid') {
      if (!Number.isInteger(Number(hours)) || Number(hours) < 1) return setMessage({ error: true, text: 'Zadej počet hodin (celé číslo).' })
      finalAmount = Number(hours) * TYPES.uklid.perHour
    } else if (type === 'jine') {
      if (customAmount === '' || isNaN(Number(customAmount)))
        return setMessage({ error: true, text: 'Zadej odměnu v Kč.' })
      if (!note.trim()) return setMessage({ error: true, text: 'Napiš, za co odměna je.' })
      finalAmount = Number(customAmount)
    } else if (type === 'noshow') {
      finalAmount = TYPES.noshow.reward
    } else if (isGame && payment === 'hotove') {
      if (amount === '' || isNaN(Number(amount)))
        return setMessage({ error: true, text: 'Zadej částku přijatou v hotovosti.' })
      finalAmount = Number(amount)
    }

    setSaving(true)
    const { error } = await supabase.from('earnings').insert([{
      user_name: user.name,
      type,
      hours: type === 'uklid' ? Number(hours) : null,
      payment: isGame ? payment : null,
      amount: finalAmount,
      note: note.trim() || null,
      deleted: false,
    }])
    setSaving(false)

    if (error) {
      console.error('Chyba při ukládání:', error)
      return setMessage({ error: true, text: 'Záznam se nepodařilo uložit. Zkus to znovu.' })
    }
    setMessage({ error: false, text: `Uloženo: ${TYPES[type].label}` })
    reset()
    onSubmitted?.()
  }

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <h2 className="card__title">Nový záznam</h2>

      <div className="chips">
        {FORM_TYPES.map(([key, label, hint]) => (
          <button
            type="button"
            key={key}
            className={`chip${type === key ? ' chip--on' : ''}`}
            style={{ '--accent': TYPES[key].color }}
            onClick={() => { setType(key); setMessage(null) }}
          >
            <strong>{label}</strong>
            <small>{hint}</small>
          </button>
        ))}
      </div>

      {isGame && (
        <>
          <label className="label">Jak zákazník platil</label>
          <div className="segmented">
            {Object.entries(PAYMENTS).map(([key, label]) => (
              <button
                type="button"
                key={key}
                className={payment === key ? 'on' : ''}
                onClick={() => setPayment(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {payment === 'hotove' && (
            <>
              <label className="label">Přijatá hotovost (Kč)</label>
              <input type="number" inputMode="numeric" value={amount}
                onChange={(e) => setAmount(e.target.value)} placeholder="např. 1990" />
            </>
          )}
        </>
      )}

      {type === 'uklid' && (
        <>
          <label className="label">Počet hodin</label>
          <input type="number" inputMode="numeric" min="1" step="1" value={hours}
            onChange={(e) => setHours(e.target.value)} placeholder="např. 2" />
        </>
      )}

      {type === 'jine' && (
        <>
          <label className="label">Odměna (Kč)</label>
          <input type="number" inputMode="numeric" value={customAmount}
            onChange={(e) => setCustomAmount(e.target.value)} placeholder="např. 500" />
        </>
      )}

      <label className="label">{type === 'jine' ? 'Za co' : 'Poznámka (nepovinné)'}</label>
      <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
        placeholder={type === 'jine' ? 'např. pomoc s akcí' : ''} />

      <button type="submit" className="btn btn--primary btn--block" disabled={saving}>
        {saving ? 'Ukládám…' : 'Uložit záznam'}
      </button>
      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}
    </form>
  )
}
