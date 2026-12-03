import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Item } from '../api'
import { mockFetch } from '../test/fetch'
import { Items } from './Items'

const item = (id: string, title: string, extra: Partial<Item> = {}): Item => ({
  id,
  title,
  description: '',
  tags: [],
  created_at: '2026-12-03T20:00:00Z',
  ...extra,
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('<Items />', () => {
  it('shows the loaded items with their tags', async () => {
    mockFetch(() => ({ body: [item('1', 'Premier', { description: 'desc', tags: ['a', 'b'] })] }))
    render(<Items />)
    expect(await screen.findByRole('heading', { name: 'Premier' })).toBeTruthy()
    expect(screen.getByText('desc')).toBeTruthy()
    expect(screen.getByText('b')).toBeTruthy()
  })

  it('shows an empty state', async () => {
    mockFetch(() => ({ body: [] }))
    render(<Items />)
    expect(await screen.findByText('Aucun élément.')).toBeTruthy()
  })

  it('shows API errors in an alert', async () => {
    mockFetch(() => ({ status: 503, body: {}, headers: { 'X-Request-ID': 'r1' } }))
    render(<Items />)
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 503 (request r1)')
  })

  it('creates an item then reloads the list', async () => {
    const db: Item[] = []
    const spy = mockFetch((_url, init) => {
      if (init?.method === 'POST') {
        const created = item(String(db.length + 1), JSON.parse(String(init.body)).title)
        db.push(created)
        return { status: 201, body: created }
      }
      return { body: db }
    })
    render(<Items />)
    await screen.findByText('Aucun élément.')

    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Nouveau' } })
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'texte' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter' }))

    expect(await screen.findByRole('heading', { name: 'Nouveau' })).toBeTruthy()
    expect((screen.getByLabelText('Titre') as HTMLInputElement).value).toBe('')
    expect(spy.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true)
  })

  it('reports a failed creation', async () => {
    mockFetch((_url, init) => (init?.method === 'POST' ? { status: 400, body: {} } : { body: [] }))
    render(<Items />)
    await screen.findByText('Aucun élément.')
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'x' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Ajouter' }))
    expect((await screen.findByRole('alert')).textContent).toBe('HTTP 400')
  })

  it('searches with the typed query', async () => {
    const spy = mockFetch(() => ({ body: [] }))
    render(<Items />)
    await screen.findByText('Aucun élément.')
    fireEvent.change(screen.getByLabelText('Rechercher'), { target: { value: 'velo' } })
    await waitFor(() => expect(spy.mock.calls.some(([url]) => url === '/api/items?q=velo')).toBe(true))
  })

  it('deletes an item', async () => {
    let db = [item('9', 'A supprimer')]
    const spy = mockFetch((url, init) => {
      if (init?.method === 'DELETE') {
        db = db.filter((it) => !url.endsWith(`/${it.id}`))
        return { status: 204 }
      }
      return { body: db }
    })
    render(<Items />)
    fireEvent.click(await screen.findByRole('button', { name: 'Supprimer A supprimer' }))
    expect(await screen.findByText('Aucun élément.')).toBeTruthy()
    expect(spy.mock.calls.some(([url, init]) => url === '/api/items/9' && init?.method === 'DELETE')).toBe(true)
  })
})
