import React, { useCallback, useEffect, useState } from 'react'
import EarningsForm from './EarningsForm'
import SummaryCard from './SummaryCard'
import RecordList from './RecordList'
import YearLimits from './YearLimits'
import { loadRecords, loadClosings, rpc } from './lib/api'
import { summarize } from './lib/calc'

const DAY = 24 * 60 * 60 * 1000

export default function UserEarningsOverview({ user, settings }) {
  const [records, setRecords] = useState(null)
  const [closed, setClosed] = useState(new Set())
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([loadRecords(user.name), loadClosings()])
      setRecords(r)
      setClosed(new Set(c.filter((x) => x.user_name === user.name).map((x) => x.month)))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [user.name])

  useEffect(() => { reload() }, [reload])

  const canDelete = (r) =>
    user.is_admin || (r.type !== 'vyplata' && Date.now() - new Date(r.created_at).getTime() < DAY)

  const onDelete = async (r) => {
    try {
      await rpc('api_delete_record', { p_id: r.id })
      await reload()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="layout">
      <div className="layout__side">
        {records && <SummaryCard summary={summarize(records)} />}
        {records && <YearLimits records={records} />}
        <EarningsForm settings={settings} onSubmitted={reload} />
      </div>
      <div className="layout__main card">
        <div className="card__head">
          <h2 className="card__title">Historie</h2>
          <button className="btn btn--ghost btn--small" onClick={reload}>Obnovit</button>
        </div>
        {!user.is_admin && <p className="hint hint--top">Chybný záznam můžeš smazat do 24 hodin (křížek vpravo).</p>}
        {error && <p className="msg msg--error">{error}</p>}
        {records
          ? <RecordList records={records} canDelete={canDelete} onDelete={onDelete} closedMonths={closed} />
          : <p className="muted">Načítám…</p>}
      </div>
    </div>
  )
}
