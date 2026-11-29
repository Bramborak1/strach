import React, { useEffect, useRef, useState } from 'react'
import LoginNamePin from './LoginNamePin'
import ChangePin from './ChangePin'
import AdminUserOverview from './AdminUserOverview'
import AdminWorkers from './AdminWorkers'
import UserEarningsOverview from './UserEarningsOverview'
import { ADMIN_NAME } from './lib/calc'

const INACTIVITY_LIMIT = 30 * 60 * 1000 // odhlášení po 30 min nečinnosti

const USER_TABS = [
  ['earnings', 'Moje záznamy'],
  ['pin', 'Změna PINu'],
]
const ADMIN_TABS = [
  ['adminOverview', 'Přehled výplat'],
  ['adminWorkers', 'Brigádníci'],
]

function App() {
  const [user, setUser] = useState(null)
  const [activeTab, setActiveTab] = useState('earnings')
  const timer = useRef()

  const logout = () => {
    setUser(null)
    setActiveTab('earnings')
  }

  useEffect(() => {
    if (!user) return
    const reset = () => {
      clearTimeout(timer.current)
      timer.current = setTimeout(logout, INACTIVITY_LIMIT)
    }
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart']
    events.forEach((ev) => window.addEventListener(ev, reset))
    reset()
    return () => {
      clearTimeout(timer.current)
      events.forEach((ev) => window.removeEventListener(ev, reset))
    }
  }, [user])

  if (!user) return <LoginNamePin onLogin={setUser} />

  const isAdmin = user.name === ADMIN_NAME

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__inner">
          <div className="brand">STRACH <span>brigádníci</span></div>
          <div className="topbar__user">
            <span className="muted">{user.name}</span>
            <button className="btn btn--ghost btn--small" onClick={logout}>Odhlásit</button>
          </div>
        </div>
        <nav className="tabs">
          {USER_TABS.map(([key, label]) => (
            <Tab key={key} id={key} label={label} active={activeTab} onSelect={setActiveTab} />
          ))}
          {isAdmin && <span className="tabs__sep" aria-hidden="true" />}
          {isAdmin && ADMIN_TABS.map(([key, label]) => (
            <Tab key={key} id={key} label={label} active={activeTab} onSelect={setActiveTab} admin />
          ))}
        </nav>
      </header>

      <main className="content">
        {activeTab === 'earnings' && <UserEarningsOverview user={user} />}
        {activeTab === 'pin' && <ChangePin user={user} />}
        {isAdmin && activeTab === 'adminOverview' && <AdminUserOverview />}
        {isAdmin && activeTab === 'adminWorkers' && <AdminWorkers />}
      </main>
    </div>
  )
}

function Tab({ id, label, active, onSelect, admin }) {
  return (
    <button
      className={`tab${active === id ? ' tab--on' : ''}${admin ? ' tab--admin' : ''}`}
      onClick={() => onSelect(id)}
    >
      {label}
    </button>
  )
}

export default App
