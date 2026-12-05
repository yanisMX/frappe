# 03: Course multijoueur temps réel par WebSocket et curseurs adverses

Status: in-progress
Blocked by: 02
Spec stories: 10, 11, 12
Security boundary: yes
Kind: feature

## What to build

Ajouter la synchronisation temps réel par WebSocket sur `/salon/:code` afin que tous les participants vivent le compte à rebours ensemble, voient les curseurs colorés des adversaires glisser en direct sur le texte commun et reçoivent le podium final instantanément.

L'adaptateur WebSocket relie chaque client connecté à la machine à états du salon, diffuse les événements (`room_state`, `countdown`, `cursor`, `finished`) et persiste le podium en SQLite dès la fin de course.

Protections de sécurité à appliquer et prouver (F-007, F-014, F-019) :
- **C05 — Authentification WebSocket par jeton (F-007)** : la connexion `/api/rooms/{code}/ws` vérifie le jeton de participant (`token`) avant d'accepter ou ferme immédiatement avec code d'erreur (4401/4403/4404) ; l'identité des messages diffusés provient toujours du jeton de la connexion, jamais du JSON envoyé par le client.
- **C06 — Bornage et validation des trames WebSocket** : chaque message client est borné en taille (max 1 Ko), doit être un JSON valide et contenir un index de curseur entier compris entre `0` et la longueur du texte commun ainsi qu'un WPM et une précision dans leurs bornes ; toute trame invalide est rejetée sans déconnecter ni corrompre les autres joueurs.
- **C07 — Non-fuite des jetons en diffusion** : aucun événement WebSocket diffusé au salon ne contient de jeton de participant.

## Acceptance criteria

- [ ] Critère 1 : Une connexion WebSocket sur `/api/rooms/{code}/ws?token=<jeton>` est acceptée pour un participant valide et reçoit immédiatement l'événement `room_state` sans aucun jeton ; un salon inconnu (4404) ou un jeton absent/invalide (4401) est refusé [C05, C07].
- [ ] Critère 2 : Quand l'hôte démarre la course, tous les clients connectés au salon reçoivent la séquence `countdown` puis le passage en `running` sur le même texte commun, et une nouvelle arrivée ou un départ met à jour `room_state` chez tous les participants.
- [ ] Critère 3 : Lorsqu'un joueur envoie une mise à jour de progression (`cursor`, WPM, précision), le serveur attribue l'événement à l'identité liée au jeton de sa connexion (en ignorant tout pseudo forgé dans le message) et diffuse la position à tous les autres clients du salon en temps réel [C05, C07].
- [ ] Critère 4 : Le serveur rejette (événement `error`, sans affecter les autres joueurs) toute trame WebSocket mal formée, trop volumineuse (> 1 Ko), hors phase `running`, ou portant un index de curseur négatif ou supérieur à la longueur du texte commun [C06].
- [ ] Critère 5 : Quand le dernier joueur actif signale sa fin de frappe sur le WebSocket, le serveur passe le salon en `finished`, persiste les résultats en SQLite et diffuse l'événement `finished` contenant le podium complet à tous les participants.
- [ ] Critère 6 : Dans `/salon/:code`, l'interface affiche le compte à rebours synchronisé, le texte commun avec les curseurs colorés et étiquettes des adversaires positionnés au bon caractère en direct, les barres de progression en haut, puis le podium dès réception de `finished` (avec respect de `prefers-reduced-motion` et accessibilité WCAG AA).

## Seams under test

- Entrée WebSocket exposée : `TestClient.websocket_connect` sur `/api/rooms/{code}/ws` avec deux clients simultanés dans un même salon et base SQLite temporaire.
- Cœur pur des salons : validation des mises à jour de curseur et détection de fin de course.
- Interface React : rendu de `/salon/:code` avec un client WebSocket simulé vérifiant le compte à rebours, le déplacement en direct d'un curseur adverse dans le texte et l'affichage du podium final.

## Notes

- En développement local (`make dev`), le client WebSocket pointe vers le serveur FastAPI local (`127.0.0.1:8000`) sans modifier la configuration Vite ; en production, il utilise l'origine courante (`window.location.host` en `ws:` ou `wss:`).
- Prévoir une durée de compte à rebours paramétrable côté serveur pour garder les tests rapides.
