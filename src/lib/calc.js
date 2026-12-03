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
