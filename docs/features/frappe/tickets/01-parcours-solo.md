# 01: Moteur de frappe et parcours solo progressif

Status: in-progress
Blocked by: None
Spec stories: 1, 2, 3, 4, 5
Security boundary: no
Kind: feature

## What to build

Construire la première tranche verticale complète de **frappe** : le moteur pur de frappe en français, la persistance SQLite des meilleurs scores par palier, les routes REST du parcours solo et l'interface `/` fidèle à la direction Atelier Carbone.

Le moteur pur définit 6 paliers progressifs en français (mots courts, rythme régulier, accents, ponctuation, phrases rapides, défi final), calcule le WPM (mots de 5 caractères par minute) et la précision (%), vérifie si les seuils d'un palier sont atteints et valide les pseudos et scores.

L'API expose la lecture des paliers avec leur meilleur score enregistré et l'enregistrement d'une tentative solo. Elle sert aussi le repli SPA pour les routes front sans gêner l'API ni la sonde de santé.

L'interface `/` permet au joueur de saisir un pseudo (mémorisé dans le navigateur), de voir les 6 paliers avec leur état verrouillé ou débloqué, de taper le texte du palier actif au clavier physique avec compteur WPM/précision qui démarre à la première touche, puis de débloquer le palier suivant et d'enregistrer son score serveur.

## Acceptance criteria

- [ ] Critère 1 : Le moteur pur fournit 6 paliers ordonnés en français avec leurs seuils (WPM minimum et précision minimum), calcule exactement le WPM (caractères corrects divisés par 5 par minute) et la précision en pourcentage, et décide du déblocage du palier suivant.
- [ ] Critère 2 : `GET /api/stages` retourne les 6 paliers avec leurs métadonnées et le meilleur score enregistré en SQLite pour chacun (`null` avant tout score).
- [ ] Critère 3 : `POST /api/stages/{stage_id}/scores` enregistre un score valide en SQLite, retourne le résultat (dont le statut de nouveau record) et met à jour le meilleur WPM renvoyé par `GET /api/stages`.
- [ ] Critère 4 : `POST /api/stages/{stage_id}/scores` refuse un palier inconnu (404), un pseudo vide ou dépassant 20 caractères (422), un WPM négatif ou supérieur à 300 (422), ou une précision hors de `[0, 100]` (422), sans écrire en base.
- [ ] Critère 5 : La page `/` affiche le champ pseudo, les 6 paliers (seul le palier 1 débloqué au départ), et une zone de frappe dont le chronomètre reste immobile avant la première touche puis affiche WPM, précision et surbrillance correct/erreur à chaque frappe.
- [ ] Critère 6 : Terminer un palier en respectant ses seuils débloque le palier suivant, sauvegarde la progression dans `localStorage` et envoie le score à l'API ; un échec sous les seuils garde le palier suivant verrouillé et propose de recommencer.

## Seams under test

- Cœur pur du moteur de frappe : fonctions publiques de calcul WPM/précision, liste des paliers, validation et décision de déblocage.
- Entrée HTTP exposée : `TestClient` sur `GET /api/stages`, `POST /api/stages/{stage_id}/scores` et `GET /health` avec base SQLite isolée via `DATABASE_PATH`.
- Interface React : rendu de la page principale via Testing Library et saisies clavier simulées (`userEvent`) avec appels API mockés.

## Notes

- Respecter la direction Atelier Carbone validée lors de la maquette et les exigences WCAG AA (contraste, focus clavier, labels, `prefers-reduced-motion`).
- Le corpus est strictement en français avec accents corrects.
