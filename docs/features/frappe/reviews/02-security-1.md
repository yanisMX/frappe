# Review 02, cycle 1

Status: blocking

## Sécurité
- [blocking] [auth] `src/frappe/rooms.py:187` : `secrets.compare_digest(participant.token, token)` compare des `str` et lève `TypeError` si `token` contient un caractère non-ASCII (ex. octet Latin-1 `0xe9` dans l'en-tête HTTP `X-Player-Token`). L'erreur n'est pas interceptée par `src/frappe/api.py` et renvoie HTTP 500 au lieu de 401 sur `start`, `finish` et `restart` (C01/C02). Comparer les octets UTF-8 (`participant.token.encode("utf-8")` et `token.encode("utf-8")`).
- [minor] [race-condition] `src/frappe/db.py:120-154` et `src/frappe/api.py:153-238` : `load_room`, mutation en mémoire et `save_room` (`DELETE` + `INSERT`) s'exécutent sans verrou ni transaction `BEGIN IMMEDIATE` ; deux requêtes `join` ou `finish` concurrentes sur un même salon peuvent écraser une mise à jour.
- [minor] [integrity] `src/frappe/rooms.py:216-247` : `finish_participant` autorise un participant déjà terminé à renvoyer `/finish` tant que le salon est en `running` et à écraser son score ; refuser avec `RoomConflictError` si `participant.finished_seconds is not None`.
- [minor] [secrets] `src/frappe/rooms.py:76` : `Participant.token` conserve `repr=True` par défaut ; passer à `field(repr=False)` empêche toute fuite accidentelle du jeton dans une trace ou un log (C04).
- [minor] [tests] `tests/test_rooms.py:57-99` : aucun test ne soumet un code de salon mal formé (ex. `"BAD!"`) pour exercer `_CODE_PATTERN.fullmatch` (`src/frappe/rooms.py:97`, C03).
