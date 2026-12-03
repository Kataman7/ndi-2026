import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { MissionMap } from './MissionMap'
import { actorPositions, destinations, observation, routes, timing, type ActorId, type Destination, type RouteId } from './mission'
import './cockpit.css'

const checklist = [
  { title: 'Water supply', icon: 'drop' },
  { title: 'Radio check', icon: 'radio' },
  { title: 'Route saved', icon: 'route' },
] as const

const robots = [
  { id: 'CH2019', name: 'Camera scout', battery: 74 },
  { id: 'QrX16', name: 'Support rover', battery: 86 },
] as const

type Panel = 'mission' | 'incident' | 'preview' | ActorId
type Replay = {
  elapsed: number
  playing: boolean
  reported: boolean
  panel: Panel
}

const initialReplay: Replay = { elapsed: 0, playing: false, reported: false, panel: 'mission' }

export function Cockpit({ backToCockpit = false }: { backToCockpit?: boolean }) {
  const [destination, setDestination] = useState<Destination>('canyon')
  const [route, setRoute] = useState<RouteId>('access-road')
  const [checked, setChecked] = useState([false, false, false])
  const [view, setView] = useState<'field' | 'base'>('field')
  const [replay, setReplay] = useState(initialReplay)
  const { elapsed, playing, reported, panel } = replay
  const completed = checked.filter(Boolean).length
  const arrived = elapsed === timing.arrival
  const started = elapsed > 0 || playing
  const progress = Math.round(elapsed / timing.arrival * 100)
  const positions = actorPositions(route, elapsed, reported)
  const selectedRobot = robots.find((robot) => robot.id === panel)

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => setReplay((state) => {
      if (!state.playing) return state
      const next = Math.min(state.elapsed + timing.tick, timing.arrival)
      if (!state.reported && route === 'access-road' && next >= timing.observation) {
        return { elapsed: timing.observation, playing: false, reported: true, panel: 'incident' }
      }
      return { ...state, elapsed: next, playing: next < timing.arrival }
    }), timing.tick)
    return () => window.clearInterval(timer)
  }, [playing, route])

  function openPanel(next: Panel) {
    setReplay((state) => ({ ...state, panel: next }))
  }

  function selectDestination(next: Destination) {
    setDestination(next)
    setRoute(destinations[next].routes[0])
    setChecked((current) => [current[0], current[1], false])
  }

  function changeRoute(next: RouteId) {
    setRoute(next)
    setChecked((current) => [current[0], current[1], false])
  }

  function playOrPause() {
    setReplay((state) => ({ ...state, playing: !state.playing }))
  }

  function resetMission() {
    setReplay(initialReplay)
    setChecked([false, false, false])
  }

  function applyAlternate() {
    setRoute('gravel-track')
    openPanel('mission')
  }

  const missionLabel = arrived ? 'Arrived' : playing ? 'In progress' : started ? 'Paused' : completed === 3 ? 'Ready' : 'Preparing'

  return (
    <div className="namib" lang="en">
      <a className="namib-skip" href="#namib-controls" onClick={(event) => {
        event.preventDefault()
        document.getElementById('namib-controls')?.focus()
      }}>Skip to mission controls</a>
      <header className="namib-top">
        <div className="namib-identity">
          {backToCockpit ? (
            <a href="#/" aria-label="Back to cockpit" title="Back to cockpit"><Icon name="mountain" size={25} /><strong>NAMIB</strong></a>
          ) : (
            <><span className="namib-mark"><Icon name="mountain" size={26} /></span><strong>NAMIB</strong></>
          )}
          <span className="namib-product">Expedition cockpit</span>
        </div>
        <nav className="namib-view-switch" aria-label="Cockpit view">
          <button type="button" aria-pressed={view === 'field'} onClick={() => { setView('field'); openPanel('mission') }}>Field</button>
          <button type="button" aria-pressed={view === 'base'} onClick={() => { setView('base'); openPanel('mission') }}>Base camp</button>
        </nav>
        <span className="namib-sim"><span /> Simulation</span>
      </header>
      <main className="namib-workspace" id="main">
        <MissionMap route={route} positions={positions} reported={reported} alternateVisible={panel === 'preview'}
          elapsed={elapsed} playing={playing} canFollow={view === 'field' && panel !== 'incident' && panel !== 'preview' && !arrived}
          selectedActor={panel === 'explorer' || panel === 'CH2019' || panel === 'QrX16' ? panel : null}
          onActor={openPanel} onObservation={() => openPanel('incident')} />

        <div className="namib-fleet" aria-label="Robot fleet">
          {robots.map((robot) => (
            <button key={robot.id} type="button" onClick={() => openPanel(robot.id)} aria-pressed={panel === robot.id}
              aria-label={`${robot.id}, ${robot.name}, ${robot.battery - (started ? 1 : 0)} percent battery`}>
              <span className={`namib-fleet-art namib-actor--${robot.id}`} aria-hidden="true" />
              <span className="namib-fleet-id"><strong>{robot.id}</strong><small>{robot.name}</small></span>
              <span className="namib-fleet-battery"><Icon name="battery" size={17} /> {robot.battery - (started ? 1 : 0)}%</span>
            </button>
          ))}
        </div>

        <section className="namib-panel" id="namib-controls" tabIndex={-1} aria-label="Mission controls">
          {panel !== 'mission' && (
            <button className="namib-back" aria-label="Back to mission" onClick={() => openPanel('mission')} type="button">
              <Icon name="close" size={18} />
            </button>
          )}

          {panel === 'mission' && (
            <>
              <div className="namib-panel-heading">
                <span className="namib-panel-icon"><Icon name={view === 'base' ? 'radio' : 'map'} size={18} /></span>
                <span>{view === 'base' ? 'Base camp' : 'Field mission'}</span>
                <span className="namib-state">{missionLabel}</span>
              </div>
              <h1>{destinations[destination].name}</h1>
              <p className="namib-location">Namib-Naukluft National Park</p>

              {view === 'base' ? (
                <div className="namib-telemetry">
                  <div><span><Icon name="route" size={17} /> Selected route</span><strong>{routes[route].name}</strong></div>
                  <div><span><Icon name="locate" size={17} /> Explorer position</span><strong>{positions.explorer.map((value) => value.toFixed(4)).join(', ')}</strong></div>
                  <div><span><Icon name="check" size={17} /> Departure checks</span><strong>{completed}/3</strong></div>
                  <div><span><Icon name="alert" size={17} /> Scout observations</span><strong>{reported ? '1 unconfirmed' : 'None reported'}</strong></div>
                  <div><span>Route progress</span><strong>{progress}%</strong></div>
                </div>
              ) : !started ? (
                <>
                  <label className="namib-destination">
                    <span>Destination</span>
                    <span className="namib-select">
                      <Icon name="pin" size={17} />
                      <select value={destination} onChange={(event) => selectDestination(event.currentTarget.value as Destination)}>
                        {Object.entries(destinations).map(([id, entry]) => <option key={id} value={id}>{entry.name}</option>)}
                      </select>
                    </span>
                  </label>
                  <fieldset className="namib-choices">
                    <legend>Choose a route</legend>
                    {destinations[destination].routes.map((id) => (
                      <label key={id} className={route === id ? 'namib-choice is-selected' : 'namib-choice'}>
                        <input type="radio" name="namib-route" value={id} checked={route === id}
                          aria-label={`${routes[id].name}, ${routes[id].minutes} minutes`} onChange={() => changeRoute(id)} />
                        <strong>{routes[id].name}</strong><small>{routes[id].minutes} min</small>
                      </label>
                    ))}
                  </fieldset>
                  <fieldset className="namib-checklist">
                    <legend>Before departure <span>{completed}/3</span></legend>
                    {checklist.map((item, index) => (
                      <label key={item.title}>
                        <Icon name={item.icon} size={19} />
                        <span>{item.title}</span>
                        <input type="checkbox" checked={checked[index]} onChange={(event) => {
                          const value = event.currentTarget.checked
                          setChecked((previous) => previous.map((entry, i) => i === index ? value : entry))
                        }} />
                      </label>
                    ))}
                  </fieldset>
                </>
              ) : (
                <div className="namib-progress">
                  <div><strong>{routes[route].name}</strong><span>{progress}%</span></div>
                  <progress aria-label="Mission progress" value={progress} max={100} />
                  <p>{arrived ? 'The explorer has reached the destination.' : 'Following the simulated expedition route.'}</p>
                </div>
              )}

              {reported && (
                <button type="button" onClick={() => openPanel('incident')} className="namib-alert-link">
                  <Icon name="alert" size={18} /> {observation.title}<Icon name="chevron" size={16} />
                </button>
              )}

              {view === 'field' && !arrived && (
                <button className="namib-primary" type="button" disabled={completed !== 3} onClick={playOrPause}>
                  <Icon name={playing ? 'pause' : 'play'} size={19} />
                  {playing ? 'Pause mission' : started ? 'Resume mission' : 'Start mission'}
                </button>
              )}
              {view === 'field' && started && <button className="namib-secondary" type="button" onClick={resetMission}><Icon name="reset" size={17} /> Reset mission</button>}
            </>
          )}

          {(panel === 'incident' || panel === 'preview') && (
            <>
              <div className="namib-panel-heading"><span className="namib-panel-icon is-amber"><Icon name="alert" size={18} /></span><span>Scout observation</span></div>
              <h1>{panel === 'preview' ? 'Preview alternate route' : observation.title}</h1>
              <p className="namib-location">CH2019 · {observation.time} · Unconfirmed</p>
              {panel === 'incident' && (
                <>
                  <figure className="namib-evidence">
                    <img src="/namib/scout-frame.jpg" alt="Illustrative scout camera frame of a possible snake on a gravel trail" />
                    <figcaption><Icon name="camera" size={15} /> Simulated camera evidence</figcaption>
                  </figure>
                  <div className="namib-evidence-summary"><strong>2 receipts · 1 observation</strong><small>Both reports share observation ID obs-001.</small></div>
                  <details className="namib-receipts">
                    <summary>View source receipts</summary>
                    {observation.receipts.map((receipt) => <div key={receipt.id}>{receipt.id} · {receipt.observationId} · {receipt.time}</div>)}
                  </details>
                  {route === 'access-road' && !arrived && elapsed <= timing.observation && (
                    <button className="namib-primary" type="button" onClick={() => openPanel('preview')}>Preview alternate route <Icon name="arrow" size={19} /></button>
                  )}
                </>
              )}
              {panel === 'preview' && (
                <>
                  <div className="namib-route-compare">
                    <div><span className="namib-line-sample" /><span>Current route</span><strong>{routes[route].minutes} min</strong></div>
                    <div><span className="namib-line-sample is-dashed" /><span>Gravel track</span><strong>{routes['gravel-track'].minutes} min</strong></div>
                  </div>
                  <p className="namib-location">Illustrative route options around the recorded observation.</p>
                  <button className="namib-primary" type="button" onClick={applyAlternate}>Use alternate route <Icon name="arrow" size={19} /></button>
                  <button className="namib-secondary" type="button" onClick={() => openPanel('incident')}>Keep current route</button>
                </>
              )}
            </>
          )}

          {selectedRobot && (
            <>
              <div className="namib-panel-heading"><span className="namib-panel-icon"><Icon name="signal" size={18} /></span><span>Robot telemetry</span></div>
              <h1>{selectedRobot.id}</h1>
              <p className="namib-location">{selectedRobot.name}</p>
              <div className="namib-telemetry">
                <div><span><Icon name="battery" size={17} /> Battery</span><strong>{selectedRobot.battery - (started ? 1 : 0)}%</strong></div>
                <div><span><Icon name="radio" size={17} /> Signal</span><strong>{selectedRobot.id === 'CH2019' ? '−71' : '−68'} dBm</strong></div>
                <div><span><Icon name="pin" size={17} /> Position</span><strong>{positions[selectedRobot.id].map((value) => value.toFixed(4)).join(', ')}</strong></div>
              </div>
              {selectedRobot.id === 'CH2019' && reported && (
                <button className="namib-primary" type="button" onClick={() => openPanel('incident')}>Open latest observation <Icon name="arrow" size={19} /></button>
              )}
            </>
          )}

          {panel === 'explorer' && (
            <>
              <div className="namib-panel-heading"><span className="namib-panel-icon"><Icon name="locate" size={18} /></span><span>Field status</span></div>
              <h1>Explorer</h1>
              <p className="namib-location">Simulated GPS position</p>
              <div className="namib-telemetry">
                <div><span>Mission</span><strong>{missionLabel}</strong></div>
                <div><span>Progress</span><strong>{progress}%</strong></div>
                <div><span>Position</span><strong>{positions.explorer.map((value) => value.toFixed(4)).join(', ')}</strong></div>
              </div>
            </>
          )}
        </section>
        <div className="namib-live" role="status">{reported ? 'CH2019 reported a possible snake. The sighting is unconfirmed.' : ''}</div>
      </main>
    </div>
  )
}
