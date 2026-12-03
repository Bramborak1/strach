import React, { useState } from 'react'
import { rpc } from './lib/api'
import { PAYMENTS, kc, parseNumber, rateFor } from './lib/calc'

const hintFor = (t, myRates) => {
  const rate = rateFor(t, myRates)
  if (t.kind === 'fixed') return kc(rate)
  if (t.kind === 'hourly') return `${kc(rate)}/h`
  if (t.kind === 'cash') return 'voucher apod.'
  return 'vlastní částka'
}

export default function EarningsForm({ settings, onSubmitted }) {
  const types = settings.types.filter((t) => t.active)
  const games = settings.games.filter((g) => g.active)
  const [typeKey, setTypeKey] = useState(types[0]?.key)
  const [hours, setHours] = useState('')
  const [payment, setPayment] = useState('kartou')
  const [game, setGame] = useState('')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState(null)
  const [saving, setSaving] = useState(false)

  const type = types.find((t) => t.key === typeKey) || types[0]
  if (!type) return <div className="card"><p className="muted">Nejsou nastavené žádné typy odměn.</p></div>
  const needsGame = type.has_game && games.length > 0

  const reset = () => {
    setHours(''); setPayment('kartou'); setGame(''); setAmount(''); setNote('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMessage(null)
    if (needsGame && !game) return setMessage({ error: true, text: 'Vyber hru.' })
    if (type.kind === 'hourly' && !(parseNumber(hours) > 0))
      return setMessage({ error: true, text: 'Zadej počet hodin.' })
    if (type.kind === 'custom' || type.kind === 'cash') {
      if (amount === '' || isNaN(parseNumber(amount))) return setMessage({ error: true, text: 'Zadej částku.' })
      if (type.kind === 'cash' && !(parseNumber(amount) > 0)) return setMessage({ error: true, text: 'Zadej kladnou částku.' })
      if (!note.trim()) return setMessage({ error: true, text: 'Napiš, za co to je.' })
    }
    if (type.has_payment && payment === 'hotove' && (amount === '' || isNaN(parseNumber(amount))))
      return setMessage({ error: true, text: 'Zadej částku přijatou v hotovosti.' })

    setSaving(true)
    try {
      await rpc('api_add_record', {
        p: {
          type: type.key,
          hours: type.kind === 'hourly' ? parseNumber(hours) : null,
          payment: type.has_payment ? payment : null,
          amount: type.kind === 'custom' || type.kind === 'cash' || (type.has_payment && payment === 'hotove') ? parseNumber(amount) : null,
          game: needsGame ? game : null,
          note,
        },
      })
      setMessage({ error: false, text: type.kind === 'cash' ? `Uloženo: přijatá hotovost ${kc(parseNumber(amount))}` : `Uloženo: ${type.label}` })
      reset()
      onSubmitted?.()
    } catch (err) {
      setMessage({ error: true, text: err.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="card form" onSubmit={handleSubmit}>
      <h2 className="card__title">Nový záznam</h2>

      <div className="chips">
        {types.map((t) => (
          <button type="button" key={t.key}
            className={`chip${type.key === t.key ? ' chip--on' : ''}`}
            style={{ '--accent': t.color }}
            onClick={() => { setTypeKey(t.key); setMessage(null); setAmount('') }}>
            <strong>{t.label}</strong>
            <small>{hintFor(t, settings.my_rates)}</small>
          </button>
        ))}
      </div>

      {needsGame && (
        <>
          <label className="label">Hra</label>
          <div className="segmented">
            {games.map((g) => (
              <button type="button" key={g.key} className={game === g.key ? 'on' : ''} onClick={() => setGame(g.key)}>
                {g.label}
              </button>
            ))}
          </div>
        </>
      )}

      {type.has_payment && (
        <>
          <label className="label">Jak zákazník platil</label>
          <div className="segmented">
            {Object.entries(PAYMENTS).map(([key, label]) => (
              <button type="button" key={key} className={payment === key ? 'on' : ''} onClick={() => setPayment(key)}>
                {label}
              </button>
            ))}
          </div>
          {payment === 'hotove' && (
            <>
              <label className="label">Přijatá hotovost (Kč)</label>
              <input type="text" inputMode="decimal" value={amount}
                onChange={(e) => setAmount(e.target.value)} placeholder="např. 1990" />
            </>
          )}
        </>
      )}

      {type.kind === 'hourly' && (
        <>
          <label className="label">Počet hodin</label>
          <input type="text" inputMode="decimal" value={hours}
            onChange={(e) => setHours(e.target.value)} placeholder="např. 1,5" />
        </>
      )}

      {type.kind === 'custom' && (
        <>
          <label className="label">Částka (Kč)</label>
          <input type="text" inputMode="decimal" value={amount}
            onChange={(e) => setAmount(e.target.value)} placeholder="např. 500" />
        </>
      )}

      {type.kind === 'cash' && (
        <>
          <p className="hint">Hotovost, kterou jsi dostal(a) mimo hru, třeba za voucher. Přičte se k hotovosti u tebe a odečte při vyúčtování.</p>
          <label className="label">Přijatá hotovost (Kč)</label>
          <input type="text" inputMode="decimal" value={amount}
            onChange={(e) => setAmount(e.target.value.replace('-', ''))} placeholder="např. 1990" />
        </>
      )}

      <label className="label">{type.kind === 'custom' || type.kind === 'cash' ? 'Za co' : 'Poznámka (nepovinné)'}</label>
      <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
        placeholder={type.kind === 'custom' ? 'např. pomoc s akcí' : type.kind === 'cash' ? 'např. voucher na Řezníka, p. Nováková' : ''} />

      <button type="submit" className="btn btn--primary btn--block" disabled={saving}>
        {saving ? 'Ukládám…' : 'Uložit záznam'}
      </button>
      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}
    </form>
  )
}
