import React from 'react'
import { kc, DEBT_ALERT } from './lib/calc'

export default function SummaryCard({ summary, perspective = 'user' }) {
  const { hotovost, hodnota, vyplaceno, zbyva } = summary
  let tone = 'zero'
  let headline = 'Vše vyrovnáno'
  if (zbyva > 0) {
    tone = 'owed'
    headline = perspective === 'user' ? `Firma ti dluží ${kc(zbyva)}` : `Zbývá vyplatit ${kc(zbyva)}`
  } else if (zbyva < 0) {
    tone = 'due'
    headline = perspective === 'user' ? `Máš odevzdat ${kc(-zbyva)}` : `Má odevzdat ${kc(-zbyva)}`
  }
  return (
    <div className={`summary summary--${tone}`}>
      <div className="summary__headline">{headline}</div>
      {perspective === 'admin' && zbyva > DEBT_ALERT && (
        <div className="summary__alert">Dluh přesahuje {kc(DEBT_ALERT)}</div>
      )}
      <div className="summary__stats">
        <div><span>Hodnota práce</span><strong>{kc(hodnota)}</strong></div>
        <div><span>Hotovost u sebe</span><strong>{kc(hotovost)}</strong></div>
        <div><span>Vyplaceno</span><strong>{kc(vyplaceno)}</strong></div>
      </div>
    </div>
  )
}
