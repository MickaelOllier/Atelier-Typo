# Atelier Typo (v1.0.0)

Créateur de typographie en ligne : écrivez un texte, réglez le dessin des lettres avec des curseurs, exportez en SVG (Adobe Illustrator) ou en OTF.

## Lancer en local

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Puis ouvrir http://localhost:8765. Une connexion internet est nécessaire : paper.js et opentype.js sont chargés depuis jsDelivr.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Interface |
| `app.js` | Contrôles, aperçu, exports |
| `font.js` | Paramètres et styles |
| `glyphs.js` | Squelettes des lettres |
| `engine.js` | Plume, terminaisons, empattements, contours |

## Mises à jour

Voir [CHANGELOG.md](CHANGELOG.md).
