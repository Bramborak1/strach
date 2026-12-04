import React, { useState } from 'react'
import { rpc } from './lib/api'
import { kc, parseNumber } from './lib/calc'

const KINDS = {
  fixed: 'Pevná částka',
  hourly: 'Za hodinu',
  custom: 'Částku zadá brigádník',
  cash: 'Příjem hotovosti (bez odměny)',
}
const COLORS = ['#ef4444', '#f59e0b', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#a855f7', '#ec4899', '#9ca3af']

// Nastavení sazeb a typů odměn + seznam her. Změna sazby platí jen pro nové záznamy.
export default function AdminSettings({ settings, onSaved }) {
  const [message, setMessage] = useState(null)

  const save = async (fn, okText) => {
    setMessage(null)
    try {
      await fn()
      await onSaved()
      setMessage({ error: false, text: okText })
      return true
    } catch (e) {
      setMessage({ error: true, text: e.message })
      return false
    }
  }

  return (
    <div className="stack narrow narrow--wide">
      <div className="card">
        <h2 className="card__title">Za co a kolik vyplácíme</h2>
        <p className="hint hint--top">Změna sazby platí jen pro nové záznamy, staré zůstanou, jak byly. Standardní sazbu mají všichni, komu v „Brigádníci → Sazby“ nenastavíš osobní. Typ, který už nechceš používat, vypni (historie zůstane).</p>
        <ul className="people">
          {settings.types.map((t) => (
            <RewardType key={t.key} t={t}
              onSave={(p) => save(() => rpc('api_save_reward_type', { p }), `Uloženo: ${p.label}`)} />
          ))}
        </ul>
        <NewRewardType onSave={(p) => save(() => rpc('api_save_reward_type', { p }), `Přidáno: ${p.label}`)} />
      </div>

      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}

      <div className="card">
        <h2 className="card__title">Hry</h2>
        <p className="hint hint--top">U typů s volbou hry brigádník vybírá, kterou hru vedl. Slouží pro statistiky.</p>
        <ul className="people">
          {settings.games.map((g) => (
            <li className="person" key={g.key}>
              <div className="person__row">
                <div>
                  <strong>{g.label}</strong>
                  {!g.active && <span className="badge">vypnuto</span>}
                </div>
                <button className="btn btn--ghost btn--small"
                  onClick={() => save(() => rpc('api_save_game', { p: { ...g, active: !g.active } }), `${g.label}: ${g.active ? 'vypnuto' : 'zapnuto'}`)}>
                  {g.active ? 'Vypnout' : 'Zapnout'}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <NewGame onSave={(label) => save(() => rpc('api_save_game', { p: { label, sort: 100 } }), `Přidána hra ${label}`)} />
      </div>
    </div>
  )
}

function describe(t) {
  const start = t.start_rate != null && Number(t.start_rate) !== Number(t.rate)
    ? `, nástupní ${kc(t.start_rate)}${t.kind === 'hourly' ? ' / h' : ''}` : ''
  if (t.kind === 'fixed') return kc(t.rate) + start
  if (t.kind === 'hourly') return `${kc(t.rate)} / h` + start
  if (t.kind === 'cash') return 'brigádník zapíše přijatou hotovost'
  return 'částku zadá brigádník'
}

function RewardType({ t, onSave }) {
  const [edit, setEdit] = useState(false)
  return (
    <li className="person">
      <div className="person__row">
        <div className="type-name" style={{ '--accent': t.color }}>
          <strong>{t.label}</strong>
          <span className="muted small"> · {describe(t)}</span>
          {!t.active && <span className="badge">vypnuto</span>}
        </div>
        <div className="actions">
          <button className="btn btn--ghost btn--small" onClick={() => setEdit(!edit)}>Upravit</button>
          <button className="btn btn--ghost btn--small" onClick={() => onSave({ ...t, active: !t.active })}>
            {t.active ? 'Vypnout' : 'Zapnout'}
          </button>
        </div>
      </div>
      {edit && <TypeForm initial={t} onCancel={() => setEdit(false)}
        onSave={async (p) => { if (await onSave(p)) setEdit(false) }} />}
    </li>
  )
}

function NewRewardType({ onSave }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button className="btn btn--ghost btn--block mt" onClick={() => setOpen(true)}>+ Přidat typ odměny</button>
  return (
    <div className="mt">
      <TypeForm
        initial={{ label: '', kind: 'fixed', rate: '', has_payment: false, has_game: false, color: COLORS[5], active: true, sort: 50 }}
        onCancel={() => setOpen(false)}
        onSave={async (p) => { if (await onSave(p)) setOpen(false) }} />
    </div>
  )
}

function TypeForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState({ ...initial, rate: String(initial.rate ?? ''), start_rate: initial.start_rate == null ? '' : String(initial.start_rate) })
  const [err, setErr] = useState('')
  const set = (k, v) => setF({ ...f, [k]: v })

  const submit = (e) => {
    e.preventDefault()
    if (!f.label.trim()) return setErr('Zadej název.')
    const withRate = f.kind === 'fixed' || f.kind === 'hourly'
    const rate = withRate ? parseNumber(f.rate) : 0
    if (withRate && !(rate >= 0)) return setErr('Zadej sazbu.')
    const start = withRate && String(f.start_rate).trim() !== '' ? parseNumber(f.start_rate) : null
    if (start != null && !(start >= 0)) return setErr('Nástupní sazba musí být číslo.')
    setErr('')
    onSave({ ...f, label: f.label.trim(), rate, start_rate: start })
  }

  return (
    <form className="person__panel form" onSubmit={submit}>
      <div className="grid2">
        <div>
          <label className="label">Název</label>
          <input value={f.label} onChange={(e) => set('label', e.target.value)} placeholder="např. Víkendová směna" />
        </div>
        <div>
          <label className="label">Jak se počítá</label>
          <select value={f.kind} onChange={(e) => set('kind', e.target.value)}>
            {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
      </div>
      {(f.kind === 'fixed' || f.kind === 'hourly') && (
        <div className="grid2">
          <div>
            <label className="label">{f.kind === 'hourly' ? 'Standardní sazba za hodinu (Kč)' : 'Standardní odměna (Kč)'}</label>
            <input value={f.rate} inputMode="decimal" onChange={(e) => set('rate', e.target.value)} />
          </div>
          <div>
            <label className="label">Nástupní sazba (Kč)</label>
            <input value={f.start_rate} inputMode="decimal" onChange={(e) => set('start_rate', e.target.value)} placeholder="stejná jako standardní" />
          </div>
        </div>
      )}
      {(f.kind === 'fixed' || f.kind === 'hourly') && (
        <p className="hint">Nástupní sazbu dostane nově přidaný brigádník, dokud mu ji v „Brigádníci → Sazby“ nezměníš. Prázdné = hned standardní.</p>
      )}
      {f.kind !== 'cash' && (
        <label className="check"><input type="checkbox" checked={f.has_payment} onChange={(e) => set('has_payment', e.target.checked)} /> Ptát se, jak zákazník platil (hotovost se počítá do vyúčtování)</label>
      )}
      <label className="check"><input type="checkbox" checked={f.has_game} onChange={(e) => set('has_game', e.target.checked)} /> Ptát se, o kterou hru šlo</label>
      <label className="label">Barva</label>
      <div className="swatches">
        {COLORS.map((c) => (
          <button type="button" key={c} className={`swatch${f.color === c ? ' swatch--on' : ''}`}
            style={{ background: c }} onClick={() => set('color', c)} aria-label={c} />
        ))}
      </div>
      <div className="inline mt">
        <button type="submit" className="btn btn--primary btn--small">Uložit</button>
        <button type="button" className="btn btn--ghost btn--small" onClick={onCancel}>Zrušit</button>
      </div>
      {err && <p className="msg msg--error">{err}</p>}
    </form>
  )
}

function NewGame({ onSave }) {
  const [label, setLabel] = useState('')
  return (
    <form className="inline mt" onSubmit={async (e) => {
      e.preventDefault()
      if (label.trim() && await onSave(label.trim())) setLabel('')
    }}>
      <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nová hra" />
      <button className="btn btn--ghost btn--small" disabled={!label.trim()}>Přidat</button>
    </form>
  )
}
