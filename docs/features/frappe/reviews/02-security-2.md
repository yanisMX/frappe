# Review 02, cycle 2

Status: clean

## Sécurité
- [ok] [auth] `src/frappe/rooms.py:181-192` : défaut bloquant du cycle 1 corrigé dans `dbe2fb9` ; `authenticate` encode les deux jetons en UTF-8 avant `secrets.compare_digest`, ce qui renvoie HTTP 401 (et non plus 500) sur un en-tête `X-Player-Token` non-ASCII (C01/C02).
- [ok] [secrets] `src/frappe/rooms.py:76` : `Participant.token` utilise désormais `field(repr=False)`, évitant toute fuite accidentelle du jeton dans les logs ou traces (C04).
- [minor] [race-condition] `src/frappe/db.py:120-154` et `src/frappe/api.py:153-238` : `load_room`, modification en mémoire puis `save_room` restent hors transaction `BEGIN IMMEDIATE` ; deux appels `join` ou `finish` simultanés peuvent s'écraser.
- [minor] [integrity] `src/frappe/rooms.py:217-248` : `finish_participant` permet encore à un joueur déjà arrivé de renvoyer `/finish` tant que le salon est en `running` et d'écraser son score.
- [minor] [tests] `tests/test_rooms.py` : aucun test ne couvre un code de salon mal formé (ex. `"BAD!"`) ni un en-tête `X-Player-Token` non-ASCII (régression C01/C03).
