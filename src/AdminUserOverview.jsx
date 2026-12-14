import React, { useCallback, useEffect, useMemo, useState } from 'react'
import SummaryCard from './SummaryCard'
import RecordList from './RecordList'
import YearLimits from './YearLimits'
import { loadRecords, loadUsers, loadClosings, rpc } from './lib/api'
import {
  summarize, kc, DEBT_ALERT, monthKey, monthLabel, downloadCsv, parseNumber,
  recordValue, typeInfo, gameLabel, PAYMENTS, isCashIncome,
  yearStats, limitLevel, YEAR_INCOME_LIMIT, YEAR_HOURS_LIMIT, MONTH_INCOME_LIMIT,
} from './lib/calc'

const nextMonth = (key) => {
  const d = new Date(key + 'T12:00:00')
  d.setMonth(d.getMonth() + 1)
  return monthKey(d.toISOString())
}

// Měsíční vyúčtování: pohyby v měsíci + zůstatek ke konci měsíce
function statement(records, key) {
  const inMonth = records.filter((r) => monthKey(r.created_at) === key)
  const upToEnd = records.filter((r) => monthKey(r.created_at) < nextMonth(key))
  return { ...summarize(inMonth), count: inMonth.length, zustatek: summarize(upToEnd).zbyva, inMonth }
}

