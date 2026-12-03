# Contribuer pendant la nuit

À lire d'abord : [REGLES_EQUIPE.md](REGLES_EQUIPE.md), en particulier la signature des commits.

## Le flux

1. Prendre une issue (ou en créer une), s'assigner.
2. Branche nommée d'après le travail : `feat/checklist-sortie`, `fix/alert-doublon`.
3. Petits commits, souvent. Messages clairs : `feat(alerts): ...`, `fix(cockpit): ...`, `test: ...`.
4. `make lint && make test` avant de pousser.
5. Pull request vers `main`. Firas merge quand la CI et SonarCloud sont verts.

`main` est protégée : pas de push direct, merge bloqué si la CI ou le Quality Gate SonarCloud est rouge.

## Ce que le jury Toyota mesure (et donc nos règles)

- **Quality Gate vert** : sur le code nouveau, couverture ≥ 80 %, duplication ≤ 3 %, pas de nouveau bug,
  vulnérabilité ni hotspot de sécurité non revu. Un gate rouge bloque le merge et coûte des points.
- **Chaque nouvelle route ou règle a son test.** Backend : `backend/tests/test_<module>.py` avec le client
  de test (`client` fixture). Front : `<Page>.test.tsx` avec le faux backend de `src/test/fixtures.ts`.
- **Régularité (Heijunka)** : des commits tout au long de la nuit, pas un rush à 7 h.
- **Dépendances** : on en ajoute le moins possible, versions épinglées (`requirements.txt`, `package-lock.json`).
- Pas de secret dans le repo (`.env` est ignoré). Pas d'exclusion de fichiers dans SonarCloud.
- Ne jamais modifier `.github/workflows/tps-challenge.yml`.

## Où coder

| Je travaille sur… | Backend | Front |
| ----------------- | ------- | ----- |
| Cockpit | `backend/app/cockpit.py` | `frontend/src/pages/Cockpit.tsx` |
| Alertes | `backend/app/alerts.py` (`evaluate()` pour les règles) | `frontend/src/components/AlertBanner.tsx` |
| Check-list / sorties | `backend/app/checklist.py` | `frontend/src/pages/Checklist.tsx` |
| Vigilance / QG | `backend/app/vigilance.py`, `backend/app/hq.py` | `frontend/src/pages/Vigilance.tsx`, `HQ.tsx` |
| Capteurs simulés | `backend/app/simulator.py` | — |
| Outils MCP | `backend/app/mcp.py` (ajouter un `Tool` dans `TOOLS`) | — |

Nouvelle route : un `APIRouter` dans le module, et le module ajouté à la liste dans `app/main.py` si c'est
un nouveau fichier. Les dépendances `Log` (logger) et `Now` (horloge, figée dans les tests) sont dans
`app/deps.py`.

Logger une erreur utile :

```python
def handler(log: Log):
    log.error("capteur muet", component="sensors", sensor="CH2019", hint="vérifier la batterie")
```

## Tests

```bash
make test                                   # tout, avec couverture
cd backend && .venv/bin/pytest -k alerts    # un module
cd frontend && npx vitest Checklist         # une page
```

L'horloge des tests backend est figée au 3 décembre 2026 à 14 h (heure de Namibie) : `clock.now = ...`
pour avancer le temps.
