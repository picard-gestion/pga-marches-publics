# Marchés publics · PGA

Les relevés nationaux alimentent PGA Chantiers et PGA Bâtir. Les avis officiels et le dossier de consultation de l’acheteur restent les références à vérifier avant toute décision.

- [BOAMP · DILA](https://www.data.gouv.fr/datasets/api-boamp) — consultations dont la limite indexée est au plus tôt la veille UTC, avis sans date de remise indexée encore diffusés ou publiés dans les 60 derniers jours, et rectificatifs des 60 derniers jours. La fin de diffusion ne vaut jamais date limite de dépôt. Pour chaque lot, `typeEcheance: "candidature"` désigne la phase de sélection. `candidature` et `offre` conservent leurs dates distinctes si les deux sont renseignées. Une date sans heure ou fuseau exploitable reste à vérifier. Les avis initiaux liés et les reports documentés sont recherchés séparément. La propriété `clos` écarte les correctifs de résultats et les anciennes diffusions terminées sans échéance exploitable. [Relevé JSON](https://raw.githubusercontent.com/picard-gestion/pga-marches-publics/main/donnees/boamp.json)
- [APProch · Direction des achats de l’État](https://data.economie.gouv.fr/explore/dataset/projets-dachats-publics/) — publication prévisionnelle ou remise cible à partir de la veille UTC. Le champ `cible` est indicatif et ne remplace jamais une échéance officielle. Le champ `placeId`, quand il est disponible, désigne une consultation PLACE. Une prévision ne garantit pas une consultation ouverte. [Relevé JSON](https://raw.githubusercontent.com/picard-gestion/pga-marches-publics/main/donnees/approch.json)

Données publiques réutilisées sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2017/04/ETALAB-Licence-Ouverte-v2.0.pdf). Chaque fichier indique le producteur, la source et la date du relevé. Les champs sont sélectionnés et normalisés. Les coordonnées directes détectées dans le texte sont masquées.

## Lecture

Quatre démarrages quotidiens sont demandés à GitHub Actions à 00 h 17, 06 h 17, 12 h 17 et 18 h 17, heure de La Réunion. Les horaires peuvent varier. Relancer manuellement depuis Actions si nécessaire. Le dernier relevé complet reste disponible en cas d’échec.

Le champ `stamp` est l’heure de démarrage en millisecondes Unix. Les deux fichiers d’une même collecte portent ce même nombre. Le champ `total` représente les publications de la requête nationale, `count` inclut les fiches liées et `unlinked` compte les références initiales non retrouvées. La liste `rows` contient les avis ou projets avec identifiant, source officielle, dates et lots disponibles. Vérifier le lieu, les visites, les montants, la version et les échéances sur la source. Une recherche peut manquer une publication non indexée, une ancienne consultation sans date ou un report disponible uniquement sur le profil d’acheteur.

Exécution avec Node.js 22 et `node collecter.cjs`. Aucun compte d’entreprise ni critère privé n’est utilisé.
