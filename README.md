# Al-'Ilm — Le quiz islamique qui explique

Jeu de quiz de culture islamique sunnite, sur plateau circulaire 2D/3D façon jeu de société.

## Fonctionnalités

- **Plateau circulaire 2D/3D** (vue Three.js) : déplacement case par case, choix de direction aux intersections, 6 catégories colorées, décor et animations soignés
- **240 questions sourcées et badgées** dans 6 catégories : Coran, Prophètes & Sira, Piliers & Pratique, Histoire & Civilisation, Compagnons & Grandes figures, Croyance & Valeurs
- **Chaque réponse est expliquée** : rappel de la réponse, source nominale et explication pédagogique, badges de fiabilité (Sahih / Établi / Hasan / Discuté)
- **Modes de jeu** : Classique, Équipes, Coopératif, Duels (hot-seat 2 à 6 joueurs) et mode Professeur (projection plein écran + éditeur de questions)
- **Fromages (camemberts)** à collectionner par catégorie, cases événement, cases duel, cases Rejouez, question finale au centre
- **Effets sonores** et animations douces (désactivables), mode senior, arabe simplifié, difficulté individuelle par joueur (Enfant / Junior / Adulte / Étudiant)
- **Sauvegarde automatique** de la partie et **statistiques** (précision, progression par catégorie)
- **PWA hors-ligne** : installez l'application sur mobile/tablette et jouez sans internet

## Démarrer

```bash
bun install   # ou npm install
bun run dev   # ou npm run dev
```

Ouvrir http://localhost:3000

## Build de production

```bash
npm run build
npm start
```

## Stack technique

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Three.js.

## Licence

Projet familial — tous droits réservés.
