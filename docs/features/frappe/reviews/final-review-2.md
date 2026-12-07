# Revue finale : frappe (cycle 2)

Status: clean

## Code et sécurité
- [minor] [race-condition] `src/frappe/db.py:120-154` et `src/frappe/api.py:241-250, 313-330` : `load_room` et `save_room` tournent sans transaction `BEGIN IMMEDIATE`. Deux requêtes simultanées sur un salon peuvent écraser une mise à jour.
- [minor] [hardening] `src/frappe/api.py:35-43` : `RoomConnectionManager.connect` ne limite pas les connexions WebSocket simultanées par jeton ou par salon.
- [minor] [spec] `src/frappe/rooms.py:320-321` et `src/frappe/api.py:474-485` : un joueur qui quitte le WebSocket en course reste dans `room_participants`. Les autres joueurs ne déclenchent plus le passage en `finished`.
- [minor] [bug] `web/src/pages/RoomPage.tsx:163-178, 295-301` : `setRoom((prev) => ...)` appelle cinq setters React dans un updater impur. De plus, `handleStartRace` vide `typed` au retour de `POST /start`.
- [minor] [bug] `web/src/pages/SoloPage.tsx:42` et `web/src/data/mockData.ts:34-35, 44-45` : l'état initial affiche des records fictifs avant la réponse de `GET /api/stages`.
- [minor] [tests] `web/src/SoloPage.test.tsx:117` : le test simule `Date.now()`, alors que `web/src/pages/SoloPage.tsx:111, 117` mesure le temps avec `performance.now()`.

## Interface
- [minor] [ui] `web/src/pages/MultiPage.tsx:192-216` (`shots/multi-desktop.png`, `shots/multi-mobile.png`) : dans « Course en direct », `leading-[2.5]` serre l'étiquette sarcelle `Léna` près de la ligne 1 sur 390 px. Passer à `leading-[2.75]` aligne le rendu sur `/salon/DEMO01`.
- [minor] [copy] `web/src/pages/MultiPage.tsx:100-103, 132-135` et `web/src/pages/RoomPage.tsx:556-559` : trois sous-titres d'une seule phrase gardent un point final.

## Accessibilité
- [minor] [a11y] `web/src/pages/MultiPage.tsx:111-127, 155-169` et `web/src/pages/RoomPage.tsx:491-519` : le message `<p role="alert">` manque d'un `id` relié par `aria-describedby`. De plus, `#room-code` garde `aria-invalid="false"` à vide et `#room-join-pseudo` omet `aria-invalid`.
- [minor] [a11y] `web/src/pages/SoloPage.tsx:226` (`shots/accueil-desktop.png`, `shots/accueil-mobile.png`) : `opacity-75` sur les paliers verrouillés abaisse le contraste à `3.39:1` (élément `disabled`, exempté WCAG 1.4.3). Retirer `opacity-75` monte le contraste à `5.11:1`.
- [minor] [a11y] `web/src/pages/RoomPage.tsx:438, 445, 584-668` : les passages serveur vers `running` ou `finished` ne sont pas annoncés en `aria-live="polite"`. Après copie, le texte « Code copié » diverge de son `aria-label` (WCAG 2.5.3).
