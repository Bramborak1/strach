import React, { useCallback, useEffect, useState } from 'react'
import LoginNamePin from './LoginNamePin'
import ChangePin from './ChangePin'
import AdminUserOverview from './AdminUserOverview'
import AdminWorkers from './AdminWorkers'
import AdminSettings from './AdminSettings'
import AdminStats from './AdminStats'
import UserEarningsOverview from './UserEarningsOverview'
import { getToken, logout as apiLogout, rpc, setUnauthorizedHandler } from './lib/api'
import { setSettings } from './lib/calc'

const USER_TABS = [
  ['earnings', 'Moje záznamy'],
  ['pin', 'Změna PINu'],
]
const ADMIN_TABS = [
  ['adminOverview', 'Přehled výplat'],
  ['adminWorkers', 'Brigádníci'],
  ['adminStats', 'Statistiky'],
  ['adminSettings', 'Nastavení'],
]

function App() {
  const [user, setUser] = useState(null)
  const [settings, setSettingsState] = useState(null)
  const [booting, setBooting] = useState(!!getToken())
  const [activeTab, setActiveTab] = useState('earnings')

  const reset = useCallback(() => {
    setUser(null)
    setSettingsState(null)
    setActiveTab('earnings')
  }, [])

  const reloadSettings = useCallback(async () => {
    const s = await rpc('api_settings')
    setSettings(s)
    setSettingsState(s)
  }, [])

  useEffect(() => { setUnauthorizedHandler(reset) }, [reset])

  // obnovení přihlášení po načtení stránky
  useEffect(() => {
    if (!getToken()) return
    rpc('api_me')
      .then(async (u) => { await reloadSettings(); setUser(u) })
      .catch(() => {})
      .finally(() => setBooting(false))
  }, [reloadSettings])

  const handleLogin = async (u) => {
    await reloadSettings()
    setUser(u)
  }

  const logout = async () => {
    await apiLogout()
    reset()
  }

  if (booting) return <div className="login"><p className="muted">Načítám…</p></div>
  if (!user || !settings) return <LoginNamePin onLogin={handleLogin} />

  const isAdmin = user.is_admin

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
        {activeTab === 'earnings' && <UserEarningsOverview user={user} settings={settings} />}
        {activeTab === 'pin' && <ChangePin />}
        {isAdmin && activeTab === 'adminOverview' && <AdminUserOverview />}
        {isAdmin && activeTab === 'adminWorkers' && <AdminWorkers me={user} settings={settings} />}
        {isAdmin && activeTab === 'adminStats' && <AdminStats settings={settings} />}
        {isAdmin && activeTab === 'adminSettings' && (
          <AdminSettings settings={settings} onSaved={reloadSettings} />
        )}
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
