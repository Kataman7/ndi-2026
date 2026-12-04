import { useEffect, useState } from 'react'
import { api, type EscapeRecord } from '../api'
import { EscapeGame } from './EscapeGame'
import './escape.css'

const MODULES = [
  ['🦿', 'LOCOMOTION'],
  ['🛡️', 'BLINDAGE'],
  ['🦾', 'BRAS'],
  ['👁️', 'CAPTEURS'],
  ['⚛️', 'NOYAU'],
] as const

// Défi « Cyber Escape »: the launch card, then the full-screen security console.
export function Escape() {
  const [open, setOpen] = useState(false)
  const [record, setRecord] = useState<EscapeRecord | null>(null)

  useEffect(() => {
    api.escapeRecord().then(setRecord, () => undefined)
  }, [])

  return (
    <section className="esc-page">
      <div className="esc-top">
        <h1>Cyber Escape</h1>
        <span className="esc-chip">{record ? `Record : ${record.score} pts · ${'★'.repeat(record.stars)}` : 'Record : —'}</span>
      </div>
      <div className="esc-launch">
        <div className="k">{'// ALERTE SÉCURITÉ · ROBOT QrX16'}</div>
        <div className="esc-glitch" data-t="INTRUSION DÉTECTÉE">
          INTRUSION DÉTECTÉE
        </div>
        <p>
          Un virus attaque le robot mule QrX16. Ses 5 modules sont corrompus. Ouvrez la console de sécurité, résolvez les
          énigmes (cryptographie, réseau, hameçonnage, web, binaire) et reconstruisez-le pièce par pièce.
        </p>
        <div className="esc-mods-prev" aria-hidden="true">
          {MODULES.map(([icon, name]) => (
            <div key={name}>
              <b>{icon}</b>
              {name}
            </div>
          ))}
        </div>
        <button type="button" className="main" onClick={() => setOpen(true)}>
          ▶ Ouvrir la console de sécurité
        </button>
      </div>
      {open && <EscapeGame onClose={() => setOpen(false)} onRecord={(r) => r && setRecord(r)} />}
    </section>
  )
}
