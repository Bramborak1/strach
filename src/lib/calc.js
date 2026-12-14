// Pravidla výpočtu zůstatku. Sazby a typy jsou v databázi (Nastavení),
// odměna se ukládá ke každému záznamu (sloupec value), takže změna sazby nemění historii.
export const DEBT_ALERT = 4000

export const PAYMENTS = { kartou: 'Kartou', hotove: 'Hotově', voucher: 'Voucher', qr: 'QR' }

let typeMap = {}
let gameMap = {}
export function setSettings({ types, games }) {
  typeMap = Object.fromEntries(types.map((t) => [t.key, t]))
  gameMap = Object.fromEntries(games.map((g) => [g.key, g]))
}
export const typeInfo = (key) =>
  key === 'vyplata' ? { label: 'Výplata', color: '#22c55e' } : typeMap[key] || { label: key, color: '#888888' }
export const gameLabel = (key) => gameMap[key]?.label || key

// Sazba, kterou dostane konkrétní brigádník (osobní, jinak standardní).
export const rateFor = (t, personal) => (personal && personal[t.key] != null ? Number(personal[t.key]) : Number(t.rate))
export const hasRate = (t) => t.kind === 'fixed' || t.kind === 'hourly'
export const isCashIncome = (r) => typeMap[r.type]?.kind === 'cash'

export const recordValue = (r) => (r.type === 'vyplata' ? 0 : Number(r.value || 0))

// zbyva > 0: firma dluží brigádníkovi; zbyva < 0: brigádník má odevzdat
export function summarize(records) {
  let hotovost = 0
  let hodnota = 0
  let vyplaceno = 0
  for (const r of records) {
    if (r.payment === 'hotove') hotovost += Number(r.amount || 0)
    if (r.type === 'vyplata') vyplaceno += Number(r.amount || 0)
    hodnota += recordValue(r)
  }
  return { hotovost, hodnota, vyplaceno, zbyva: hodnota - hotovost - vyplaceno }
}

export const kc = (n) => `${Math.round(Number(n) || 0).toLocaleString('cs-CZ')} Kč`

// klíč měsíce 'YYYY-MM-01' podle místního času
export const monthKey = (iso) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}
export const monthLabel = (key) =>
  new Date(key + 'T12:00:00').toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' })

export function groupByMonth(records) {
  const groups = []
  let current = null
  for (const r of records) {
    const key = monthKey(r.created_at)
    if (!current || current.key !== key) {
      current = { key, label: monthLabel(key), items: [] }
      groups.push(current)
    }
    current.items.push(r)
  }
  return groups
}

export const parseNumber = (s) => Number(String(s).replace(/\s/g, '').replace(',', '.'))

export function downloadCsv(filename, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// Roční limity brigádníka (DPP od 2027): hranice slevy na poplatníka a 300 hodin u jednoho zaměstnavatele.
// Hodiny se odhadují: hra = HOURS_PER_GAME, hodinová práce = zapsané hodiny, „Jiné“ hodiny nemá.
export const YEAR_INCOME_LIMIT = 205600
// DPP 2027: od této odměny za kalendářní měsíc u jedné firmy se platí sociální a zdravotní pojištění
export const MONTH_INCOME_LIMIT = 12500
export const YEAR_HOURS_LIMIT = 300
export const HOURS_PER_GAME = 2
export const LIMIT_WARN = 0.8

export function yearStats(records, year = new Date().getFullYear()) {
  let prijem = 0
  let hry = 0
  let hodiny = 0
  let mesic = 0
  const thisMonth = monthKey(new Date().toISOString())
  for (const r of records) {
    if (r.type === 'vyplata' || isCashIncome(r)) continue
    if (new Date(r.created_at).getFullYear() !== year) continue
    prijem += recordValue(r)
    if (monthKey(r.created_at) === thisMonth) mesic += recordValue(r)
    const t = typeMap[r.type]
    if (t?.kind === 'hourly') hodiny += Number(r.hours || 0)
    else if (t?.kind === 'fixed' && t.has_game) { hry += 1; hodiny += HOURS_PER_GAME }
  }
  // odhad do konce roku podle dosavadního tempa (jen pro letošek)
  const now = new Date()
  let odhad = null
  if (year === now.getFullYear()) {
    const start = new Date(year, 0, 1)
    const days = Math.max(1, (now - start) / 86400000)
    const total = (new Date(year + 1, 0, 1) - start) / 86400000
    odhad = { prijem: (prijem / days) * total, hodiny: (hodiny / days) * total }
  }
  return { year, prijem, hry, hodiny, mesic, odhad }
}

// 'ok' | 'pace' (tempem překročí) | 'warn' (nad 80 %) | 'over'
export function limitLevel(value, limit, projected) {
  if (value >= limit) return 'over'
  if (value >= limit * LIMIT_WARN) return 'warn'
  if (projected != null && projected >= limit) return 'pace'
  return 'ok'
}
