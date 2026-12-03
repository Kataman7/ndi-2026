import type { ActorId } from './mission'

export const actors: ActorId[] = ['explorer', 'CH2019', 'QrX16']
export const actorNames = { explorer: 'Explorer', CH2019: 'CH2019', QrX16: 'QrX16' }

export function actorElement(id: ActorId) {
  const root = document.createElement('span')
  root.className = `namib-actor namib-actor--${id}`
  const art = document.createElement('span')
  art.className = 'namib-actor-art'
  const heading = document.createElement('span')
  heading.className = 'namib-actor-heading'
  heading.setAttribute('aria-hidden', 'true')
  const label = document.createElement('span')
  label.className = 'namib-actor-label'
  label.textContent = actorNames[id]
  root.append(heading, art, label)
  return root
}
