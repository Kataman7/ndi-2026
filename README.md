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

Doc interactive de l'API : http://localhost:8080/docs

## Les 4 chantiers du sujet

Chaque chantier = un module backend + une page front, pour travailler en parallèle sans conflits.

| Chantier | Backend | Front | Contenu |
| -------- | ------- | ----- | ------- |
| **Cockpit numérique** | `app/cockpit.py` | `pages/Cockpit.tsx` | environnement, position, constantes, robots, prévisions |
| **Alertes** | `app/alerts.py` | `components/AlertBanner.tsx` | règles (coup de chaleur, déshydratation, tempête, serpent, batterie), acquittement |
| **Check-list & sorties** | `app/checklist.py` | `pages/Checklist.tsx` | protocoles quotidiens/hebdo, vérification du sac avant de quitter le camp |
| **Télé-assistance vie** | `app/vigilance.py`, `app/hq.py` | `pages/Vigilance.tsx`, `pages/HQ.tsx` | test de réaction, référence personnelle, synthèse QG « Star Command » |
| **Télé-assistance vie : bodyHealth** | `app/bodyhealth*.py` | `bodyhealth/` (page `#/bodyhealth`) | constantes, corps 3D (repli 2D sans WebGL), incidents et premiers secours, escalade auto, SOS, météo |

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
| GET | `/api/bodyhealth` | bodyHealth : constantes, risque, zones du corps, incidents et premiers secours (texte pour curl) |
| GET | `/api/bodyhealth/history?points=` · `/api/bodyhealth/weather` | tendances toutes les 10 min · météo avec alertes tempête / chaleur |
| POST | `/api/bodyhealth/sensor` · `/scenario` · `/reset` | bracelet relié ou non, scénarios de démo, retour aux capteurs |
| POST | `/api/bodyhealth/incidents/{id}/ack` · `/resolve` | « Je vais bien » (stoppe l'escalade de 15 s) · résoudre |
| GET/POST | `/api/bodyhealth/sos` · POST `/sos/{id}/ack` | journal SOS / SOS manuel vers le QG · acquitter |
| POST | `/api/escape/games` | Cyber Escape : nouvelle partie (chrono serveur, alerte « QrX16 sous attaque ») |
| GET | `/api/escape/games/{id}` · `/files/{nom}?source=` | état de la partie · fichiers des énigmes déverrouillés |
| POST | `/api/escape/games/{id}/answer` · `/hint` · `/abandon` | réponse vérifiée côté serveur · indice (−15 s) · abandon |
| GET | `/api/escape/record` | meilleur score |
| GET | `/api/admin/logs`, `/api/admin/logs/stats` | explorateur de logs |
| POST | `/api/debug/fail?kind=` | démo : `error`, `db`, `panic` |
| POST | `/mcp` | serveur MCP |

## Défis

| Défi | En place |
| ---- | -------- |
| **Développez façon TPS** (Toyota) | `.github/workflows/tps-challenge.yml` (copié tel quel, ne pas modifier). Couverture backend en Cobertura (pytest-cov) et front en LCOV (Vitest), toutes deux reprises par le pipeline Toyota. |
| **curl-moi ça** | `curl <host>/` affiche le cockpit, les alertes et les prévisions en texte UTF-8 sur 80 colonnes. Aussi `/api/cockpit`, `/api/alerts`, `/api/hq/summary`. `?format=text` pour forcer. |
| **Un café, deux sucres, trois erreurs dans les logs** | logs JSON (stdout + mémoire), `request_id` partout, composants métier (`alerts`, `checklist`, `vigilance`, `mcp`…), page `#/admin/logs`. |
| **IA qu'à demander (MCP)** | 10 outils dont `find_safe_window` (créneau de sortie sûr), clés lecteur / opérateur, propositions validées par un clic humain sur le cockpit (aucun outil pour valider), mode jury, bouclier anti-injection, prompts et ressources, activité en direct sur la page `#/ia`. Guide et démo : [docs/MCP.md](docs/MCP.md). |
| **Cyber Escape** | Page `#/escape` : le robot mule QrX16 est piraté, 5 énigmes dans une console (César, réseau, hameçonnage, secret dans le code source, binaire ASCII) pour le reconstruire en 3D avant le coup de chaleur. Réponses, chrono et score vérifiés par `app/escape.py`. Guide : [docs/CYBER_ESCAPE.md](docs/CYBER_ESCAPE.md). |

Avant de commencer : [REGLES_EQUIPE.md](REGLES_EQUIPE.md) (règles de la nuit), puis
[CONTRIBUTING.md](CONTRIBUTING.md) (comment coder et tester).
