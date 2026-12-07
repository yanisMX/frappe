# Revue finale : frappe

Status: blocking

## Code et sécurité
- [minor] [race-condition] `src/frappe/db.py:120-154` et `src/frappe/api.py:241-250, 313-330` : `load_room`, la modification en mémoire et `save_room` tournent sans transaction `BEGIN IMMEDIATE`. Deux requêtes `join` ou `finish` simultanées sur le même salon peuvent écraser une mise à jour.
- [minor] [hardening] `src/frappe/api.py:35-43` : `RoomConnectionManager.connect` ne limite pas le nombre de connexions WebSocket simultanées par jeton ou par salon.
- [minor] [spec] `src/frappe/rooms.py:320-321` et `src/frappe/api.py:474-485` : si un participant quitte le WebSocket en pleine course, il reste dans `room_participants` avec `finished_seconds = None`. Les autres joueurs ne peuvent alors plus déclencher le passage en `finished`.
- [minor] [bug] `web/src/pages/RoomPage.tsx:163-178, 295-301` : la fonction de mise à jour `setRoom((prev) => ...)` appelle cinq setters React (`setCountdown`, `setTyped`, etc.) dans un updater impur. De plus, `handleStartRace` réinitialise `typed` au retour de `POST /start`, après l'événement WebSocket `room_state`.
- [minor] [bug] `web/src/pages/SoloPage.tsx:42` et `web/src/data/mockData.ts:34-35, 44-45` : l'état initial charge des records fictifs (`54 WPM (Léna)`, `61 WPM (Théo)`). Ils s'affichent brièvement avant la réponse de `GET /api/stages` (ou restent affichés si l'API est absente, comme sur `shots/accueil-desktop.png`).
- [minor] [tests] `web/src/SoloPage.test.tsx:117` : le test simule `Date.now()` alors que `web/src/pages/SoloPage.tsx:111, 117` mesure le temps avec `performance.now()`.

## Interface
- [minor] [ui] `web/src/pages/MultiPage.tsx:192-216` (`shots/multi-desktop.png`, `shots/multi-mobile.png`) : dans l'aperçu « Course en direct », `leading-[2.5]` en `text-sm` laisse peu d'air au-dessus de la ligne 2. Sur 390 px, l'étiquette sarcelle `Léna` touche presque la virgule de `mécanique,`. Augmenter l'interligne (ex. `leading-[2.75]`) aligne le rendu sur `/salon/DEMO01`.
- [minor] [copy] `web/src/pages/MultiPage.tsx:100-103, 132-135` et `web/src/pages/RoomPage.tsx:556-559` : trois sous-titres d'une seule phrase gardent un point final (convention `unslop` : pas de point final sur les textes courts d'une phrase).

## Accessibilité
- [blocking] [a11y] `web/src/components/TypingStage.tsx:63-68` et `web/src/pages/SoloPage.tsx:318, 335-339` : `handleKeyDown` intercepte `event.key === "Tab"` (y compris `Shift+Tab`) avec `event.preventDefault()` quand `onRestart` est fourni sur `/`. Quand le focus clavier entre dans `#typing-stage-input`, l'utilisateur ne peut plus en sortir au clavier tant que le palier n'est pas terminé. Cela viole WCAG 2.1 SC 2.1.2 (pas de piège au clavier, niveau A) et le critère 11 de `spec.md`. Laisser `Tab` et `Shift+Tab` déplacer le focus normalement, lier le redémarrage à `Escape` (sans piège) et mettre à jour l'indice `<kbd>` dans `SoloPage.tsx:336`.
- [minor] [a11y] `web/src/pages/MultiPage.tsx:111-127, 155-169` et `web/src/pages/RoomPage.tsx:491-519` : le message `<p role="alert">` n'a pas d'`id` ni de lien `aria-describedby` depuis `#multi-pseudo`, `#room-code` ou `#room-join-pseudo`. Sur `MultiPage.tsx:167`, `aria-invalid` vaut `false` si `#room-code` est soumis vide ; sur `RoomPage.tsx:508-515`, `#room-join-pseudo` omet `aria-invalid`.
- [minor] [a11y] `web/src/pages/SoloPage.tsx:226` (`shots/accueil-desktop.png`, `shots/accueil-mobile.png`) : les paliers verrouillés combinent `text-muted` (`#7E8694`) et `opacity-75` sur `#111214`, soit un contraste de `3.39:1` sur le titre. Le composant porte `disabled` (exempté par WCAG 2.1 SC 1.4.3), mais retirer `opacity-75` monte le contraste à `5.11:1` tout en gardant l'état verrouillé lisible.
- [minor] [a11y] `web/src/pages/RoomPage.tsx:438, 445, 584-668` : les passages déclenchés par le serveur vers `running` ou `finished` (podium) ne sont pas annoncés par une zone `aria-live="polite"`. De plus, après copie, le bouton affiche « Code copié » alors que son `aria-label` reste « Copier le code du salon DEMO01 » (écart WCAG 2.5.3).
