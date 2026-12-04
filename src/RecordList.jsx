import React, { useState } from 'react'
import { PAYMENTS, recordValue, groupByMonth, kc, typeInfo, gameLabel, isCashIncome } from './lib/calc'

const PAGE = 3 // počet měsíců zobrazených na začátku

// canDelete(r) => bool, onDelete(r) => Promise; closedMonths: Set klíčů 'YYYY-MM-01'
export default function RecordList({ records, canDelete, onDelete, closedMonths }) {
  const [months, setMonths] = useState(PAGE)
  if (!records.length) return <p className="muted">Zatím žádné záznamy.</p>

  const groups = groupByMonth(records)
  return (
    <div className="records">
      {groups.slice(0, months).map((g) => {
        const total = g.items.reduce((s, r) => s + recordValue(r), 0)
        const closed = closedMonths?.has(g.key)
        return (
          <section key={g.key} className="month">
            <header className="month__head">
              <span className="month__name">
                {g.label}
                {closed && <span className="badge">uzavřeno</span>}
              </span>
              <span className="month__meta">{g.items.length} záznamů · práce {kc(total)}</span>
            </header>
            <ul className="rows">
              {g.items.map((r) => (
                <Row key={r.id} r={r} deletable={!closed && canDelete?.(r)} onDelete={onDelete} />
              ))}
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

function Row({ r, deletable, onDelete }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const isReturn = r.type === 'vyplata' && Number(r.amount) < 0
  const t = isReturn ? { label: 'Vrácení firmě', color: '#f59e0b' } : typeInfo(r.type)
  const d = new Date(r.created_at)
  const value = recordValue(r)
  const cash = isCashIncome(r)
  const details = []
  if (r.game) details.push(gameLabel(r.game))
  if (r.hours) details.push(`${String(r.hours).replace('.', ',')} h`)
  if (r.payment && !cash) details.push(r.payment === 'hotove' ? `Hotově ${kc(r.amount)}` : PAYMENTS[r.payment] || r.payment)
  if (r.note) details.push(r.note)

  return (
    <li className="row" style={{ '--accent': t.color }}>
      <span className="row__date">
        {d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' })}
      </span>
      <span className="row__main">
        <span className="row__type">{t.label}</span>
        {details.length > 0 && <span className="row__sub">{details.join(' · ')}</span>}
      </span>
      <span className="row__end">
        <span className={`row__amount${isReturn ? ' row__amount--return' : r.type === 'vyplata' ? ' row__amount--payout' : cash ? ' row__amount--cash' : ''}`}>
          {r.type === 'vyplata' || cash ? kc(r.amount) : value ? `+${kc(value)}` : ''}
        </span>
        {deletable && !confirm && (
          <button className="row__del" title="Smazat záznam" onClick={() => setConfirm(true)}>✕</button>
        )}
      </span>
      {confirm && (
        <span className="row__confirm">
          Smazat tento záznam?
          <button className="btn btn--danger btn--small" disabled={busy}
            onClick={async () => { setBusy(true); try { await onDelete(r) } finally { setBusy(false); setConfirm(false) } }}>
            Smazat
          </button>
          <button className="btn btn--ghost btn--small" onClick={() => setConfirm(false)}>Ne</button>
        </span>
      )}
    </li>
  )
}