// Přehled všech brigádníků v jedné tabulce + detail vybraného.
export default function AdminUserOverview() {
  const [users, setUsers] = useState([])
  const [records, setRecords] = useState(null)
  const [closings, setClosings] = useState([])
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [exportMonth, setExportMonth] = useState(monthKey(new Date().toISOString()))

  const reload = useCallback(async () => {
    try {
      const [u, r, c] = await Promise.all([loadUsers(), loadRecords(), loadClosings()])
      setUsers(u)
      setRecords(r)
      setClosings(c)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => { reload() }, [reload])

  const rows = useMemo(() => {
    if (!records) return []
    return users
      .map((u) => {
        const own = records.filter((r) => r.user_name === u.name)
        const year = yearStats(own)
        const level = [limitLevel(year.mesic, MONTH_INCOME_LIMIT), limitLevel(year.prijem, YEAR_INCOME_LIMIT, year.odhad?.prijem), limitLevel(year.hodiny, YEAR_HOURS_LIMIT, year.odhad?.hodiny)]
        return { ...u, records: own, summary: summarize(own), last: own[0]?.created_at, year, level }
      })
      // neaktivní ukázat jen dokud nejsou vyrovnaní
      .filter((u) => u.active || Math.round(u.summary.zbyva) !== 0)
      .sort((a, b) => b.summary.zbyva - a.summary.zbyva)
  }, [users, records])

  const months = useMemo(() => {
    const set = new Set((records || []).map((r) => monthKey(r.created_at)))
    set.add(monthKey(new Date().toISOString()))
    return [...set].sort().reverse()
  }, [records])

  if (error && !records) return <p className="msg msg--error">{error}</p>
  if (!records) return <p className="muted">Načítám…</p>

  const current = rows.find((r) => r.name === selected)
  const totalOwed = rows.reduce((s, r) => s + Math.max(0, r.summary.zbyva), 0)
  const nearLimit = rows.filter((r) => r.level.some((l) => l !== 'ok'))
  const totalDue = rows.reduce((s, r) => s + Math.max(0, -r.summary.zbyva), 0)

  const exportAll = () => {
    const out = [['Brigádník', 'Záznamů', 'Hodnota práce', 'Hotovost u sebe', 'Vyplaceno / vráceno', 'Zůstatek ke konci měsíce', 'Uzavřeno']]
    for (const r of rows) {
      const s = statement(r.records, exportMonth)
      const closed = closings.some((c) => c.user_name === r.name && c.month === exportMonth)
      out.push([r.name, s.count, s.hodnota, s.hotovost, s.vyplaceno, Math.round(s.zustatek), closed ? 'ano' : 'ne'])
    }
    downloadCsv(`vyuctovani-${exportMonth.slice(0, 7)}.csv`, out)
  }

  return (
    <div className="stack">
      <div className="kpis">
        <div className="kpi"><span>Firma dluží celkem</span><strong>{kc(totalOwed)}</strong></div>
        <div className="kpi"><span>Brigádníci mají odevzdat</span><strong>{kc(totalDue)}</strong></div>
        <div className="kpi"><span>Aktivní brigádníci</span><strong>{users.filter((u) => u.active).length}</strong></div>
        <div className="kpi"><span>U limitu (měsíc / rok)</span><strong className={nearLimit.length ? 'due' : ''}>{nearLimit.length ? nearLimit.map((r) => r.name).join(', ') : 'nikdo'}</strong></div>
      </div>

      <div className="card">
        <div className="card__head card__head--wrap">
          <h2 className="card__title">Stav účtů</h2>
          <div className="inline">
            <select value={exportMonth} onChange={(e) => setExportMonth(e.target.value)} className="select--small">
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
            <button className="btn btn--ghost btn--small" onClick={exportAll}>Export do Excelu</button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Brigádník</th>
                <th className="num">Zbývá vyplatit</th>
                <th className="num">Tento měsíc</th>
                <th className="num">Letos</th>
                <th className="num hide-sm">Hodnota práce</th>
                <th className="num hide-sm">Hotovost u sebe</th>
                <th className="num hide-sm">Vyplaceno</th>
                <th className="hide-sm">Poslední záznam</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}
                  className={`clickable${selected === r.name ? ' selected' : ''}`}
                  onClick={() => setSelected(selected === r.name ? '' : r.name)}>
                  <td>
                    {r.name}
                    {!r.active && <span className="badge">neaktivní</span>}
                  </td>
                  <td className={`num strong ${r.summary.zbyva > DEBT_ALERT ? 'alert' : r.summary.zbyva < 0 ? 'due' : ''}`}>
                    {kc(r.summary.zbyva)}
                  </td>
                  <td className={`num ${r.level[0] === 'over' ? 'alert' : r.level[0] !== 'ok' ? 'warn' : ''}`}>
                    {kc(r.year.mesic)}
                    <div className="small muted">bez odvodů zbývá {kc(Math.max(0, MONTH_INCOME_LIMIT - r.year.mesic))}</div>
                  </td>
                  <td className={`num ${r.level.slice(1).includes('over') ? 'alert' : r.level.slice(1).some((l) => l !== 'ok') ? 'warn' : ''}`}>
                    {kc(r.year.prijem)}
                    <div className="small muted">zbývá {kc(Math.max(0, YEAR_INCOME_LIMIT - r.year.prijem))} · {Math.round(r.year.hodiny)} h</div>
                  </td>
                  <td className="num hide-sm">{kc(r.summary.hodnota)}</td>
                  <td className="num hide-sm">{kc(r.summary.hotovost)}</td>
                  <td className="num hide-sm">{kc(r.summary.vyplaceno)}</td>
                  <td className="hide-sm muted">{r.last ? new Date(r.last).toLocaleDateString('cs-CZ') : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Klikni na brigádníka pro měsíční vyúčtování, výplatu nebo vrácení hotovosti. Záporná částka = má odevzdat hotovost. Tento měsíc = odměny vůči limitu DPP 12 500 Kč (nad něj se platí odvody), Letos = vůči 205 600 Kč a 300 h. Žlutě nad 80 % limitu nebo když roční limit tempem přeleze, červeně po překročení. Export stáhne vyúčtování vybraného měsíce pro všechny.</p>
      </div>

      <CashIncome records={records} />

      {error && <p className="msg msg--error">{error}</p>}

      {current && (
        <Detail key={current.name} row={current} closings={closings} onChanged={reload} onError={setError} />
      )}
    </div>
  )
}

function Detail({ row, closings, onChanged, onError }) {
  const months = useMemo(() => {
    const set = new Set(row.records.map((r) => monthKey(r.created_at)))
    set.add(monthKey(new Date().toISOString()))
    return [...set].sort().reverse()
  }, [row.records])
  const [month, setMonth] = useState(months[0])
  const closedSet = new Set(closings.filter((c) => c.user_name === row.name).map((c) => c.month))
  const s = statement(row.records, month)
  const isClosed = closedSet.has(month)

  const setClosed = async (closed) => {
    try {
      await rpc('api_set_month_closed', { p_user: row.name, p_month: month, p_closed: closed })
      onChanged()
    } catch (e) { onError(e.message) }
  }

  const onDelete = async (r) => {
    try {
      await rpc('api_delete_record', { p_id: r.id })
      onChanged()
    } catch (e) { onError(e.message) }
  }

  const exportDetail = () => {
    const out = [['Datum', 'Typ', 'Hra', 'Hodiny', 'Platba', 'Hotovost / výplata', 'Odměna', 'Poznámka']]
    for (const r of [...s.inMonth].reverse()) {
      out.push([
        new Date(r.created_at).toLocaleString('cs-CZ'),
        r.type === 'vyplata' ? (Number(r.amount) < 0 ? 'Vrácení firmě' : 'Výplata') : typeInfo(r.type).label,
        r.game ? gameLabel(r.game) : '',
        r.hours ?? '',
        r.payment ? PAYMENTS[r.payment] || r.payment : '',
        r.payment === 'hotove' || r.type === 'vyplata' ? r.amount : '',
        recordValue(r) || '',
        r.note || '',
      ])
    }
    out.push([])
    out.push(['Hodnota práce', s.hodnota])
    out.push(['Hotovost u sebe', s.hotovost])
    out.push(['Vyplaceno / vráceno', s.vyplaceno])
    out.push(['Zůstatek ke konci měsíce', Math.round(s.zustatek)])
    downloadCsv(`vyuctovani-${row.name}-${month.slice(0, 7)}.csv`, out)
  }

  return (
    <div className="layout">
      <div className="layout__side">
        <h2 className="section-title">{row.name}</h2>
        <SummaryCard summary={row.summary} perspective="admin" />
        <YearLimits records={row.records} perspective="admin" />

        <div className="card">
          <div className="card__head">
            <h2 className="card__title">Vyúčtování</h2>
            <select value={month} onChange={(e) => setMonth(e.target.value)} className="select--small">
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </div>
          <dl className="statement">
            <dt>Záznamů</dt><dd>{s.count}</dd>
            <dt>Hodnota práce</dt><dd>{kc(s.hodnota)}</dd>
            <dt>Hotovost u sebe</dt><dd>{kc(s.hotovost)}</dd>
            <dt>Vyplaceno / vráceno</dt><dd>{kc(s.vyplaceno)}</dd>
            <dt className="strong">Zůstatek ke konci měsíce</dt>
            <dd className={`strong ${s.zustatek < 0 ? 'due' : ''}`}>{kc(s.zustatek)}</dd>
          </dl>
          <div className="inline inline--wrap">
            {isClosed ? (
              <>
                <span className="badge badge--ok">Měsíc uzavřen</span>
              </>
            ) : (
              <button className="btn btn--ghost btn--small" onClick={() => setClosed(true)}>Uzavřít měsíc</button>
            )}
            <button className="btn btn--ghost btn--small" onClick={exportDetail}>Export do Excelu</button>
          </div>
          <p className="hint">V uzavřeném měsíci nejde mazat záznamy.</p>
        </div>

        <PayoutForm name={row.name} suggested={row.summary.zbyva} onSaved={onChanged} />
      </div>
      <div className="layout__main card">
        <h2 className="card__title">Historie – {row.name}</h2>
        <RecordList records={row.records} canDelete={() => true} onDelete={onDelete} closedMonths={closedSet} />
      </div>
    </div>
  )
}

function PayoutForm({ name, suggested, onSaved }) {
  // Částka se zadává vždy kladně, směr určuje přepínač (na mobilu chybí mínus).
  const [direction, setDirection] = useState(suggested < 0 ? 'return' : 'pay')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [message, setMessage] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    const abs = Math.abs(parseNumber(amount))
    if (!amount || isNaN(abs) || abs === 0) return setMessage({ error: true, text: 'Zadej částku.' })
    const value = direction === 'return' ? -abs : abs
    try {
      await rpc('api_add_payout', { p_user: name, p_amount: value, p_note: note })
    } catch (err) {
      return setMessage({ error: true, text: err.message })
    }
    setMessage({
      error: false,
      text: direction === 'return' ? `Vrácení ${kc(abs)} od brigádníka uloženo.` : `Výplata ${kc(abs)} uložena.`,
    })
    setAmount(''); setNote('')
    onSaved()
  }

  const fill = () => {
    setDirection(suggested < 0 ? 'return' : 'pay')
    setAmount(String(Math.abs(Math.round(suggested))))
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2 className="card__title">Vyrovnání</h2>
      <div className="segmented">
        <button type="button" className={direction === 'pay' ? 'on' : ''} onClick={() => setDirection('pay')}>
          Vyplácím brigádníkovi
        </button>
        <button type="button" className={direction === 'return' ? 'on' : ''} onClick={() => setDirection('return')}>
          Brigádník vrací firmě
        </button>
      </div>
      <label className="label">Částka (Kč)</label>
      <div className="inline">
        <input type="text" inputMode="decimal" value={amount}
          onChange={(e) => setAmount(e.target.value.replace('-', ''))} />
        {Math.round(suggested) !== 0 && (
          <button type="button" className="btn btn--ghost btn--small" onClick={fill}>
            Vyrovnat vše ({kc(Math.abs(suggested))})
          </button>
        )}
      </div>
      <label className="label">Poznámka (nepovinné)</label>
      <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
        placeholder={direction === 'return' ? 'např. převod na účet' : ''} />
      <button type="submit" className="btn btn--primary btn--block">
        {direction === 'return' ? 'Uložit vrácení' : 'Uložit výplatu'}
      </button>
      {message && <p className={`msg ${message.error ? 'msg--error' : 'msg--ok'}`}>{message.text}</p>}
    </form>
  )
}

// Hotovost přijatá mimo hry (vouchery apod.) od všech brigádníků, posledních 60 dní.
function CashIncome({ records }) {
  const since = Date.now() - 60 * 24 * 60 * 60 * 1000
  const items = records.filter((r) => isCashIncome(r) && new Date(r.created_at).getTime() >= since)
  const total = items.reduce((s, r) => s + Number(r.amount || 0), 0)
  return (
    <div className="card">
      <div className="card__head">
        <h2 className="card__title">Přijatá hotovost mimo hry</h2>
        <span className="muted small">60 dní · {kc(total)}</span>
      </div>
      {items.length === 0 ? (
        <p className="muted">Za posledních 60 dní nikdo nezapsal hotovost mimo hry (vouchery apod.).</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Datum</th><th>Kdo</th><th className="num">Částka</th><th>Za co</th></tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td className="muted">{new Date(r.created_at).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{r.user_name}</td>
                  <td className="num strong">{kc(r.amount)}</td>
                  <td>{r.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">Brigádník ji zapisuje jako „Příjem hotovosti“. Počítá se do „Hotovost u sebe“, takže se mu odečte při vyúčtování.</p>
    </div>
  )
}
