import { cleanup, fireEvent, render, screen } from '@testing-library/preact'
import { afterEach, expect, it, vi } from 'vitest'

const camera = vi.hoisted(() => ({ zoom: vi.fn(), frame: vi.fn(), tilt: vi.fn(), rotate: vi.fn() }))

vi.mock('./GoogleReliefMap', async () => {
  const { forwardRef, useEffect, useImperativeHandle } = await import('react')
  const GoogleReliefMap = forwardRef<typeof camera, { onReady: () => void; onUnavailable: () => void }>(
    function ReliefStub({ onReady, onUnavailable }, ref) {
      useImperativeHandle(ref, () => camera, [])
      useEffect(() => { onReady() }, [onReady])
      return <button type="button" onClick={onUnavailable}>Simuler une erreur 3D</button>
    },
  )
  return { GoogleReliefMap }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('connects the mission toolbar to relief camera controls and returns to the local map on error', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-key')
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
  const { Cockpit } = await import('./Cockpit')
  render(<Cockpit />)

  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('Relief 3D')
  click('Incliner')
  click('Tourner à gauche')
  click('Tourner à droite')
  click('Zoom in')
  click('Recenter on route')
  expect(camera.tilt).toHaveBeenCalledOnce()
  expect(camera.rotate.mock.calls).toEqual([[false], [true]])
  expect(camera.zoom).toHaveBeenCalledWith(true)
  expect(camera.frame).toHaveBeenCalledOnce()

  click('Choisir sur la carte')
  expect(screen.queryByRole('group', { name: 'Caméra 3D' })).toBeNull()
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
  click('Annuler la sélection')
  click('Simuler une erreur 3D')
  expect(screen.getByRole('alert').textContent).toContain('Relief 3D indisponible')
  expect(screen.getByRole('region', { name: 'Interactive expedition map' })).toBeTruthy()
})
