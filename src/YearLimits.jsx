import React from 'react'
import {
  kc, yearStats, limitLevel, monthKey, monthLabel, YEAR_INCOME_LIMIT, MONTH_INCOME_LIMIT, YEAR_HOURS_LIMIT, HOURS_PER_GAME,
} from './lib/calc'

const hod = (n) => `${Math.round(n).toLocaleString('cs-CZ')} h`

function Bar({ label, value, limit, projected, fmt, rest }) {
  const level = limitLevel(value, limit, projected)
  const pct = Math.min(100, (value / limit) * 100)
  return (
    <div className={`limit limit--${level}`}>
      <div className="limit__row">
        <span>{label}</span>
        <strong>{fmt(value)} <span className="muted">/ {fmt(limit)}</span></strong>
      </div>
      <div className="limit__bar"><div style={{ width: `${pct}%` }} /></div>
      <div className="limit__row small">
        <span className="limit__note">
          {level === 'over' && `Překročeno o ${fmt(value - limit)}`}
          {level === 'warn' && `Pozor, zbývá jen ${fmt(limit - value)}`}
          {level === 'pace' && `Tímto tempem to do konce roku přeleze (odhad ${fmt(projected)})`}
          {level === 'ok' && rest(limit - value)}
        </span>
      </div>
    </div>
  )
}

// Kolik si brigádník letos vydělal a kolik mu zbývá do ročních limitů.
export default function YearLimits({ records, perspective = 'user' }) {
  const s = yearStats(records)
  const you = perspective === 'user'
  return (
    <div className="card">
      <div className="card__head">
        <h2 className="card__title">Limity {s.year}</h2>
        <span className="muted small">{s.hry} her</span>
      </div>
      <Bar label={`${monthLabel(monthKey(new Date().toISOString())).replace(/^./, (c) => c.toUpperCase())}`}
        value={s.mesic} limit={MONTH_INCOME_LIMIT} fmt={kc}
        rest={(r) => `Bez odvodů zbývá ${kc(r)}, tj. asi ${Math.floor(r / 600)} her`} />
      <Bar label="Za celý rok" value={s.prijem} limit={YEAR_INCOME_LIMIT}
        projected={s.odhad?.prijem} fmt={kc} rest={(r) => `Do hranice zbývá ${kc(r)}`} />
      <Bar label="Odpracováno (odhad)" value={s.hodiny} limit={YEAR_HOURS_LIMIT}
        projected={s.odhad?.hodiny} fmt={hod} rest={(r) => `Zbývá ${hod(r)}, tj. asi ${Math.floor(r / HOURS_PER_GAME)} her`} />
      <p className="hint">
        Nad {kc(MONTH_INCOME_LIMIT)} za měsíc se z dohody platí sociální a zdravotní pojištění.
        Do {kc(YEAR_INCOME_LIMIT)} za rok {you ? 'ti' : 'mu'} při podepsaném prohlášení poplatníka nezůstane žádná daň.
        Na DPP lze u nás odpracovat max. {YEAR_HOURS_LIMIT} h ročně; hra se počítá jako {HOURS_PER_GAME} h, „Jiné“ se do hodin nepočítá.
        Příjem hotovosti a výplaty se nepočítají.
      </p>
    </div>
  )
}
