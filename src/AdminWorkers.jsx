import React, { useCallback, useEffect, useState } from 'react'
import { loadUsers, loadRecords, rpc } from './lib/api'
import { kc, hasRate, parseNumber } from './lib/calc'

const validPin = (p) => /^\d{4,}$/.test(p)

// Správa brigádníků: přidat, změnit PIN, deaktivovat / znovu aktivovat.
// Deaktivace nemaže historii; smazat jde jen brigádníka bez záznamů.
export default function AdminWorkers({ me, settings }) {
  const rateTypes = settings.types.filter((t) => hasRate(t) && t.active)
  const [users, setUsers] = useState(null)
  const [counts, setCounts] = useState({})
  const [message, setMessage] = useState(null)

  const reload = useCallback(async () => {
    try {
      const [u, data] = await Promise.all([loadUsers(), loadRecords()])
      const c = {}
      for (const r of data) c[r.user_name] = (c[r.user_name] || 0) + 1
      setUsers(u)
      setCounts(c)
    } catch (e) {
      setMessage({ error: true, text: e.message })
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const run = async (fn, okText) => {
    setMessage(null)
    try {
      await fn()
    } catch (e) {
      setMessage({ error: true, text: e.message })
      return false
    }
    setMessage({ error: false, text: okText })
    reload()
    return true
  }

  if (!users) return <p className="muted">Načítám…</p>
  const active = users.filter((u) => u.active)
  const inactive = users.filter((u) => !u.active)

  return (
    <div className="stack narrow">
      <AddWorker rateTypes={rateTypes} onAdd={(name, pin) =>
        run(() => rpc('api_add_user', { p_name: name, p_pin: pin }), `Brigádník ${name} přidán.`)} />

      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}

      <div className="card">
        <h2 className="card__title">Aktivní ({active.length})</h2>
        <ul className="people">
          {active.map((u) => (
            <Person key={u.id} u={u} me={me} count={counts[u.name] || 0} run={run} rateTypes={rateTypes} />
          ))}
        </ul>
      </div>

      {inactive.length > 0 && (
        <div className="card">
          <h2 className="card__title">Neaktivní ({inactive.length})</h2>
          <p className="hint">Nemůžou se přihlásit, jejich historie a výplaty zůstávají.</p>
          <ul className="people">
            {inactive.map((u) => (
              <Person key={u.id} u={u} me={me} count={counts[u.name] || 0} run={run} rateTypes={rateTypes} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function AddWorker({ onAdd, rateTypes }) {
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    if (!name.trim()) return setErr('Zadej jméno.')
    if (!validPin(pin)) return setErr('PIN musí mít aspoň 4 číslice.')
    if (await onAdd(name.trim(), pin)) { setName(''); setPin('') }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2 className="card__title">Přidat brigádníka</h2>
      <div className="grid2">
        <div>
          <label className="label">Jméno (pro přihlášení)</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="např. Jana" />
        </div>
        <div>
          <label className="label">Počáteční PIN</label>
          <input value={pin} inputMode="numeric" onChange={(e) => setPin(e.target.value)} placeholder="4+ číslic" />
        </div>
      </div>
      <button type="submit" className="btn btn--primary btn--block">Přidat</button>
      {err && <p className="msg msg--error">{err}</p>}
      <p className="hint">PIN pak brigádníkovi pošli, změnit si ho může sám v „Změna PINu“.</p>
      <p className="hint">Nový brigádník dostane nástupní sazby: {rateTypes.map((t) => `${t.label} ${kc(t.start_rate ?? t.rate)}${t.kind === 'hourly' ? '/h' : ''}`).join(', ')}. Upravíš je u něj tlačítkem „Sazby“, nástupní sazby v Nastavení.</p>
    </form>
  )
}

function Person({ u, me, count, run, rateTypes }) {
  const [mode, setMode] = useState(null) // 'pin' | 'rates' | 'deactivate' | 'delete'
  const [pin, setPin] = useState('')
  const [webId, setWebId] = useState(u.web_user_id ? String(u.web_user_id) : '')
  const isAdmin = u.id === me.id

  const close = () => { setMode(null); setPin(''); setWebId(u.web_user_id ? String(u.web_user_id) : '') }

  return (
    <li className="person">
      <div className="person__row">
        <div>
          <strong>{u.name}</strong>
          <span className="muted small"> · {count} záznamů</span>
          <RateSummary u={u} rateTypes={rateTypes} />
          <div className="muted small">{u.web_user_id ? `Účet na webu: ${u.web_user_id} (hry se zapisují samy)` : 'Účet na webu nepropojený'}</div>
        </div>
        <div className="actions">
          <button className="btn btn--ghost btn--small" onClick={() => setMode(mode === 'rates' ? null : 'rates')}>Sazby</button>
          <button className="btn btn--ghost btn--small" onClick={() => setMode(mode === 'pin' ? null : 'pin')}>PIN</button>
          <button className="btn btn--ghost btn--small" onClick={() => setMode(mode === 'web' ? null : 'web')}>Web</button>
          {!isAdmin && (u.active ? (
            <button className="btn btn--ghost btn--small" onClick={() => setMode(mode === 'deactivate' ? null : 'deactivate')}>Odebrat</button>
          ) : (
            <button className="btn btn--ghost btn--small"
              onClick={() => run(() => rpc('api_update_user', { p_id: u.id, p: { active: true } }), `${u.name} je znovu aktivní.`)}>
              Aktivovat
            </button>
          ))}
          {false && !isAdmin && count === 0 && ( /* mazání brigádníka zatím vypnuté (chybí api_delete_user) */
            <button className="btn btn--danger btn--small" onClick={() => setMode(mode === 'delete' ? null : 'delete')}>Smazat</button>
          )}
        </div>
      </div>

      {mode === 'pin' && (
        <form className="person__panel inline" onSubmit={async (e) => {
          e.preventDefault()
          if (!validPin(pin)) return
          if (await run(() => rpc('api_update_user', { p_id: u.id, p: { pin } }), `PIN pro ${u.name} změněn.`)) close()
        }}>
          <input value={pin} inputMode="numeric" placeholder="Nový PIN (4+ číslic)" onChange={(e) => setPin(e.target.value)} />
          <button className="btn btn--primary btn--small" disabled={!validPin(pin)}>Uložit</button>
          <button type="button" className="btn btn--ghost btn--small" onClick={close}>Zrušit</button>
        </form>
      )}

      {mode === 'web' && (
        <form className="person__panel" onSubmit={async (e) => {
          e.preventDefault()
          const id = webId.trim() === '' ? null : Number(webId)
          if (id !== null && !(Number.isInteger(id) && id > 0)) return
          if (await run(() => rpc('api_set_web_user', { p_id: u.id, p_web_user_id: id }),
            id ? `${u.name} propojen(a) s účtem ${id} na webu.` : `Propojení ${u.name} s webem zrušeno.`)) setMode(null)
        }}>
          <p className="hint">Číslo účtu najdeš v administraci webu › Uživatelé (sloupec ID). Hry, kde je {u.name} na webu master, se po uložení výsledku zapíšou sem samy. Prázdné = nepropojovat.</p>
          <div className="inline">
            <input value={webId} inputMode="numeric" placeholder="ID na webu" onChange={(e) => setWebId(e.target.value)} />
            <button className="btn btn--primary btn--small">Uložit</button>
            <button type="button" className="btn btn--ghost btn--small" onClick={close}>Zrušit</button>
          </div>
        </form>
      )}

      {mode === 'rates' && (
        <RatesForm u={u} rateTypes={rateTypes} onCancel={close}
          onSave={async (p) => { if (await run(() => rpc('api_set_user_rates', { p_id: u.id, p }), `Sazby pro ${u.name} uloženy. Platí pro nové záznamy.`)) close() }} />
      )}

      {mode === 'deactivate' && (
        <div className="person__panel">
          <p>{u.name} se už nepřihlásí. Historie i vyúčtování zůstanou, kdykoli jde znovu aktivovat.</p>
          <div className="inline">
            <button className="btn btn--danger btn--small"
              onClick={async () => { if (await run(() => rpc('api_update_user', { p_id: u.id, p: { active: false } }), `${u.name} odebrán(a).`)) close() }}>
              Ano, odebrat
            </button>
            <button className="btn btn--ghost btn--small" onClick={close}>Zrušit</button>
          </div>
        </div>
      )}

      {mode === 'delete' && (
        <div className="person__panel">
          <p>{u.name} nemá žádné záznamy, smazání je trvalé.</p>
          <div className="inline">
            <button className="btn btn--danger btn--small"
              onClick={() => run(() => rpc('api_delete_user', { p_id: u.id }), `${u.name} smazán(a).`)}>
              Ano, smazat
            </button>
            <button className="btn btn--ghost btn--small" onClick={close}>Zrušit</button>
          </div>
        </div>
      )}
    </li>
  )
}

const unit = (t) => (t.kind === 'hourly' ? ' / h' : '')

// Osobní sazby, které se liší od standardu (jinak nic, ať je seznam přehledný).
function RateSummary({ u, rateTypes }) {
  const own = rateTypes.filter((t) => u.rates?.[t.key] != null && Number(u.rates[t.key]) !== Number(t.rate))
  if (!own.length) return null
  return (
    <div className="muted small">
      Osobní sazby: {own.map((t) => `${t.label} ${kc(u.rates[t.key])}${unit(t)}`).join(' · ')}
    </div>
  )
}

function RatesForm({ u, rateTypes, onSave, onCancel }) {
  const [vals, setVals] = useState(() =>
    Object.fromEntries(rateTypes.map((t) => [t.key, u.rates?.[t.key] != null ? String(u.rates[t.key]) : ''])))
  const [err, setErr] = useState('')

  const submit = (e) => {
    e.preventDefault()
    const p = {}
    for (const t of rateTypes) {
      const v = String(vals[t.key]).trim()
      if (v === '') { p[t.key] = null; continue }
      const n = parseNumber(v)
      if (!(n >= 0)) return setErr(`${t.label}: zadej číslo.`)
      // stejná jako standardní = bez osobní sazby, ať ji pak posune změna standardu
      p[t.key] = n === Number(t.rate) ? null : n
    }
    setErr('')
    onSave(p)
  }

  return (
    <form className="person__panel form" onSubmit={submit}>
      <p className="hint hint--top">Prázdné pole = standardní sazba. Změna platí jen pro záznamy zapsané od teď, starší výplaty se nemění.</p>
      <div className="grid2">
        {rateTypes.map((t) => (
          <div key={t.key}>
            <label className="label">{t.label}{unit(t) && ' (za hodinu)'}</label>
            <input value={vals[t.key]} inputMode="decimal" placeholder={`standardní ${kc(t.rate)}`}
              onChange={(e) => setVals({ ...vals, [t.key]: e.target.value })} />
          </div>
        ))}
      </div>
      <div className="inline mt">
        <button type="submit" className="btn btn--primary btn--small">Uložit sazby</button>
        <button type="button" className="btn btn--ghost btn--small"
          onClick={() => setVals(Object.fromEntries(rateTypes.map((t) => [t.key, ''])))}>Vše standardní</button>
        <button type="button" className="btn btn--ghost btn--small" onClick={onCancel}>Zrušit</button>
      </div>
      {err && <p className="msg msg--error">{err}</p>}
    </form>
  )
}
