# NDI 2026

Projet de l'équipe pour la **Nuit de l'Info 2026**.

Go API (stdlib only, zero dependencies) + React-style front (Preact via `preact/compat`, Vite), shipped as **one static binary**
(the front is embedded) in a `scratch` Docker image.

## Démarrer

```bash
# prérequis : Go 1.24+, Node 22+
cd frontend && npm install && cd ..
make dev          # API :8080 + Vite :5173 (proxy /api et /mcp)
```

| Commande       | Effet                                              |
| -------------- | -------------------------------------------------- |
| `make dev`     | API + front en hot-reload                          |
| `make test`    | `go vet` + tests + couverture                      |
| `make lint`    | gofmt + oxlint                                     |
| `make build`   | binaire unique `bin/app` (front embarqué)          |
| `make docker`  | image `ndi-2026` ; `make size` pour sa taille      |

## Structure

```
backend/
  main.go        serveur, embed du front, mode healthcheck
  server.go      routes, middleware (request-id, access log, recover)
  store.go       modèle "Item" générique  ← à adapter au sujet national
  textmode.go    rendu texte 80 colonnes pour curl
  logs.go        logs JSON + buffer consultable
  mcp.go         serveur MCP (JSON-RPC sur HTTP)
  web/dist/      build Vite (généré, embarqué)
frontend/src/
  api.ts         client typé
  pages/Items.tsx   CRUD de démo
  pages/Logs.tsx    explorateur de logs admin
```

## API

| Méthode | Route                       | Rôle                                   |
| ------- | --------------------------- | -------------------------------------- |
| GET     | `/api/health`               | santé                                  |
| GET     | `/api/items?q=`             | liste / recherche                      |
| POST    | `/api/items`                | création `{title, description, tags}`  |
| GET/DEL | `/api/items/{id}`           | lecture / suppression                  |
| GET     | `/api/admin/logs`           | `level, component, q, request_id, limit` |
| GET     | `/api/admin/logs/stats`     | compteurs par niveau / composant       |
| POST    | `/api/debug/fail?kind=`     | démo : `error`, `db`, `panic`          |
| POST    | `/mcp`                      | serveur MCP                            |

## Défis déjà préparés

| Défi | Ce qui est en place | Reste à faire |
| ---- | ------------------- | ------------- |
| **curl-moi ça** | `curl <host>/`, `/api/items`, `/api/items/1` → `text/plain` UTF-8, ≤ 80 col. Détection User-Agent + Accept, `?format=text` pour forcer. Testé. | Adapter `renderHomeText` au sujet. Tester depuis un autre réseau avec le vrai curl. |
| **Un café, deux sucres, trois erreurs dans les logs** | Logs JSON structurés (stdout + mémoire), `request_id` sur chaque requête et dans la réponse, panics récupérés avec stack, composant + `hint`. Page `#/admin/logs` : filtres, live, stats, corrélation par request-id. | Logger les vrais composants du sujet (`component`, `hint`). |
| **IA qu'à demander (MCP)** | `/mcp` : `initialize`, `tools/list`, `tools/call` ; outils `list_items`, `get_item`, `create_item`, `search_logs`. | Ajouter les outils métier. Démo : `npx @modelcontextprotocol/inspector` → `http://localhost:8080/mcp`, ou l'ajouter comme connecteur dans Claude. |
| **Le dRAMe de la pénurie** | Build multi-étapes → binaire statique `-s -w` + UPX → `scratch`, fonctionne hors ligne (`--network none` testé en CI). | `make size`, garder le front léger. |
| **Développez façon TPS** | CI GitHub Actions : gofmt, vet, tests `-race`, couverture (~87 %), lint + build front, build Docker. | Coller les ~3 lignes du défi dans `.github/workflows/ci.yml`. Commits petits et fréquents, couverture qui monte. |

Front (accessibilité de base déjà là) : `lang="fr"`, lien d'évitement, focus visible, mode sombre,
`prefers-reduced-motion`, labels sur tous les champs, `role="alert"` pour les erreurs.

## Règles d'équipe pour la nuit

- `main` doit toujours être vert. Petites branches, PR rapides, ou commit direct si c'est trivial.
- Pas de secret dans le repo (`.env` est ignoré).
- Chaque nouvelle route : un test (la couverture compte pour TPS).
- Erreurs : `a.log.ErrorContext(ctx, "msg", "component", "xxx", "hint", "quoi faire")`.
