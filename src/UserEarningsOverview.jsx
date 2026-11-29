import React, { useCallback, useEffect, useState } from 'react'
import EarningsForm from './EarningsForm'
import SummaryCard from './SummaryCard'
import RecordList from './RecordList'
import { loadRecords } from './lib/api'
import { summarize } from './lib/calc'

export default function UserEarningsOverview({ user }) {
  const [records, setRecords] = useState(null)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      setRecords(await loadRecords(user.name))
      setError('')
    } catch (e) {
      console.error(e)
      setError('Záznamy se nepodařilo načíst.')
    }
  }, [user.name])

  useEffect(() => { reload() }, [reload])

  return (
    <div className="layout">
      <div className="layout__side">
        {records && <SummaryCard summary={summarize(records)} />}
        <EarningsForm user={user} onSubmitted={reload} />
      </div>
      <div className="layout__main card">
        <div className="card__head">
          <h2 className="card__title">Historie</h2>
          <button className="btn btn--ghost btn--small" onClick={reload}>Obnovit</button>
        </div>
        {error && <p className="msg msg--error">{error}</p>}
        {records ? <RecordList records={records} /> : <p className="muted">Načítám…</p>}
      </div>
    </div>
  )
}
