# Spec: frappe

Status: approved
Profile: light
Interface: web
Visibility: public

## Direction visuelle

- **Produit** : jeu de vitesse de frappe clavier — parcours solo progressif et courses multijoueur en temps réel.
- **Caractère** : instrument de précision sobre, réactif, zéro distraction pendant la frappe.
- **Univers** : Atelier Carbone — anthracite mat `#111214`, surface `#1A1C20`, texte cible `#5A606B`, juste `#E8E6E1`, erreur `#E05252`, accent ambre `#E5A93C`, curseurs adverses sarcelle/corail, `JetBrains Mono` et `Inter`.
- **Moment fort** : curseurs colorés des adversaires qui glissent en direct sur le texte pendant la course.
- **Signature** : zone de frappe épurée dont le compteur WPM reste immobile jusqu'à la première touche pressée.

## Problem Statement

Les joueurs qui veulent améliorer leur vitesse de frappe au clavier manquent d'un outil en français qui combine une progression guidée en solo et des courses instantanées entre amis sans création de compte.

## Solution

**frappe** est un jeu web de vitesse de frappe en français, conçu pour le clavier physique et utilisable sur mobile. Sur la page principale (`/`), un joueur suit un parcours solo de 6 paliers progressifs avec calcul instantané des mots par minute (WPM) et de la précision. Sur `/multi` et `/salon/:code`, des joueurs créent ou rejoignent un salon par code et s'affrontent en temps réel sur le même texte, avec les curseurs adverses visibles en direct et un podium final.

## User Stories

