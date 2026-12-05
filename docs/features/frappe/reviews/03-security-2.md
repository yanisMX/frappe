# Review 03, cycle 2

Status: blocking

## Sécurité
- [ok] [input-validation] `src/frappe/api.py:402-409` : le défaut bloquant sur les trames binaires est corrigé dans `0c49b2a`. La boucle lit `websocket.receive()`, gère `websocket.disconnect` et rejette toute trame sans texte par `RoomValidationError` (C06).
- [ok] [input-validation] `src/frappe/api.py:323, 445` et `src/frappe/rooms.py:298-310` : le défaut bloquant sur `elapsed_seconds` géant est corrigé dans `0c49b2a`. La borne est vérifiée avant `float(...)` et `OverflowError` renvoie `RoomValidationError` (422 en HTTP, `error` en WebSocket, C06).
- [ok] [dos] `src/frappe/api.py:466-470` : le défaut bloquant sur `asyncio.QueueFull` est corrigé dans `0c49b2a`. Si `send_queue` est pleine, la boucle quitte et `finally` déconnecte le client sans affecter le salon (C06).
- [blocking] [missing-mitigation] [tests] `tests/test_realtime.py:199-201, 229-230` : les tests de trame > 1 Ko envoient `"x" * 1025` et `"a" * 1025`, qui sont du JSON invalide (F-016, F-019, C06). Si l'on retire la garde `MAX_WS_FRAME_BYTES` (`src/frappe/rooms.py:232-233`), les 5 tests de `tests/test_realtime.py` restent verts. Remplacer ces entrées par un objet JSON `cursor` valide de plus de 1024 octets UTF-8. Ajouter aussi des tests de régression pour les trames binaires (`send_bytes`) et `elapsed_seconds` géant (`10**310`, F-001, C06).
- [minor] [hardening] `src/frappe/api.py:35-43` : `RoomConnectionManager.connect` ne borne pas le nombre de connexions WebSocket par jeton ou par salon.
- [minor] [hardening] `src/frappe/rooms.py:243-268` : `update_cursor` laisse un participant déjà arrivé (`finished_seconds is not None`) modifier son curseur tant que le salon reste en `running`.
- [minor] [tests] `tests/test_realtime.py:233-286` : aucun test ne vérifie l'absence de jeton dans `finished` (C07). Aucun test ne couvre un `pseudo` forgé ou des valeurs hors bornes sur `finish` via WebSocket (C05, C06).
