// Jediné místo s pravidly odměn a výpočtem zůstatku.
export const ADMIN_NAME = 'Milan'
export const DEBT_ALERT = 4000

export const TYPES = {
  hra: { label: 'Hra', reward: 600, color: '#ef4444' },
  lastminute: { label: 'Last minute', reward: 700, color: '#f59e0b' },
  noshow: { label: 'No-show', reward: 200, color: '#a855f7' },
  uklid: { label: 'Úklid', perHour: 50, color: '#3b82f6' },
  jine: { label: 'Jiné', color: '#14b8a6' },
  bonus: { label: 'Bonus', reward: 1000, color: '#eab308' },
  vyplata: { label: 'Výplata', color: '#22c55e' },
}

export const PAYMENTS = {
  kartou: 'Kartou',
  hotove: 'Hotově',
  voucher: 'Voucher',
  qr: 'QR',
}

export function recordValue(r) {
  if (r.type === 'vyplata') return 0
  if (r.type === 'uklid') return (r.hours || 0) * TYPES.uklid.perHour
  if (r.type === 'jine') return Number(r.amount || 0)
  return TYPES[r.type]?.reward || 0
}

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

export function groupByMonth(records) {
  const groups = []
  let current = null
  for (const r of records) {
    const d = new Date(r.created_at)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    if (!current || current.key !== key) {
      current = {
        key,
        label: d.toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' }),
        items: [],
      }
      groups.push(current)
    }
    current.items.push(r)
  }
  return groups
}