1. En tant que joueur solo, je veux saisir un pseudo sans créer de compte afin de lancer une partie immédiatement.
2. En tant que joueur solo, je veux voir un parcours de 6 paliers progressifs en français (mots courts, rythme, accents, ponctuation, phrases rapides, défi final) avec mon état de déblocage et le meilleur WPM enregistré sur chaque palier.
3. En tant que joueur solo, je veux que le chronomètre démarre à ma première touche et affiche mon WPM et ma précision en direct, avec retour visuel sur chaque caractère (juste ou erreur).
4. En tant que joueur solo, je veux débloquer le palier suivant dès que j'atteins les seuils de WPM et de précision du palier courant, et garder ma progression dans mon navigateur.
5. En tant que joueur solo, je veux que mon score valide soit enregistré sur le serveur pour mettre à jour le record du palier.
6. En tant qu'hôte, je veux créer un salon multijoueur sur `/multi` et obtenir un code court partageable afin d'inviter des adversaires.
7. En tant que joueur multijoueur, je veux rejoindre un salon via son code sur `/multi` ou `/salon/:code` en choisissant un pseudo, et voir la liste des participants prêts.
8. En tant qu'hôte, je veux lancer la course lorsque les joueurs sont prêts, et pouvoir relancer une nouvelle manche dans le même salon après le podium.
9. En tant que joueur multijoueur, je veux être protégé contre les actions invalides (salon inconnu, salon plein, course déjà démarrée, usurpation d'un autre joueur).
10. En tant que joueur en course, je veux un compte à rebours synchronisé avant le départ afin que tous les participants commencent ensemble sur le même texte français.
11. En tant que joueur en course, je veux voir les curseurs colorés de mes adversaires avancer en direct sur le texte ainsi que leur pourcentage de progression et leur WPM.
12. En tant que joueur en course, je veux voir le podium final (rang, pseudo, WPM, précision, temps) dès la fin de la manche, enregistré en base SQLite.

## Acceptance Criteria

1. La page `/` affiche le sélecteur de pseudo et les 6 paliers du parcours solo en français ; seul le palier 1 est débloqué au départ, les suivants indiquent leurs seuils requis.
2. En cours de frappe solo, le chronomètre reste à zéro avant la première touche, puis met à jour en direct le WPM (mots de 5 caractères par minute) et la précision (%), en distinguant visuellement caractères corrects, fautes et caractère courant.
3. Finir un palier au-dessus de ses seuils débloque le palier suivant, persiste la progression dans `localStorage` et enregistre le score via l'API (`POST /api/stages/{stage_id}/scores`), mettant à jour le meilleur WPM retourné par `GET /api/stages`.
4. L'API refuse (400/404/422) tout envoi de score invalide (palier inexistant, pseudo vide ou > 20 caractères, WPM négatif ou irréaliste, précision hors `[0, 100]`).
5. Sur `/multi`, créer un salon appelle `POST /api/rooms`, retourne un code court de 6 caractères et un jeton de participant, puis ouvre `/salon/:code` en affichant le code copiable et l'hôte.
6. Un second joueur rejoint le salon via `POST /api/rooms/{code}/join` avec un pseudo unique et reçoit son propre jeton ; le salon refuse un code inexistant (404), un salon plein (max 8 joueurs, 409), un pseudo déjà pris (409) ou une course déjà lancée (409).
7. Seul l'hôte (identifié par son jeton de participant) peut démarrer la course (`POST /api/rooms/{code}/start`) ou ouvrir une nouvelle manche ; un autre joueur ou un jeton absent/invalide reçoit un refus (401/403).
8. La connexion WebSocket `/api/rooms/{code}/ws` exige un jeton de participant valide (fermeture 4401/4403 sinon) et diffuse en direct le compte à rebours, les arrivées/départs et les positions des curseurs de chaque joueur.
9. Pendant une course multijoueur, la frappe d'un joueur met à jour son curseur sur l'écran de ses adversaires en temps réel (curseur coloré positionné dans le texte + barre de progression).
10. Toute mise à jour WebSocket hors bornes (position négative ou supérieure à la longueur du texte, trame mal formée) est refusée sans casser le salon ; quand tous les joueurs actifs ont fini, le serveur passe le salon en `finished`, persiste les résultats en SQLite et diffuse le podium final.
11. Les pages listées dans `web/pages.txt` (`/`, `/multi`, `/salon/DEMO01`) respectent la direction Atelier Carbone, WCAG AA (contraste >= 4.5:1, navigation clavier, focus visible, labels) et `prefers-reduced-motion`.

## Implementation Decisions

- **Cœur pur (F-006)** : la logique métier vit dans deux modules sans entrée-sortie :
  - le moteur de frappe (corpus des 6 paliers français, textes multijoueur français, calcul WPM/précision, règles de déblocage et validation des pseudos/scores) ;
  - la machine à états des salons multijoueur (transitions `waiting` → `countdown` → `running` → `finished`, validation de capacité, unicité des pseudos, calcul du podium).
- **Identité par jeton (F-007)** : lors de la création ou de l'entrée dans un salon, le serveur génère un jeton opaque aléatoire (`secrets.token_urlsafe`) associé au participant. Les endpoints protégés (démarrage, nouvelle manche, fin de course, WebSocket) lisent l'identité du joueur uniquement depuis ce jeton (en-tête `X-Player-Token` en HTTP, paramètre `token` à l'ouverture WebSocket), jamais depuis un nom ou un identifiant libre dans le corps.
- **Persistance SQLite** : deux tables légères initialisées au démarrage (`stage_scores` pour les meilleurs scores solo par palier, `rooms` / `room_results` pour les salons temporaires et les podiums de courses).
- **Temps réel WebSocket** : un gestionnaire de connexions en mémoire par code de salon dans l'adaptateur API relie les clients connectés au cœur de la machine à états, avec compte à rebours serveur (3 s, configurable pour les tests) et diffusion JSON des événements (`room_state`, `countdown`, `cursor`, `finished`).
- **Routage SPA même origine** : FastAPI sert `/api/*`, `/health`, puis les fichiers statiques de `web/dist` avec repli sur `index.html` pour les routes front (`/`, `/multi`, `/salon/:code`). En développement local (`make dev`), le client WebSocket utilise l'origine du serveur API (`127.0.0.1:8000`) sans modifier `web/vite.config.ts`.

## Plan

- `src/frappe/typing_engine.py` : cœur pur — corpus français (6 paliers solo + textes multi), calcul WPM/précision, validation pseudo/score et règles de déblocage.
- `src/frappe/rooms.py` : cœur pur — machine à états des salons multijoueur, validation des transitions, bornage des curseurs et calcul du podium.
- `src/frappe/db.py` : schéma SQLite (`stage_scores`, `rooms`, `room_results`) et fonctions d'accès.
- `src/frappe/api.py` : routes REST `/api/stages*`, `/api/rooms*`, WebSocket `/api/rooms/{code}/ws`, gestionnaire de diffusion en direct et repli SPA.
- `web/src/lib/typing.ts` : calcul WPM/précision côté client et persistance `localStorage` (pseudo + paliers débloqués).
- `web/src/lib/api.ts` : client REST et client WebSocket pour les paliers et les salons.
- `web/src/components/TypingStage.tsx` : zone de frappe Atelier Carbone (caractères, curseur local, curseurs adverses colorés, barre WPM/précision).
- `web/src/pages/SoloPage.tsx` : page `/` du parcours solo progressif (6 paliers + zone de frappe + résumé de palier).
- `web/src/pages/MultiPage.tsx` : page `/multi` (création de salon, formulaire de code, accès rapide).
- `web/src/pages/RoomPage.tsx` : page `/salon/:code` (attente, compte à rebours, course temps réel avec curseurs adverses, podium et nouvelle manche).
- `web/src/App.tsx` : navigation minimale (`Parcours`, `Multijoueur`), routage client (`/`, `/multi`, `/salon/:code`) et thème Atelier Carbone.
- `web/pages.txt` : `/`, `/multi`, `/salon/DEMO01` pour les captures `factory shots`.
- `tests/test_solo.py`, `tests/test_rooms.py`, `tests/test_realtime.py` : tests pytest (cœur pur + API HTTP/WebSocket).
- `web/src/*.test.tsx` : tests Vitest + Testing Library sur le parcours solo, le salon et la course temps réel.

## Testing Decisions

- **Comportement observable uniquement (F-004)** : les tests passent par les fonctions publiques du cœur (`typing_engine`, `rooms`), par `fastapi.testclient.TestClient` (HTTP et `websocket_connect`) et par le rendu React (Testing Library + événements clavier utilisateur). Aucun test de détail privé.
- **Refus testés à l'entrée exposée (F-014)** : chaque refus (score invalide, salon plein, jeton invalide, curseur hors bornes) est testé via l'endpoint HTTP ou WebSocket en plus du cœur pur.
- **Base isolée** : les tests backend utilisent un fichier SQLite temporaire via `DATABASE_PATH` (`tmp_path`).
- **Mutations (F-016)** : chaque test de refus ou d'erreur est vérifié par mutation avant validation.
- **Précédent** : `tests/test_health.py` et `web/src/App.test.tsx`.

## Out of Scope

- Comptes utilisateurs, mots de passe, authentification OAuth ou sessions multi-appareils.
- Mode frappe libre chronométré séparé du parcours solo.
- Page classement global dédiée.
- Corpus anglais ou mode extraits de code.
- Matchmaking public automatique ou liste de salons ouverts.
- Chat textuel ou vocal dans les salons.

## Further Notes

- Visibilité `public` : ne stocker aucun secret dans le dépôt ; `factory publish` vérifiera tout l'historique avec `gitleaks`.
- Corpus français : phrases et listes de mots authentiques, sans jargon ni mots tronqués, avec accents corrects (`é`, `è`, `ê`, `à`, `ç`, `œ`).
- Préférence enregistrée : bureau prioritaire (clavier physique), interface responsive utilisable sur mobile.
