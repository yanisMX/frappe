# Review 03, cycle 3

Status: clean

## Sécurité
- [ok] [tests] `tests/test_realtime.py:199-211, 249-260` : le défaut bloquant du cycle 2 sur les trames > 1 Ko est corrigé dans `709baa4`. Le test envoie un objet JSON `cursor` valide dépassant 1024 octets UTF-8, en WebSocket et sur `parse_ws_message`, ce qui prouve la garde `MAX_WS_FRAME_BYTES` (C06, F-016).
- [ok] [tests] `tests/test_realtime.py:213-221, 234-239` : des tests de régression couvrent une trame binaire (`send_bytes`) et un `elapsed_seconds` géant (`10**310`, trame de 369 octets sous la borne d'1 Ko), rejetés par `error` sans casser le salon (C06).
- [ok] [hardening] `src/frappe/rooms.py:254-255, 296-297` et `tests/test_realtime.py:263-302` : `update_cursor` refuse toute modification après `finish` (`RoomConflictError`, commit `f942e6a`), avec test en cœur pur et sur WebSocket (`709baa4`). `finish_participant` refuse aussi le double `finish`.
- [minor] [hardening] `src/frappe/api.py:35-43` : `RoomConnectionManager.connect` ne borne pas le nombre de connexions WebSocket par jeton ou par salon.
- [minor] [tests] `tests/test_realtime.py:263-357` : aucun test ne vérifie directement l'absence de jeton dans `finished` (C07), le rejet d'un double `finish`, ni un `pseudo` forgé ou des valeurs hors bornes sur `finish` via WebSocket (C05, C06).
