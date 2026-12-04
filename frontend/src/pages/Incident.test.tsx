import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IncidentView, McpActivity } from '../api'
import { mockFetch } from '../test/fetch'
import { Incident } from './Incident'

const pending: IncidentView = {
  simulation: true,
  incident_id: 'inc-001',
  incident: {
    id: 'inc-001',
    kind: 'wildlife',
    robot_id: 'CH2019',
    summary: 'Possible snake sighting',
    observed_at: '2026-12-03T14:26:14+02:00',
    evidence_revision: 1,
    uncertainty: 'unconfirmed',
    displayed_count: 2,
    review_status: 'pending_review',
    deep_link: '/#/incidents/inc-001',
  },
  evidence: {
    simulation: true,
    incident_id: 'inc-001',
    evidence_revision: 1,
    displayed_count: 2,
    received_count: 2,
    distinct_count: 1,
    duplicate_ids: ['rx-002'],
    receipts: [
      { id: 'rx-001', robot_id: 'CH2019', source_observation_id: 'obs-001', observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:16+02:00', evidence_link: '/#/incidents/inc-001' },
      { id: 'rx-002', robot_id: 'CH2019', source_observation_id: 'obs-001', observed_at: '2026-12-03T14:26:14+02:00', received_at: '2026-12-03T14:26:21+02:00', evidence_link: '/#/incidents/inc-001' },
    ],
    calculation_rule: 'Group receipts by robot and observation ID.',
    uncertainty: 'unconfirmed',
    review_status: 'pending_review',
    deep_link: '/#/incidents/inc-001',
  },
  draft: {
    draft_id: 'draft-inc-001-r1',
    incident_id: 'inc-001',
    evidence_revision: 1,
    reason_code: 'duplicate_observation',
    status: 'pending_review',
    created_via: 'mcp',
    current_count: 2,
    proposed_count: 1,
    rationale: 'Two receipts describe one distinct observation.',
    already_existed: false,
    deep_link: '/#/incidents/inc-001',
    decision_reason: null,
    decided_at: null,
  },
  decision_status: 'pending_review',
}

const incidentActivity: McpActivity = {
  events: [
    { id: 2, at: '2026-12-03T12:01:00Z', name: 'create_review_draft', caller: 'operateur', outcome: 'ok', duration_ms: 3, detail: 'draft-inc-001-r1 proposed', incident_id: 'inc-001' },
    { id: 1, at: '2026-12-03T12:00:00Z', name: 'create_review_draft', caller: 'lecteur', outcome: 'refuse', duration_ms: 0, detail: null, incident_id: 'inc-001' },
  ],
  total_calls: 2,
  refusals: 1,
  injections_neutralised: 0,
  by_tool: { create_review_draft: 2 },
  by_outcome: { ok: 1, refuse: 1 },
  seal_head: 'abc123',
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Incident />', () => {
  it('shows shared evidence and the pending MCP review draft', async () => {
    window.location.hash = '#/incidents/inc-001'
    mockFetch((url) => ({ body: String(url).startsWith('/api/mcp/activity') ? incidentActivity : pending }))
    render(<Incident incidentId="inc-001" />)
    expect(await screen.findByText('Possible snake sighting · CH2019 · wildlife')).toBeTruthy()
    expect(screen.getByText('Created via MCP')).toBeTruthy()
    expect(screen.getByText('Two receipts describe one distinct observation.')).toBeTruthy()
    expect(screen.getByText('rx-002')).toBeTruthy()
    expect(screen.getByText('unconfirmed')).toBeTruthy()
    expect(await screen.findByText(/create_review_draft · refuse/)).toBeTruthy()
    expect(await screen.findByText(/create_review_draft · ok/)).toBeTruthy()
  })

  it('sends an operator decision with the PIN header and refreshes the view', async () => {
    window.location.hash = '#/incidents/inc-001'
    const fetch = mockFetch((url, init) => {
      if (String(url).includes('/review-decision')) {
        expect(new Headers(init?.headers).get('X-Cockpit-Pin')).toBe('my-private-pin')
        return { body: { ...pending, displayed_count: 1 } }
      }
      if (String(url).startsWith('/api/mcp/activity')) return { body: incidentActivity }
      return { body: pending }
    })
    render(<Incident incidentId="inc-001" />)
    await screen.findByText('Created via MCP')
    fireEvent.change(screen.getByLabelText('Cockpit operator PIN'), { target: { value: 'my-private-pin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Accept correction' }))
    await waitFor(() => expect(fetch.mock.calls.some(([url]) => String(url).includes('/review-decision'))).toBe(true))
    await waitFor(() => expect(fetch.mock.calls.at(-1)?.[0]).toBe('/api/incidents/inc-001'))
  })

  it('reloads and clears decision state when the incident ID changes', async () => {
    window.location.hash = '#/incidents/inc-001'
    const fetch = mockFetch((url) => {
      if (String(url).startsWith('/api/mcp/activity')) return { body: { events: [], total_calls: 0, refusals: 0, injections_neutralised: 0, by_tool: {}, by_outcome: {}, seal_head: '' } }
      if (String(url) === '/api/incidents/inc-002') return { status: 404, body: { detail: 'incident not found' } }
      return { body: pending }
    })
    const view = render(<Incident incidentId="inc-001" />)
    await screen.findByText('Created via MCP')
    fireEvent.change(screen.getByLabelText('Cockpit operator PIN'), { target: { value: 'old-pin' } })
    view.rerender(<Incident incidentId="inc-002" />)
    expect((await screen.findByRole('alert')).textContent).toContain('Incident not found')
    await waitFor(() => expect(fetch.mock.calls.some(([url]) => url === '/api/incidents/inc-002')).toBe(true))
    expect(screen.queryByLabelText('Cockpit operator PIN')).toBeNull()
  })
})