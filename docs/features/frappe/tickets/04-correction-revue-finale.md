# 04: correction de la revue finale

Status: in-progress
Blocked by: None
Security boundary: no

## Ce que livre ce ticket
Corrige les défauts bloquants de `final-review.md`, écrit par advance.

## Critères
1. [Accessibilité] `web/src/components/TypingStage.tsx:63-68` et `web/src/pages/SoloPage.tsx:318, 335-339` : `handleKeyDown` intercepte `event.key === "Tab"` (y compris `Shift+Tab`) avec `event.preventDefault()` quand `onRestart` est fourni sur `/`. Quand le focus clavier entre dans `#typing-stage-input`, l'utilisateur ne peut plus en sortir au clavier tant que le palier n'est pas terminé. Cela viole WCAG 2.1 SC 2.1.2 (pas de piège au clavier, niveau A) et le critère 11 de `spec.md`. Laisser `Tab` et `Shift+Tab` déplacer le focus normalement, lier le redémarrage à `Escape` (sans piège) et mettre à jour l'indice `<kbd>` dans `SoloPage.tsx:336`.
