import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { api, type Item } from '../api'

export function Items() {
  const [items, setItems] = useState<Item[]>([])
  const [q, setQ] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      setItems(await api.items(q))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [q])

  useEffect(() => {
    const t = setTimeout(load, 200)
    return () => clearTimeout(t)
  }, [load])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    try {
      await api.createItem({ title, description })
      setTitle('')
      setDescription('')
      load()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <section>
      <h1>Éléments</h1>
      <p className="muted">Modèle générique : remplacez « Item » par l'objet du sujet national.</p>

      <form className="card form" onSubmit={onSubmit}>
        <label>
          Titre
          <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label>
          Description
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </label>
        <button type="submit">Ajouter</button>
      </form>

      <label className="search">
        Rechercher
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loading ? (
        <p aria-busy="true">Chargement…</p>
      ) : (
        <ul className="list">
          {items.map((it) => (
            <li key={it.id} className="card">
              <h2>{it.title}</h2>
              {it.description && <p>{it.description}</p>}
              <div className="tags">
                {it.tags.map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>
              <button className="ghost" onClick={() => api.deleteItem(it.id).then(load)} aria-label={`Supprimer ${it.title}`}>
                Supprimer
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="muted">Aucun élément.</li>}
        </ul>
      )}
    </section>
  )
}
