import { Icon } from './Icon'
import { destinationIds, hazards, places, type PlaceId } from './mission'
import { activity, scoutStatus, type ScoutMode, type ScoutState } from './scout'

type Props = {
  scout: ScoutState
  /** Share of the explorer's path ahead already scanned, 0 to 1. */
  pathCoverage: number
  onMode: (mode: ScoutMode) => void
  onScanTo: (place: PlaceId) => void
  onScan: () => void
  onStop: () => void
  /** When the scout is driven by hand, which of the two map clicks move. */
  clickTarget: 'explorer' | 'scout' | null
  onClickTarget: (target: 'explorer' | 'scout') => void
}

export function ScoutDock({ scout, pathCoverage, onMode, onScanTo, onScan, onStop, clickTarget, onClickTarget }: Props) {
  const manual = scout.mode === 'manual'
  const coverage = Math.round(pathCoverage * 100)
  const state = activity(scout)

  return (
    <section className={`namib-scout is-${state}`} aria-label="Camera scout controls">
      <header>
        <span className="namib-scout-art namib-actor--CH2019" aria-hidden="true" />
        <span className="namib-scout-title">
          <strong>CH2019 camera <kbd>M</kbd></strong>
          <small role="status"><i className="namib-scout-dot" aria-hidden="true" />{scoutStatus(scout)}</small>
        </span>
        <span className="namib-segment" role="group" aria-label="Scout mode">
          <button type="button" aria-pressed={!manual} onClick={() => onMode('auto')}><Icon name="sparkle" size={14} /> Auto</button>
          <button type="button" aria-pressed={manual} onClick={() => onMode('manual')}><Icon name="hand" size={14} /> Manual</button>
        </span>
      </header>

      {manual ? (
        <div className="namib-scout-routes" role="group" aria-label="Scan the way to">
          <span>Scan the way to</span>
          {destinationIds.map((id) => (
            <button key={id} type="button" onClick={() => onScanTo(id)}>{places[id].name}</button>
          ))}
        </div>
      ) : (
        <p className="namib-scout-hint">
          Scans the explorer's path ahead. After a sighting it plans the safest way round and checks it first.
        </p>
      )}

      <div className="namib-scout-footer">
        <span className="namib-coverage" title={`${coverage}% of the path ahead scanned`}>
          <span>Path ahead scanned</span>
          <span className="namib-coverage-bar"><i style={{ width: `${coverage}%` }} /></span>
          <strong>{coverage}%</strong>
        </span>
        <span className="namib-found" title="Hazards spotted so far"><Icon name="alert" size={14} /> {scout.found.length}/{hazards.length}</span>
        {state !== 'idle' ? (
          <button type="button" className="namib-chip-button" onClick={onStop}><Icon name="stop" size={14} /> Stop</button>
        ) : (
          <button type="button" className="namib-chip-button is-primary" onClick={onScan}>
            <Icon name="radar" size={15} /> Scan path <kbd>S</kbd>
          </button>
        )}
      </div>
      {clickTarget ? (
        <div className="namib-scout-tip">
          <Icon name="pin" size={13} /> Map clicks move
          <span className="namib-segment is-small" role="group" aria-label="Map clicks move">
            <button type="button" aria-pressed={clickTarget === 'explorer'} onClick={() => onClickTarget('explorer')}>Explorer</button>
            <button type="button" aria-pressed={clickTarget === 'scout'} onClick={() => onClickTarget('scout')}>CH2019</button>
          </span>
        </div>
      ) : null}
    </section>
  )
}
