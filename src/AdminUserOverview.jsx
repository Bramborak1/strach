import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'
import SummaryCard from './SummaryCard'
import RecordList from './RecordList'
import { loadRecords, loadUsers } from './lib/api'
import { summarize, kc, DEBT_ALERT } from './lib/calc'

// Přehled všech brigádníků v jedné tabulce + detail vybraného.
export default function AdminUserOverview() {
  const [users, setUsers] = useState([])
  const [records, setRecords] = useState(null)
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      const [u, r] = await Promise.all([loadUsers(), loadRecords()])
      setUsers(u)
      setRecords(r)
      setError('')
    } catch (e) {
      console.error(e)
      setError('Data se nepodařilo načíst.')
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const rows = useMemo(() => {
    if (!records) return []
    return users
      .map((u) => {
        const own = records.filter((r) => r.user_name === u.name)
        return { ...u, records: own, summary: summarize(own), last: own[0]?.created_at }
      })
      // neaktivní ukázat jen dokud nejsou vyrovnaní
      .filter((u) => u.active || Math.round(u.summary.zbyva) !== 0)
      .sort((a, b) => b.summary.zbyva - a.summary.zbyva)
  }, [users, records])

  const current = rows.find((r) => r.name === selected)
  const totalOwed = rows.reduce((s, r) => s + Math.max(0, r.summary.zbyva), 0)
  const totalDue = rows.reduce((s, r) => s + Math.max(0, -r.summary.zbyva), 0)

  if (error) return <p className="msg msg--error">{error}</p>
  if (!records) return <p className="muted">Načítám…</p>

  return (
    <div className="stack">
      <div className="kpis">
        <div className="kpi"><span>Firma dluží celkem</span><strong>{kc(totalOwed)}</strong></div>
        <div className="kpi"><span>Brigádníci mají odevzdat</span><strong>{kc(totalDue)}</strong></div>
        <div className="kpi"><span>Aktivní brigádníci</span><strong>{users.filter((u) => u.active).length}</strong></div>
      </div>

      <div className="card">
        <h2 className="card__title">Stav účtů</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Brigádník</th>
                <th className="num">Zbývá vyplatit</th>
                <th className="num hide-sm">Hodnota práce</th>
                <th className="num hide-sm">Hotovost u sebe</th>
                <th className="num hide-sm">Vyplaceno</th>
                <th className="hide-sm">Poslední záznam</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.name}
                  className={`clickable${selected === r.name ? ' selected' : ''}`}
                  onClick={() => setSelected(selected === r.name ? '' : r.name)}
                >
                  <td>
                    {r.name}
                    {!r.active && <span className="badge">neaktivní</span>}
                  </td>
                  <td className={`num strong ${r.summary.zbyva > DEBT_ALERT ? 'alert' : r.summary.zbyva < 0 ? 'due' : ''}`}>
                    {kc(r.summary.zbyva)}
                  </td>
                  <td className="num hide-sm">{kc(r.summary.hodnota)}</td>
                  <td className="num hide-sm">{kc(r.summary.hotovost)}</td>
                  <td className="num hide-sm">{kc(r.summary.vyplaceno)}</td>
                  <td className="hide-sm muted">
                    {r.last ? new Date(r.last).toLocaleDateString('cs-CZ') : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Klikni na brigádníka pro detail a zadání výplaty. Záporná částka = má odevzdat hotovost.</p>
      </div>

      {current && (
        <div className="layout">
          <div className="layout__side">
            <h2 className="section-title">{current.name}</h2>
            <SummaryCard summary={current.summary} perspective="admin" />
            <PayoutForm
              name={current.name}
              suggested={current.summary.zbyva}
              onSaved={reload}
            />
          </div>
          <div className="layout__main card">
            <h2 className="card__title">Historie – {current.name}</h2>
            <RecordList records={current.records} />
          </div>
        </div>
      )}
    </div>
  )
}

function PayoutForm({ name, suggested, onSaved }) {
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState(null)

  useEffect(() => { setAmount(''); setNote(''); setMessage(null) }, [name])

  const submit = async (e) => {
    e.preventDefault()
    const value = Number(amount)
    if (!amount || isNaN(value) || value === 0)
      return setMessage({ error: true, text: 'Zadej částku (kladnou nebo zápornou).' })

    const { error } = await supabase.from('earnings').insert([{
      user_name: name, type: 'vyplata', amount: value, note: note.trim() || null, deleted: false,
    }])
    if (error) return setMessage({ error: true, text: 'Výplatu se nepodařilo uložit.' })
    setMessage({ error: false, text: `Výplata ${kc(value)} uložena.` })
    setAmount(''); setNote('')
    onSaved()
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2 className="card__title">Zadat výplatu</h2>
      <label className="label">Částka (Kč)</label>
      <div className="inline">
        <input type="number" inputMode="numeric" value={amount}
          onChange={(e) => setAmount(e.target.value)} />
        {Math.round(suggested) !== 0 && (
          <button type="button" className="btn btn--ghost btn--small"
            onClick={() => setAmount(String(Math.round(suggested)))}>
            Doplnit {kc(suggested)}
          </button>
        )}
      </div>
      <label className="label">Poznámka (nepovinné)</label>
      <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="submit" className="btn btn--primary btn--block">Uložit výplatu</button>
      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}
    </form>
  )
}
