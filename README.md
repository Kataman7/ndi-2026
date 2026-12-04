# NDI 2026 — Seul dans le Namib

Projet de l'équipe **Claude خليها على** pour la **Nuit de l'Info 2026**.

Sujet : *l'assistance numérique d'un explorateur en conditions extrêmes*. Stéphane Lévin
passe 121 jours seul dans le désert du Namib. Notre application web (pensée mobile) l'aide
à garder toute sa concentration : cockpit numérique, alertes, check-lists et télé-assistance
vers le QG.

Stack : **Python 3.12 + FastAPI** (API) et **React + Vite** (front), servis par une seule
app dans un conteneur Docker.

## Démarrer

```bash
# prérequis : Python 3.12+, Node 22+
make setup        # venv Python + dépendances front
make dev          # API :8080 (auto-reload) + Vite :5173 (proxy /api et /mcp)
```

| Commande      | Effet                                                              |
| ------------- | ------------------------------------------------------------------ |
| `make dev`    | API + front en hot-reload                                          |
| `make test`   | pytest + couverture (Cobertura) puis Vitest + couverture (LCOV)    |
| `make lint`   | ruff (lint + format) et oxlint                                     |
| `make fmt`    | reformate le Python                                                |
| `make build`  | build du front dans `backend/web/dist`, servi par FastAPI          |
| `make docker` | image `ndi-2026` (healthcheck hors ligne)                          |

### Imagerie Google Earth (optionnel)

Le bouton **Google Earth** de la carte affiche l'imagerie satellite Google directement sous nos
itinéraires (Map Tiles API), sans ouvrir d'onglet. Il faut une clé Google Maps avec la
*Map Tiles API* activée : soit `VITE_GOOGLE_MAPS_KEY` dans `frontend/.env.local` (voir
`frontend/.env.example`), soit saisie dans l'app (gardée sur l'appareil). Restreindre la clé
à nos domaines dans la console Google Cloud.

Doc interactive de l'API : http://localhost:8080/docs

## Les 4 chantiers du sujet

Chaque chantier = un module backend + une page front, pour travailler en parallèle sans conflits.

| Chantier | Backend | Front | Contenu |
| -------- | ------- | ----- | ------- |
| **Cockpit numérique** | `app/cockpit.py` | `pages/Cockpit.tsx` | environnement, position, constantes, robots, prévisions |
| **Alertes** | `app/alerts.py` | `components/AlertBanner.tsx` | règles (coup de chaleur, déshydratation, tempête, serpent, batterie), acquittement |
| **Check-list & sorties** | `app/checklist.py` | `pages/Checklist.tsx` | protocoles quotidiens/hebdo, vérification du sac avant de quitter le camp |
| **Télé-assistance vie** | `app/vigilance.py`, `app/hq.py` | `pages/Vigilance.tsx`, `pages/HQ.tsx` | test de réaction, référence personnelle, synthèse QG « Star Command » |

Socle commun :

- `app/simulator.py` : capteurs simulés et déterministes (désert à 47 °C, sol à 70 °C, tempêtes
  de sable, marche quotidienne, robots QrX16 et CH2019). À remplacer par de vraies sources en
  gardant les mêmes dataclasses.
- `app/logs.py`, `app/middleware.py` : logs JSON corrélés par `request_id`, crashs récupérés avec la stack.
- `app/textmode.py` : version terminal (curl) sur 80 colonnes.
- `app/mcp.py` : serveur MCP.

## API

| Méthode | Route | Rôle |
| ------- | ----- | ---- |
| GET | `/api/cockpit` | instantané capteurs (texte pour curl) |
| GET | `/api/cockpit/forecast?hours=` | prévisions horaires + risque de tempête |
| GET/POST | `/api/alerts` | alertes (`?active_only=true`) / en lever une |
| POST | `/api/alerts/evaluate` | appliquer les règles aux capteurs actuels |
| POST | `/api/alerts/{id}/ack` | acquitter |
| GET | `/api/tasks` · POST `/api/tasks/done` `{task_id}` | protocoles de mission |
| GET | `/api/equipment` · PATCH `/api/equipment/{id}` | matériel et batteries |
| POST | `/api/sortie/check` | prêt à partir ? manquants, batteries, eau, poids |
| GET | `/api/vigilance` · POST `/api/vigilance/tests` | tests de réaction |
| GET | `/api/hq/summary` | synthèse QG : nominal / attention / danger |
| GET | `/api/admin/logs`, `/api/admin/logs/stats` | explorateur de logs |
| POST | `/api/debug/fail?kind=` | démo : `error`, `db`, `panic` |
| POST | `/mcp` | serveur MCP |

## Défis

| Défi | En place |
| ---- | -------- |
| **Développez façon TPS** (Toyota) | `.github/workflows/tps-challenge.yml` (copié tel quel, ne pas modifier). Couverture backend en Cobertura (pytest-cov) et front en LCOV (Vitest), toutes deux reprises par le pipeline Toyota. |
| **curl-moi ça** | `curl <host>/` affiche le cockpit, les alertes et les prévisions en texte UTF-8 sur 80 colonnes. Aussi `/api/cockpit`, `/api/alerts`, `/api/hq/summary`. `?format=text` pour forcer. |
| **Un café, deux sucres, trois erreurs dans les logs** | logs JSON (stdout + mémoire), `request_id` partout, composants métier (`alerts`, `checklist`, `vigilance`, `mcp`…), page `#/admin/logs`. |
| **IA qu'à demander (MCP)** | 10 outils dont `find_safe_window` (créneau de sortie sûr), clés lecteur / opérateur, écriture en deux temps avec confirmation humaine, bouclier anti-injection, prompts et ressources, activité en direct sur la page `#/ia`. Guide et démo : [docs/MCP.md](docs/MCP.md). |

Avant de commencer : [REGLES_EQUIPE.md](REGLES_EQUIPE.md) (règles de la nuit), puis
[CONTRIBUTING.md](CONTRIBUTING.md) (comment coder et tester).
