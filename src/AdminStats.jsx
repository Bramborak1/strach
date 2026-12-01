import React, { useEffect, useMemo, useState } from 'react'
import { loadRecords } from './lib/api'
import { monthKey, monthLabel, kc, recordValue } from './lib/calc'

// Statistiky podle měsíců: hry podle typu a hry, podíl hotovosti, náklady na brigádníky.
export default function AdminStats({ settings }) {
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    loadRecords().then(setRecords).catch((e) => setError(e.message))
  }, [])

  const gameTypes = settings.types.filter((t) => t.has_game).map((t) => t.key)
  const paymentTypes = settings.types.filter((t) => t.has_payment).map((t) => t.key)
  const games = settings.games

  const data = useMemo(() => {
    if (!records) return null
    const byMonth = {}
    const people = {}
    const currentMonth = monthKey(new Date().toISOString())
    for (const r of records) {
      if (r.type === 'vyplata') continue
      const m = monthKey(r.created_at)
      const row = (byMonth[m] ||= { games: {}, noGame: 0, types: {}, paid: 0, cash: 0, cost: 0 })
      row.types[r.type] = (row.types[r.type] || 0) + 1
      row.cost += recordValue(r)
      if (gameTypes.includes(r.type)) {
        if (r.game) row.games[r.game] = (row.games[r.game] || 0) + 1
        else row.noGame += 1
      }
      if (paymentTypes.includes(r.type)) {
        row.paid += 1
        if (r.payment === 'hotove') row.cash += 1
      }
      if (m === currentMonth) {
        const p = (people[r.user_name] ||= { count: 0, value: 0 })
        p.count += 1
        p.value += recordValue(r)
      }
    }
    return {
      months: Object.keys(byMonth).sort().reverse().slice(0, 12).map((k) => ({ key: k, ...byMonth[k] })),
      people: Object.entries(people).sort((a, b) => b[1].value - a[1].value),
      currentMonth,
    }
  }, [records])

  if (error) return <p className="msg msg--error">{error}</p>
  if (!data) return <p className="muted">Načítám…</p>

  const shownTypes = settings.types.filter((t) => data.months.some((m) => m.types[t.key]))

  return (
    <div className="stack">
      <div className="card">
        <h2 className="card__title">Po měsících (posledních 12)</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Měsíc</th>
                {games.map((g) => <th key={g.key} className="num">{g.label}</th>)}
                <th className="num">Hra nezadána</th>
                {shownTypes.map((t) => <th key={t.key} className="num hide-sm">{t.label}</th>)}
                <th className="num">Hotově</th>
                <th className="num">Odměny</th>
              </tr>
            </thead>
            <tbody>
              {data.months.map((m) => (
                <tr key={m.key}>
                  <td className="cap">{monthLabel(m.key)}</td>
                  {games.map((g) => <td key={g.key} className="num">{m.games[g.key] || 0}</td>)}
                  <td className="num muted">{m.noGame}</td>
                  {shownTypes.map((t) => <td key={t.key} className="num hide-sm">{m.types[t.key] || 0}</td>)}
                  <td className="num">{m.paid ? `${Math.round((m.cash / m.paid) * 100)} %` : '–'}</td>
                  <td className="num">{kc(m.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Hru brigádníci vybírají od {new Date().toLocaleDateString('cs-CZ')}, starší záznamy jsou „nezadána“. Hotově = podíl her placených v hotovosti. Odměny = co jsme za měsíc brigádníkům „vydělali“.</p>
      </div>

      <div className="card">
        <h2 className="card__title">Brigádníci – {monthLabel(data.currentMonth)}</h2>
        {data.people.length === 0 ? <p className="muted">Tento měsíc zatím nic.</p> : (
          <table className="table">
            <thead><tr><th>Brigádník</th><th className="num">Záznamů</th><th className="num">Odměny</th></tr></thead>
            <tbody>
              {data.people.map(([name, p]) => (
                <tr key={name}><td>{name}</td><td className="num">{p.count}</td><td className="num">{kc(p.value)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
