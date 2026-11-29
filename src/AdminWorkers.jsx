import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { loadUsers } from './lib/api'
import { ADMIN_NAME } from './lib/calc'

const validPin = (p) => /^\d{4,}$/.test(p)

// Správa brigádníků: přidat, změnit PIN, deaktivovat / znovu aktivovat.
// Deaktivace nemaže historii; smazat jde jen brigádníka bez záznamů.
export default function AdminWorkers() {
  const [users, setUsers] = useState(null)
  const [counts, setCounts] = useState({})
  const [message, setMessage] = useState(null)

  const reload = useCallback(async () => {
    try {
      const u = await loadUsers()
      const { data } = await supabase.from('earnings').select('user_name').eq('deleted', false)
      const c = {}
      for (const r of data || []) c[r.user_name] = (c[r.user_name] || 0) + 1
      setUsers(u)
      setCounts(c)
    } catch (e) {
      console.error(e)
      setMessage({ error: true, text: 'Seznam se nepodařilo načíst.' })
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const run = async (fn, okText) => {
    setMessage(null)
    const { error } = await fn()
    if (error) {
      console.error(error)
      const text = error.code === '23505' ? 'Brigádník s tímto jménem už existuje.'
        : error.code === '42703' ? 'Deaktivace zatím není zapnutá v databázi.'
        : 'Akce se nepovedla.'
      setMessage({ error: true, text })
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
      <AddWorker onAdd={(name, pin) =>
        run(() => supabase.from('users').insert([{ name, pin }]), `Brigádník ${name} přidán.`)} />

      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}

      <div className="card">
        <h2 className="card__title">Aktivní ({active.length})</h2>
        <ul className="people">
          {active.map((u) => (
            <Person key={u.id} u={u} count={counts[u.name] || 0} run={run} />
          ))}
        </ul>
      </div>

      {inactive.length > 0 && (
        <div className="card">
          <h2 className="card__title">Neaktivní ({inactive.length})</h2>
          <p className="hint">Nemůžou se přihlásit, jejich historie a výplaty zůstávají.</p>
          <ul className="people">
            {inactive.map((u) => (
              <Person key={u.id} u={u} count={counts[u.name] || 0} run={run} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function AddWorker({ onAdd }) {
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
    </form>
  )
}

function Person({ u, count, run }) {
  const [mode, setMode] = useState(null) // 'pin' | 'deactivate' | 'delete'
  const [pin, setPin] = useState('')
  const isAdmin = u.name === ADMIN_NAME

  const close = () => { setMode(null); setPin('') }

  return (
    <li className="person">
      <div className="person__row">
        <div>
          <strong>{u.name}</strong>
          <span className="muted small"> · {count} záznamů</span>
        </div>
        <div className="actions">
          <button className="btn btn--ghost btn--small" onClick={() => setMode(mode === 'pin' ? null : 'pin')}>PIN</button>
          {!isAdmin && (u.active ? (
            <button className="btn btn--ghost btn--small" onClick={() => setMode(mode === 'deactivate' ? null : 'deactivate')}>Odebrat</button>
          ) : (
            <button className="btn btn--ghost btn--small"
              onClick={() => run(() => supabase.from('users').update({ active: true }).eq('id', u.id), `${u.name} je znovu aktivní.`)}>
              Aktivovat
            </button>
          ))}
          {!isAdmin && count === 0 && (
            <button className="btn btn--danger btn--small" onClick={() => setMode(mode === 'delete' ? null : 'delete')}>Smazat</button>
          )}
        </div>
      </div>

      {mode === 'pin' && (
        <form className="person__panel inline" onSubmit={async (e) => {
          e.preventDefault()
          if (!validPin(pin)) return
          if (await run(() => supabase.from('users').update({ pin }).eq('id', u.id), `PIN pro ${u.name} změněn.`)) close()
        }}>
          <input value={pin} inputMode="numeric" placeholder="Nový PIN (4+ číslic)" onChange={(e) => setPin(e.target.value)} />
          <button className="btn btn--primary btn--small" disabled={!validPin(pin)}>Uložit</button>
          <button type="button" className="btn btn--ghost btn--small" onClick={close}>Zrušit</button>
        </form>
      )}

      {mode === 'deactivate' && (
        <div className="person__panel">
          <p>{u.name} se už nepřihlásí. Historie i vyúčtování zůstanou, kdykoli jde znovu aktivovat.</p>
          <div className="inline">
            <button className="btn btn--danger btn--small"
              onClick={async () => { if (await run(() => supabase.from('users').update({ active: false }).eq('id', u.id), `${u.name} odebrán(a).`)) close() }}>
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
              onClick={() => run(() => supabase.from('users').delete().eq('id', u.id), `${u.name} smazán(a).`)}>
              Ano, smazat
            </button>
            <button className="btn btn--ghost btn--small" onClick={close}>Zrušit</button>
          </div>
        </div>
      )}
    </li>
  )
}
