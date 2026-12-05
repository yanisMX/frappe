# 02: Salons multijoueur par code et gestion des courses

Status: in-progress
Blocked by: 01
Spec stories: 6, 7, 8, 9
Security boundary: yes
Kind: feature

## What to build

Construire la gestion complète des salons multijoueur par code : machine à états pure des salons, persistance SQLite des salons et podiums, routes REST authentifiées par jeton de participant, et écrans `/multi` et `/salon/:code` (salle d'attente, lancement par l'hôte, podium et nouvelle manche).

La machine à états gère le cycle `waiting` → `countdown` → `running` → `finished`, génère un code court de 6 caractères, choisit un texte français commun, borne la capacité à 8 joueurs et interdit les pseudos en double.

Protections de sécurité à appliquer et prouver (F-007, F-014, F-019) :
- **C01 — Identité par jeton opaque (F-007)** : la création et l'entrée dans un salon délivrent un jeton aléatoire (`secrets.token_urlsafe`) unique par participant ; les actions protégées (démarrage, nouvelle manche, fin de course) identifient le joueur uniquement via l'en-tête `X-Player-Token` et jamais via un champ du corps.
- **C02 — Autorisation hôte** : seul l'hôte du salon (identifié par son jeton) peut lancer la course ou ouvrir une nouvelle manche ; un invité ou un jeton inconnu reçoit 401/403.
- **C03 — Bornage du salon** : refus d'entrée au-delà de 8 participants, refus si la course est déjà démarrée, et validation stricte du pseudo (1 à 20 caractères) et du code de salon.
- **C04 — Non-fuite des jetons** : aucun endpoint de lecture d'état du salon (`GET /api/rooms/{code}`) ne renvoie les jetons des participants.

## Acceptance criteria

- [ ] Critère 1 : `POST /api/rooms` crée un salon en état `waiting` avec un code court de 6 caractères alphanumériques majuscules, un texte français commun, l'hôte inscrit et son jeton de participant (`player_token`), et persiste le salon en SQLite.
- [ ] Critère 2 : `POST /api/rooms/{code}/join` inscrit un nouveau joueur avec son propre jeton opaque ; l'API refuse un code inconnu (404), un pseudo vide ou trop long (422), un pseudo déjà pris dans le salon (409), un salon plein à 8 joueurs (409) ou un salon dont la course n'est plus en `waiting` (409) [C03].
- [ ] Critère 3 : `GET /api/rooms/{code}` retourne l'état du salon, le texte commun, la liste des participants (pseudo, rôle hôte, progression, résultat) et le podium sans jamais exposer aucun `player_token` [C04].
- [ ] Critère 4 : `POST /api/rooms/{code}/start` et `POST /api/rooms/{code}/restart` exigent un `X-Player-Token` valide appartenant à l'hôte : l'hôte fait passer le salon à l'étape suivante (ou ouvre une nouvelle manche avec nouveau texte après `finished`), tandis qu'un jeton absent (401), invalide (401) ou appartenant à un invité (403) est refusé [C01, C02].
- [ ] Critère 5 : `POST /api/rooms/{code}/finish` enregistre le résultat du participant identifié par son `X-Player-Token` (WPM, précision, temps), refuse un jeton absent/invalide (401) ou des valeurs hors bornes (422), calcule le podium ordonné par temps/WPM et passe le salon en `finished` en SQLite lorsque tous les joueurs ont terminé [C01].
- [ ] Critère 6 : La page `/multi` permet de créer un salon ou d'en rejoindre un par code avec un pseudo, et la page `/salon/:code` affiche le code copiable, la liste des joueurs, le bouton « Lancer la course » visible pour l'hôte uniquement, puis le podium final et le bouton « Nouvelle manche ».

## Seams under test

- Cœur pur des salons : transitions d'états, règles d'entrée, unicité des pseudos, capacité maximale et calcul du podium.
- Entrée HTTP exposée : `TestClient` sur `POST /api/rooms`, `GET /api/rooms/{code}`, `POST /api/rooms/{code}/join`, `POST /api/rooms/{code}/start`, `POST /api/rooms/{code}/finish` et `POST /api/rooms/{code}/restart` avec SQLite temporaire.
- Interface React : rendu de `/multi` et `/salon/:code` via Testing Library (création, saisie du code, salle d'attente hôte vs invité, podium).

## Notes

- Les jetons de participants ne doivent jamais être journalisés ni retournés dans la réponse publique d'état du salon.
- Le code de salon est insensible à la casse à la saisie utilisateur (normalisé en majuscules).
