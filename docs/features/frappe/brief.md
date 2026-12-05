# Brief : frappe

## Contrat validé

| Champ | Valeur | Source |
|---|---|---|
| **Site** | `frappe` (sous-domaine `frappe`) | QCM |
| **Objectif** | Jeu de vitesse de frappe au clavier (type Monkeytype) proposant un parcours solo progressif et des courses multijoueur en temps réel | Contrat |
| **Public** | Joueurs sur ordinateur (clavier physique prioritaire, responsive sur mobile) | QCM |
| **Critère de réussite** | Frappe temps réel fluide : curseurs des adversaires visibles en direct dans le salon (WebSocket) sur le même texte avec podium final, et calcul instantané WPM/précision + déblocage des paliers en solo | QCM |
| **Thème** | Atelier Carbone — sombre (`#111214` / `#1A1C20`), cible `#5A606B`, juste `#E8E6E1`, erreur `#E05252`, accent ambre `#E5A93C`, curseurs adverses sarcelle/corail ; `JetBrains Mono` + `Inter` | QCM (préf. `f48d06`) |
| **Contenu** | Parcours solo (`/`) avec paliers progressifs en français ; salon multijoueur (`/multi` et `/salon/:code`) par code avec compte à rebours, texte commun, curseurs adverses en direct (WebSocket) et podium | QCM |
| **Données** | Pseudo sans compte ; salons temporaires et meilleurs scores persistés en SQLite ; progression solo stockée dans le navigateur (`localStorage`) | QCM |
| **Visibilité** | `public` (après scan gitleaks de tout l'historique) | Préf. `72bb96` |
| **Dossier** | `~/dev/frappe` | Défaut |
| **Contraintes** | Interface et corpus de textes en français uniquement (mots courants + phrases courtes), accessibilité WCAG AA, profil `light` (3 tickets max) | QCM + défaut |
| **Hors périmètre** | Comptes/mots de passe, mode frappe libre séparé, page classement global dédiée, anglais ou mode code, matchmaking public automatique, chat | Défaut |

## Direction visuelle

- **Produit** : jeu de vitesse de frappe clavier — parcours solo progressif et courses multijoueur en temps réel.
- **Caractère** : instrument de précision sobre, réactif, zéro distraction pendant la frappe.
- **Univers** : Atelier Carbone — anthracite mat `#111214`, surface `#1A1C20`, ambre `#E5A93C`, `JetBrains Mono` et `Inter`.
- **Moment fort** : curseurs colorés des adversaires qui glissent en direct sur le texte pendant la course.
- **Signature** : zone de frappe épurée dont le compteur WPM reste immobile jusqu'à la première touche pressée.
