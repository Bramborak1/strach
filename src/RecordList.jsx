import React, { useState } from 'react'
import { TYPES, PAYMENTS, recordValue, groupByMonth, kc } from './lib/calc'

const PAGE = 3 // počet měsíců zobrazených na začátku

export default function RecordList({ records }) {
  const [months, setMonths] = useState(PAGE)
  if (!records.length) return <p className="muted">Zatím žádné záznamy.</p>

  const groups = groupByMonth(records)
  return (
    <div className="records">
      {groups.slice(0, months).map((g) => {
        const total = g.items.reduce((s, r) => s + recordValue(r), 0)
        return (
          <section key={g.key} className="month">
            <header className="month__head">
              <span className="month__name">{g.label}</span>
              <span className="month__meta">{g.items.length} záznamů · práce {kc(total)}</span>
            </header>
            <ul className="rows">
              {g.items.map((r) => <Row key={r.id} r={r} />)}
            </ul>
          </section>
        )
      })}
      {groups.length > months && (
        <button className="btn btn--ghost btn--block" onClick={() => setMonths(months + PAGE)}>
          Zobrazit starší
        </button>
      )}
    </div>
  )
}

function Row({ r }) {
  const isReturn = r.type === 'vyplata' && Number(r.amount) < 0
  const t = isReturn
    ? { label: 'Vrácení firmě', color: '#f59e0b' }
    : TYPES[r.type] || { label: r.type, color: '#888' }
  const d = new Date(r.created_at)
  const value = recordValue(r)
  let detail = ''
  if (r.type === 'uklid') detail = `${r.hours || 0} h`
  if (r.payment) detail = PAYMENTS[r.payment] || r.payment
  if (r.payment === 'hotove') detail = `Hotově ${kc(r.amount)}`

  return (
    <li className="row" style={{ '--accent': t.color }}>
      <span className="row__date">
        {d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}
      </span>
      <span className="row__main">
        <span className="row__type">{t.label}</span>
        {(detail || r.note) && (
          <span className="row__sub">{[detail, r.note].filter(Boolean).join(' · ')}</span>
        )}
      </span>
      <span className={`row__amount${isReturn ? ' row__amount--return' : r.type === 'vyplata' ? ' row__amount--payout' : ''}`}>
        {r.type === 'vyplata' ? kc(r.amount) : value ? `+${kc(value)}` : ''}
      </span>
    </li>
  )
}
