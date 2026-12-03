# Règles de l'équipe — Nuit de l'Info 2026

Équipe **Claude خليها على** · Sujet : *« L'assistance numérique d'un explorateur en conditions extrêmes »*
(mission « Seul dans le Namib » de Stéphane Lévin).

Ces règles sont courtes et non négociables pendant la nuit. Le *comment* technique est dans
[CONTRIBUTING.md](CONTRIBUTING.md).

---

## 1. Chaque commit est signé par son auteur, et seulement par lui

Tu es responsable de ce que tu pousses, quel que soit l'outil qui t'a aidé à l'écrire
(Claude Code, Copilot, ChatGPT, un camarade…). Le commit porte **ton nom**.

**Une fois en début de nuit :**

```bash
git config user.name  "Prénom Nom"
git config user.email "<id>+<login>@users.noreply.github.com"   # GitHub → Settings → Emails
make setup                                                       # installe le hook qui vérifie tout ça
```

**Toujours :**

- L'**auteur** et le **committer** du commit, c'est toi. Vérifie avec :
  `git log -1 --format='%an <%ae> | %cn <%ce>'`
- **Aucune mention d'outil d'IA** dans les commits ni dans les PR : pas de
  `Co-Authored-By: Claude…`, pas de « Generated with Claude Code », pas de 🤖.
  Si ton assistant en ajoute, supprime-les avant de pousser. Avec Claude Code, désactive
  l'attribution dans tes réglages pour ne pas avoir à y penser.
- Un vrai co-auteur humain de l'équipe peut être crédité (`Co-Authored-By: Amine <…>`).
- Branches nommées d'après le travail (`feat/checklist-sortie`), **jamais** `claude/…`.
- Tu as **relu, compris et testé** ce que tu commites. Si tu ne sais pas l'expliquer au jury,
  ça ne part pas.

**Signature « Verified » (recommandé)** : signe tes commits avec *ta* clé SSH, sur *ta* machine.

```bash
ssh-keygen -t ed25519 -C "<login>@ndi"            # si tu n'as pas encore de clé
# GitHub → Settings → SSH and GPG keys → New SSH key → type « Signing Key » → coller ~/.ssh/id_ed25519.pub
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true
```

N'ajoute jamais à ton compte une clé de signature dont tu ne détiens pas la clé privée.

Le hook `.githooks/commit-msg` (installé par `make setup`) refuse un commit qui contient un
trailer d'IA, une identité Git vide ou au nom d'un outil, ou une branche `claude/…`.
Ne le contourne pas (`--no-verify` interdit).

## 2. Le produit : ce que le sujet nous demande

Notre utilisateur est **un explorateur seul, épuisé, à 47 °C**, dont la vigilance baisse.
Chaque écran doit l'aider à **garder sa concentration sur sa mission et sa sécurité vitale**.

| Le sujet dit… | Donc on… |
| ------------- | -------- |
| « ergonomie, convivialité, simplicité d'usage » | une info principale par carte, gros chiffres, 2 taps maximum pour une action, textes courts en français |
| « un système d'alertes et d'informations, un visuel pertinent et adapté » | les alertes critiques sont impossibles à rater (bandeau rouge, vibration) et s'acquittent en un geste |
| « tableau de bord de la taille d'un smartphone (écran, GPS, caméra…) » | on conçoit **mobile d'abord** (≥ 44 px par cible tactile, lisible au soleil, mode sombre) |
| « réaliser automatiquement certaines tâches » | tout ce qui peut être déduit des capteurs l'est ; on ne demande pas à l'explorateur de saisir ce qu'on sait déjà |
| « vérifier le plus rapidement, simplement et automatiquement possible » le paquetage | la vérification d'une sortie dit en une phrase « prêt / pas prêt » et pourquoi |
| « vérifier l'activité et la vigilance… avec le minimum d'intervention humaine » | tests courts (quelques secondes), comparés à **sa** référence ; le QG est prévenu sans qu'il ait à appeler |
| « interopérabilité… santé, habitat, eau, énergie, sécurité, télécoms, drones, robots » | les robots QrX16 et CH2019, les capteurs et le QG passent par l'API (et le serveur MCP), pas par des écrans isolés |
| « orientée Web et multi-plateforme » | une seule app web, pas d'installation, fonctionne sur téléphone comme sur ordinateur |

Les 4 chantiers (un module backend + une page front chacun, pour ne pas se marcher dessus) :

1. **Cockpit numérique portable** : environnement, position, itinéraire, météo temps réel et prévisions.
2. **Alertes** : orage/tempête, serpent, coup de chaleur, déshydratation, batteries.
3. **Check-list, planification, suivi** : protocoles médicaux et techniques, sortie hors du camp.
4. **Télé-assistance vie** : vigilance de l'explorateur et synthèse pour le QG « Star Command ».

Une idée qui ne sert aucun de ces 4 chantiers attend la fin de la nuit. Être hors sujet coûte
**−50 points** au défi Toyota.

## 3. `main` est sacrée

- Personne ne pousse sur `main`. Tout passe par une **pull request**, mergée par Firas.
- Merge seulement si la **CI** (`backend`, `frontend`, `docker`) et le **Quality Gate SonarCloud** sont verts.
- Une PR = un sujet. Petite, relue en 5 minutes. Remplis le modèle de PR.
- Un `main` cassé, c'est la priorité de tout le monde jusqu'à ce qu'il soit réparé.

## 4. Qualité : ce que Toyota mesure

- **Chaque route, règle ou page nouvelle a son test.** Couverture du code nouveau **≥ 80 %**,
  sinon le Quality Gate passe au rouge et bloque le merge.
- Pas de copier-coller (duplication ≤ 3 %) : factorise.
- `make lint && make test` passent **avant** chaque push.
- Un Quality Gate rouge se corrige **dans le commit suivant** (bonus), jamais plus de 30 minutes (bonus).
- **Ne jamais toucher** `.github/workflows/tps-challenge.yml` (disqualification) ni ajouter
  d'exclusions SonarCloud.
- Le moins de dépendances possible, versions épinglées : l'audit des dépendances compte aussi.

## 5. Rythme (Heijunka)

- Des commits **réguliers toute la nuit** : petit, fini, testé, poussé. Viser au moins un commit
  par personne et par heure.
- Pas de « gros commit de 6 h du matin » : le rythme est noté, et le dernier scan ne doit pas régresser.
- Messages clairs : `feat(alerts): règle de déshydratation`, `fix(cockpit): unité du vent`, `test: …`.

## 6. Sécurité et données

- **Aucun secret** dans le repo (tokens, mots de passe, clés). `.env` est ignoré ; le `SONAR_TOKEN`
  vit uniquement dans les secrets GitHub.
- Les données de l'explorateur sont simulées (`backend/app/simulator.py`). Pas de données
  personnelles réelles.

## 7. Entre nous

- On se parle avant de modifier le module d'un autre chantier.
- Bloqué depuis plus de 20 minutes ? On demande.
- On dort un peu, on boit de l'eau. Comme l'explorateur.
