# Gestion de Territoires (TMS)

## Description
L'application permet d'attribuer, suivre et organiser la distribution de territoires composés de pâtés de maisons, de barres d'immeubles ou de certains numéros de rue. Elle assure la traçabilité des statuts et des attributions, avec authentification et gestion des utilisateurs.

## Fonctionnalités principales
- Gestion des territoires avec quatre statuts : **disponible, attribué, en attente, en retard**.
- Attribution d'un territoire à une personne (échéance à 4 mois), retour, prolongation et annulation.
- Passage automatique en retard et remise à disposition des territoires en attente (tâches de nuit).
- Rappels WhatsApp (via WAHA) pour les territoires en retard. Une personne rappelée peut l'être à nouveau si le territoire est toujours en retard après un délai (14 jours par défaut, Paramètres > Réglages > Relances) ; une prolongation repart de zéro.
- Récapitulatif hebdomadaire par e-mail des territoires en retard (lundi 8 h) : personne, échéance, durée du retard et dernière relance. Destinataires dans Paramètres > Autres paramètres, avec un bouton d'envoi immédiat pour tester.
- Espace « mes territoires » : chaque personne reçoit un lien personnel (`/m/<jeton>`) pour consulter ses territoires en cours (carte, adresses à ne pas visiter) et les rendre elle-même. Envoi par WhatsApp, automatique à l'attribution si activé ; gestion (renvoi, régénération, révocation, expiration) dans Paramètres > Accès numériques et sur la fiche de chaque personne. Coexiste avec les cartes papier.
- Campagnes, statistiques, historique quotidien des statuts.
- Impression des cartes de territoires (Territoire > Impression des cartes) : on choisit les territoires (recherche, ville) et leurs cartes s'impriment par 4 sur des feuilles A4 en paysage, à découper en quarts. Les marges blanches des cartes numérisées sont retirées.
- Carte physique d'un territoire (fiche du territoire > Carte du territoire > « Générer la carte », ADMIN et SUPERVISEUR) : l'application remplit le formulaire « Carte de territoire » (S-12-F) avec la ville après « Lieu », le nom du territoire après « Territ. n° » et, au milieu, le plan IGN du quartier où les pâtés à travailler ressortent en vert, cernés de vert foncé : ils ressortent aussi imprimés en noir et blanc. Le plan est dessiné par le navigateur (MapLibre, `territoire-front/lib/ign-plan.ts`) depuis les tuiles vectorielles du Plan IGN, sur l'emprise que donne le back (`GET /api/territoires/{id}/carte-physique/emprise`), puis envoyé au back qui compose la carte (`POST …/carte-physique/apercu` pour l'aperçu, `POST …/carte-physique` pour l'enregistrer). Des cases choisissent les thèmes du plan (cf. « Fond des cartes » ci-dessous) ; elles partent du choix réglé pour la carte physique. Trois cadrages selon les rues à montrer autour : serré, normal et large, avec au moins 330 m, 660 m et 1,3 km de large au sol, pour qu'un petit territoire (une barre d'immeubles) montre les noms des rues voisines ; le plan ne dépasse pas 1,3 km tant que le territoire y tient, le Plan IGN n'écrivant plus les noms de rue au-delà. Si le plan IGN ne se charge pas en entier, la fenêtre propose de réessayer ; la pastille « Numéros à ne pas faire : voir au dos » s'ajoute quand le territoire a des adresses à ne pas visiter. La carte se télécharge en PNG ou remplace la carte du territoire, celle qu'imprime la page Impression des cartes ; la carte remplacée n'est pas perdue (cf. Cartes précédentes). Le fond du formulaire est `territoire-back/src/main/resources/cards/fond-carte-territoire.png` (calque « Fond » du modèle GIMP, 875 × 616 px), les positions des champs et du plan sont dans `TerritoryCardService`.
- Cartes précédentes (fiche du territoire > Carte du territoire, ADMIN et SUPERVISEUR) : chaque carte remplacée, par une carte physique générée ou une carte importée, est gardée (table `territory_map_version`). On peut la revoir et la remettre ; la carte actuelle rejoint alors à son tour les cartes précédentes.
- Fond des cartes : toutes les cartes (Territoires, fiche d'un territoire, campagnes, tableau de bord, lien personnel) ont pour fond le Plan IGN vectoriel, dessiné par MapLibre sous les couches Leaflet (`territoire-front/components/map/ign-base-layer.tsx`) ; sans WebGL ou si le plan IGN ne répond pas, elles gardent le fond OpenStreetMap. Paramètres > Cartes (ADMIN et SUPERVISEUR) règle, carte par carte, les thèmes montrés en plus des rues, de leurs noms, de l'eau et des voies ferrées : noms de lieux et repères, bâtiments publics et commerciaux, maisons, végétation et parcs, zones (écoles, parkings, activités), limites de commune et clôtures, relief, cadastre, numéros de rue. Par défaut, tout sauf le relief et le cadastre à l'écran, et seulement les repères sur la carte physique. Le réglage est gardé en JSON dans `setting.map_themes` (null = valeurs par défaut) ; la page du lien personnel reçoit ses thèmes avec ses données.
- Étiquettes d'attribution : une Brother P-touch Cube (PT-P300BT, PT-P710BT) reliée en Bluetooth imprime à chaque attribution une étiquette « Prénom N. / À rendre le JJ/MM/AAAA », à coller sur la carte. Elle se règle par appareil, cf. [Imprimante d'étiquettes](#imprimante-détiquettes-brother-p-touch) ; la fiche d'un territoire permet de réimprimer l'étiquette de l'attribution en cours. Sur iPhone, l'app TMS (`territoire-ios`) imprime directement sur la PT-P710BT ; dans Safari, l'étiquette est un fichier `.lbx` à ouvrir dans l'application Brother P-touch Design&Print 2.
- Territoires perdus : un territoire dont la carte papier a disparu se signale « perdu » depuis ses actions (liste ou fiche), quel que soit son statut. La page d'impression les propose à la réimpression ; une fois les cartes imprimées, on les retire des perdus (ADMIN, SUPERVISEUR, GESTIONNAIRE).
- Export / import Excel, export PNG de la carte de tous les territoires, adresses à ne pas visiter.
- Journal des actions (ADMIN, SUPERVISEUR) : qui a attribué, rendu, prolongé, annulé, modifié un territoire, une personne ou un compte, et quand (table `audit_event`). Il s'affiche sur la fiche de chaque territoire et de chaque personne, et dans Paramètres > Données > Journal, avec une recherche. Un retour fait depuis un lien personnel y figure comme « Lien personnel » ; le nom d'une personne anonymisée en disparaît aussi.
- Archivage plutôt que suppression : un territoire ou une personne qui a un historique d'attributions ne se supprime pas, il s'archive (fiche du territoire > « Archiver », fiche de la personne > « Marquer comme partie »). Il disparaît des listes, des cartes, des statistiques et des choix d'attribution ; son historique reste (registre S-13 des années où il a servi, historique des personnes). Paramètres > Données > Archives les restaure, et l'administrateur peut y anonymiser une personne partie (nom remplacé, coordonnées, lien et commentaires effacés, irréversible).
- Rôles et droits d'accès :
  - **ADMIN** : accès total.
  - **SUPERVISEUR** : modification des territoires et des personnes, attribution et retour.
  - **GESTIONNAIRE** : attribution et retour de territoires.
  - **UTILISATEUR** : consultation uniquement.

## Architecture
| Dossier | Contenu |
| --- | --- |
| `territoire-back` | API REST Spring Boot 4 (Java 25), Spring Security + JWT, PostgreSQL/PostGIS, Hibernate, Flyway |
| `territoire-front` | Next.js 16 / React 19, TypeScript, Tailwind CSS, shadcn/ui, Redux Toolkit |
| `territoire-ios` | App iPhone TMS (SwiftUI, WebKit, External Accessory) : le site dans une vue web et l'impression des étiquettes sur la PT-P710BT, cf. [son README](territoire-ios/README.md) |
| `config` | Configuration de l'observabilité (OpenTelemetry, Prometheus, Loki, Tempo, Grafana) et image de sauvegarde de la base (`config/backup`) |
| `docker-compose.yml` | Déploiement complet (base, sauvegarde, API, front, observabilité). WAHA est hébergé à part (`waha.baseUrl`) |
| `docker-compose-mini.yml` | Environnement local : base PostGIS et observabilité, sans l'application |

### Base de données
Le schéma est géré par Flyway (`territoire-back/src/main/resources/db/migration`) : `V2__schema_complet.sql` décrit le schéma de production, et chaque changement (nouvelle colonne, nouvelle table, renommage...) ajoute une migration `V3__description.sql`, `V4__...`. Hibernate ne modifie plus la base : il vérifie au démarrage que chaque entité correspond aux tables (`ddl-auto=validate`) et l'application refuse de démarrer sinon.

Une entité modifiée sans migration est détectée en CI par `FlywayValidateIntegrationTest`, qui démarre l'application sur une copie du schéma de production (`src/test/resources/db/schema-production.sql`) dans un conteneur PostGIS. `FlywaySchemaIntegrationTest` vérifie que les migrations ne changent rien à ce schéma et le recréent à l'identique sur une base vide.

## Développement local
Prérequis : Docker, Java 25, Node.js 24 avec npm 11 (`nvm use` dans `territoire-front` lit `.nvmrc` ; avec npm 10, `npm ci` refuse le lockfile).

```bash
# Base PostGIS locale (utilisateur admin / base territoire)
docker compose up -d postgis
```

Backend (profil `local`, cookies sans HTTPS) :
```bash
cd territoire-back
./mvnw spring-boot:run -Dspring-boot.run.profiles=local
```
Variables attendues : `JWT_SECRET_KEY` (clé base64), `WAHA_API_KEY_PLAIN_TEXT`, et en option `ACCESS_LINK_SECRET` (clé des liens personnels, sinon dérivée de `JWT_SECRET_KEY`) et `INTEGRATIONS_API_KEY` (tuile Homepage, cf. [Intégrations](#intégrations-tuile-homepage)).

Frontend (port 40000) :
```bash
cd territoire-front
npm ci
npm run dev
```
Les appels `/api` du front sont redirigés vers le back local `http://localhost:8080` (autre adresse : `API_URL` dans `.env.local`). En production, nginx envoie `/api/` directement au back.

Tests :
```bash
cd territoire-back && ./mvnw test
cd territoire-front && npm test
```
La CI vérifie aussi des seuils de couverture : `./mvnw verify` (JaCoCo, 90 % des lignes et 70 % des branches, cf. `pom.xml`) et `npm run test:coverage` (Vitest, cf. `vitest.config.mts`).

## Déploiement
La CI (`.github/workflows`) lance lint et tests. Sur master, le workflow `Build and Deploy` prend ensuite le relais :
- chaque image est taguée par le dernier commit qui a modifié son dossier (`territoire-back`, `territoire-front`) et n'est construite que si ce tag manque sur GitHub Container Registry : un changement jamais déployé (CI en échec, run remplacé par un plus récent) part avec le déploiement suivant ;
- un run dont le commit n'est plus le dernier de master ne déploie rien : les CI ne finissent pas forcément dans l'ordre des merges ;
- sur le VPS, `deploy/deploy.sh` met en place `docker-compose.yml` et `config/`, fait pointer `latest` sur les images à déployer et lance `docker compose up -d` : seuls les services modifiés sont recréés, PostGIS reste en place. Il attend ensuite que le back et le front soient en bonne santé ; sinon il remet les images précédentes et le workflow échoue.

`latest` désigne donc la version en production, sur le VPS comme sur GHCR. Lancé à la main depuis l'onglet Actions, le workflow redéploie la dernière version de master (case `rebuild` : reconstruire les images, par exemple pour les correctifs des images de base). Pour revenir à une version précise depuis le VPS (`~/territoire`) :
```bash
docker pull ghcr.io/cteillet/territoire-back:<commit>
docker tag ghcr.io/cteillet/territoire-back:<commit> ghcr.io/cteillet/territoire-back:latest
docker compose up -d territoire-back
```

Les secrets (`POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, …) sont fournis par l'environnement du VPS.

Le workflow `Trivy` analyse les images du back, du front et de la sauvegarde à chaque modification et chaque lundi. Il échoue sur une faille critique corrigeable ; les failles hautes et critiques apparaissent dans l'onglet Security > Code scanning du dépôt.

### Connexion SSH du déploiement
Le workflow se connecte au VPS avec une clé SSH dédiée (secret `VPS_SSH_KEY`) et vérifie l'empreinte de la clé du serveur (`VPS_SSH_FINGERPRINT`) : un serveur qui se ferait passer pour le VPS est refusé. Le mot de passe (`VPS_SSH_PASSWORD`) ne sert plus que pendant la mise en place.

**Mise en place (une fois)**
1. Sur ton poste, créer la clé (sans phrase de passe : la CI ne peut pas la saisir) :
   ```bash
   ssh-keygen -t ed25519 -C "github-actions-territoire" -N "" -f territoire-deploy
   ```
2. Sur le VPS, avec l'utilisateur du déploiement (`VPS_SSH_ID`), autoriser la clé publique et relever l'empreinte de la clé que le serveur présente à la CI (ECDSA, sinon RSA, sinon Ed25519 : l'ordre de préférence du client SSH de la CI) :
   ```bash
   mkdir -p ~/.ssh && chmod 700 ~/.ssh
   echo "<contenu de territoire-deploy.pub>" >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys
   for type in ecdsa rsa ed25519; do
     f=/etc/ssh/ssh_host_${type}_key.pub
     [ -f "$f" ] && { ssh-keygen -l -f "$f" | cut -d ' ' -f 2; break; }
   done   # SHA256:…
   ```
3. Dans GitHub (Settings > Secrets and variables > Actions) : `VPS_SSH_KEY` = contenu complet de `territoire-deploy` (clé privée, de `-----BEGIN` à `-----END`), `VPS_SSH_FINGERPRINT` = l'empreinte `SHA256:…`. Ranger la clé privée dans le gestionnaire de mots de passe, puis la supprimer du poste.
4. Supprimer le secret `VPS_SSH_PASSWORD` (tant qu'il existe, la CI essaie d'abord le mot de passe), puis lancer le workflow `Build and Deploy` à la main (onglet Actions) : il se connecte par la clé seule. En cas d'échec (« host key fingerprint mismatch » : mauvaise empreinte ; « unable to authenticate » : clé publique absente de `authorized_keys`), recréer le secret le temps de corriger.
5. Facultatif, une fois que **ta propre connexion** au VPS (terminal, tunnel IntelliJ) passe aussi par une clé : refuser les mots de passe sur le VPS (`PasswordAuthentication no` dans `/etc/ssh/sshd_config.d/50-cle-seule.conf`, puis `sudo systemctl reload ssh`). Garder une session ouverte pendant le test : une erreur ici bloque l'accès au VPS.

### E-mails (récapitulatif des retards)
Le back envoie chaque lundi à 8 h (heure de Paris) la liste des territoires en retard. Sans serveur SMTP, rien n'est envoyé et Paramètres > Autres paramètres le signale.

**Mise en place avec Gmail (une fois)**
1. Sur le compte Google expéditeur, activer la validation en deux étapes puis créer un mot de passe d'application sur [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) (nom : `territoire`). Le ranger dans le gestionnaire de mots de passe.
2. Ajouter dans l'environnement du VPS, à côté des autres secrets :
   ```bash
   MAIL_HOST=smtp.gmail.com
   MAIL_PORT=587
   MAIL_USERNAME=adresse@gmail.com
   MAIL_PASSWORD=abcdefghijklmnop   # mot de passe d'application, sans espaces
   MAIL_FROM=                        # facultatif, par défaut MAIL_USERNAME
   ```
3. Après le déploiement (`docker compose up -d territoire-back`), dans Paramètres > Autres paramètres : saisir les destinataires, « Enregistrer », puis « Envoyer maintenant » pour vérifier la réception.

Tout autre serveur SMTP en STARTTLS sur le port 587 convient (Brevo, OVH…). L'horaire est réglé par `territoire.late-report.cron` dans `application.properties` (format cron Spring, `0 0 8 * * MON`).

### Surveillance (WhatsApp et traitements de nuit)
**Envois WhatsApp.** Chaque message (attribution, lien personnel, rappel, demande, test) est suivi. Quand un envoi échoue (session WAHA déconnectée, clé refusée...) :
- un bandeau rouge l'annonce en haut de toutes les pages pour ADMIN, SUPERVISEUR et GESTIONNAIRE, avec le motif renvoyé par WAHA, jusqu'au prochain envoi réussi ;
- les destinataires du récapitulatif des retards (Paramètres > Autres paramètres) reçoivent un e-mail, puis un second quand les envois reprennent (un seul par changement d'état) ;
- un message d'attribution en échec apparaît dans Paramètres > Accès numériques et sur la fiche de la personne (« Échec le … »), pour le renvoyer.

Après avoir reconnecté WAHA, Paramètres > Données > Outils avancés > Test WhatsApp vérifie l'envoi et fait disparaître le bandeau.

**Traitements de nuit.** Comme la sauvegarde, les traitements de nuit (retards, territoires en attente, historique) peuvent prévenir [healthchecks.io](https://healthchecks.io) : un signal chaque nuit, ou un signal d'échec si une étape a échoué. Sans signal (back arrêté, VPS éteint), healthchecks.io envoie un e-mail.
1. Créer un check (période 1 jour, délai de grâce 1 h).
2. Ajouter son adresse dans l'environnement du VPS, à côté des autres secrets : `NIGHTLY_JOBS_HEALTHCHECK_URL=https://hc-ping.com/<uuid>`.
3. `docker compose up -d territoire-back`. Le premier signal arrive la nuit suivante (vers 0 h 05).

### Intégrations (tuile Homepage)
`GET /api/integrations/resume` renvoie le nombre de territoires par statut, sans aucune donnée personnelle :
```json
{"late": 7, "assigned": 42, "available": 18, "pending": 3, "total": 70}
```
Il s'authentifie par une clé dédiée dans l'en-tête `X-API-Key`, qui n'ouvre aucun autre endpoint. Sans clé configurée, il répond 401.

1. Générer une clé (32 caractères minimum) et l'ajouter dans l'environnement du VPS, à côté des autres secrets :
   ```bash
   INTEGRATIONS_API_KEY=$(openssl rand -hex 32)
   ```
2. Après le déploiement (`docker compose up -d territoire-back`), vérifier :
   ```bash
   curl -s -H "X-API-Key: $INTEGRATIONS_API_KEY" https://tms.cteillet.fr/api/integrations/resume
   ```
3. Côté [Homepage](https://gethomepage.dev), la clé va dans une variable `HOMEPAGE_VAR_TMS_KEY` et le widget `customapi` affiche les compteurs :
   ```yaml
   widget:
     type: customapi
     url: https://tms.cteillet.fr/api/integrations/resume
     headers:
       X-API-Key: "{{HOMEPAGE_VAR_TMS_KEY}}"
     mappings:
       - field: late
         label: En retard
       - field: assigned
         label: Attribués
       - field: available
         label: Disponibles
       - field: pending
         label: En attente
   ```

### Imprimante d'étiquettes (Brother P-touch)
Le navigateur pilote directement l'imprimante en Bluetooth (API Web Serial) : rien à installer, ni sur le VPS ni sur l'appareil. C'est l'appareil qui fait l'attribution qui imprime. Il faut Chrome ou Edge sur ordinateur, ou Chrome sur Android : sur une tablette Samsung, pas Samsung Internet, qui annonce Web Serial sans ouvrir la fenêtre de choix et où TMS dit d'emblée d'utiliser Chrome (TMS installé sur l'écran d'accueil s'ouvre avec le navigateur qui l'a installé). Si la fenêtre de choix de l'imprimante ne s'ouvre pas, TMS l'indique avec les points à vérifier. Les iPhone et iPad n'ont pas Web Serial : sur iPhone, l'app TMS imprime elle-même ; dans Safari, TMS prépare un fichier d'étiquette que l'application Brother imprime (voir plus bas).

**Mise en place (sur chaque appareil)**
1. Appairer la P-touch dans les réglages Bluetooth de l'appareil (sous Windows : Paramètres > Bluetooth et appareils > Ajouter un appareil), même si elle est déjà branchée en USB pour P-touch Editor : en USB, Windows la voit comme une imprimante, pas comme un port série, et le navigateur ne la propose pas.
2. Dans TMS, Paramètres > Autres paramètres > Imprimante d'étiquettes : « Choisir l'imprimante », puis la sélectionner dans la fenêtre du navigateur.
3. « Imprimer une étiquette de test ». La case « Imprimer l'étiquette à chaque attribution faite depuis cet appareil » est cochée d'office ; la décocher pour n'imprimer qu'à la demande (fiche du territoire).

L'étiquette s'adapte à la largeur du ruban en place (testée pour 12 mm). Le PT-P710BT coupe l'étiquette ; sur le PT-P300BT, on la coupe avec le levier. Si l'imprimante est éteinte ou hors de portée, l'attribution est quand même enregistrée et un message propose de réessayer.

**Sur iPhone avec l'app TMS**

L'app TMS (`territoire-ios`) affiche le site dans une vue web et imprime sur la PT-P710BT appairée en Bluetooth, sans Safari ni autre app : elle s'installe depuis TestFlight, où la CI l'envoie depuis master (compte Apple Developer), ou depuis Windows avec Sideloadly et un compte Apple gratuit (signature à renouveler tous les 7 jours), cf. [territoire-ios/README.md](territoire-ios/README.md). Après une attribution, une carte « Étiquette prête à imprimer » propose « Imprimer », ou l'étiquette part d'elle-même si « Imprimer l'étiquette à chaque attribution faite depuis cet appareil » est cochée dans Paramètres > Autres paramètres > Imprimante d'étiquettes. TMS affiche le résultat ; en cas d'échec, « Imprimante » ouvre l'écran de l'app (appairage, connexion, diagnostic). Le front se déploie avant l'app : il ne fait que détecter l'app et ne change rien dans Safari.

**Dans Safari sur iPhone et iPad (fichier LBX)**

Après chaque attribution (classique ou depuis une demande), TMS génère dans le navigateur un fichier `.lbx` (format de P-touch Editor) et affiche une carte « Étiquette prête », qui reste à l'écran jusqu'à ce qu'on la ferme. Le bouton « Télécharger » enregistre le fichier dans Fichiers > Téléchargements ; « Partager », s'il apparaît, ouvre directement les options de partage. On ouvre le fichier, on choisit Design&Print 2 dans les options de partage, puis on touche « Imprimer » dans l'application : c'est elle qui imprime, TMS ne fait que préparer le fichier. La fiche du territoire (bouton « Télécharger l'étiquette ») redonne le fichier de l'attribution en cours, avec son échéance actuelle. Ni le choix d'une imprimante ni l'impression automatique ne s'appliquent dans Safari.

Le fichier est prévu pour un PT-P710BT et un ruban de 12 mm : deux objets texte (prénom et initiale en gras, échéance dessous), centrés, en Arial ; longueur adaptée au texte, nom écrit plus petit au-delà de 70 mm. Sa structure reprend un fichier enregistré par P-touch Editor (cf. `territoire-front/lib/lbx.ts`). Les tests automatisés vérifient l'archive, le XML et les textes, mais seule l'application Brother confirme la compatibilité : à revalider sur l'iPhone après toute modification de `lib/lbx.ts`.

Validation sur iPhone (Safari, puis TMS installé sur l'écran d'accueil) :
1. Installer P-touch Design&Print 2 depuis l'App Store, y appairer le PT-P710BT et vérifier qu'un ruban de 12 mm est en place.
2. Dans TMS, Paramètres > Autres paramètres > Imprimante d'étiquettes : « Télécharger une étiquette de test », puis ouvrir le fichier (Fichiers > Téléchargements) et choisir Design&Print 2. Vérifier l'aperçu : deux lignes centrées, accents corrects, rien de coupé ; puis « Imprimer ».
3. Attribuer un territoire : la carte « Étiquette prête » doit apparaître et rester après la fermeture du dialogue. Tester « Télécharger », puis « Partager » s'il est proposé (annuler le partage ne doit rien casser).
4. Même chose depuis une demande de territoire, puis depuis la fiche du territoire après avoir modifié l'échéance (la nouvelle date doit figurer sur l'étiquette).
5. Essayer un prénom long ou accentué (fiche d'une personne de test) pour vérifier la réduction du texte.

### Estimation des logements
Les données de référence des bâtiments viennent de la [BDNB](https://www.bdnb.io/download/) (CSTB, Licence Ouverte 2.0), fichier CSV du département. Elles se chargent par une commande, dans un processus à part de l'API : rien n'est téléchargé et aucun fichier n'est accepté depuis le navigateur.

Une fois des données activées, la page Territoires et la fiche d'un territoire montrent son nombre de logements ; « Contrôle des logements » (administrateurs et superviseurs) liste les bâtiments comptés nulle part et pourquoi. Le calcul se fait à la demande, en Lambert-93, sur l'union des pâtés :
- un bâtiment (groupe BDNB) est compté en entier dans un territoire s'il ne touche que lui et s'y trouve à 95 % au moins ; un simple contact sans surface commune ne compte pas ;
- à cheval sur plusieurs territoires, il est « à répartir » et n'est compté dans aucun ; sous le seuil, c'est un débord à vérifier ;
- hors de tout territoire, il est signalé jusqu'à 25 m ; au-delà, il se consulte avec le filtre de la page de contrôle ;
- zéro, inconnu, partiel (« ≥ 65 ») et à répartir sont toujours distingués ;
- les territoires des villes marquées « Zone d'activités » (Paramètres > Villes, à cocher pour « Commerces ») sont hors de l'estimation ; les logements qui s'y trouvent sont listés à part.

Le seuil, la distance et l'affichage se règlent dans Paramètres > Réglages.

Une correction manuelle (administrateurs et superviseurs) passe avant ce calcul : corriger le total d'un bâtiment, répartir ses logements entre des territoires (même en partie, le reste demeurant « à attribuer ») ou l'exclure. Elle demande un motif et figure dans le journal des actions ; remplacée ou retirée, elle reste dans l'historique. Elle ne dépend d'aucun import :
- bâtiment inchangé : elle s'applique telle quelle ;
- total, emprise, territoires ou source de la répartition changés : elle s'applique toujours, et apparaît « à revoir » ;
- bâtiment absent des nouvelles données : elle est gardée sans effet, avec les bâtiments ressemblants auxquels la rattacher ;
- territoire archivé, supprimé ou devenu zone d'activités : sa part revient dans le reste.

Une répartition proposée par l'application n'est jamais comptée avant d'avoir été validée. Elle vient du tracé, ou de sources facultatives chargées en plus de la BDNB :
- **IGN** (BD TOPO) : logements de chaque construction du bâtiment ;
- **Arcep** (Ma connexion internet) : locaux de chaque adresse, logements et professionnels confondus ;
- **Enedis** : compteurs résidentiels de chaque adresse, à partir de dix. Un indice, jamais une proposition. Aucune consommation n'est gardée.

Une source ne donne une proposition que si son total est exactement celui du bâtiment, si chaque construction ou adresse habitée est dans un seul territoire et propre à ce bâtiment, si rien n'y manque et si aucune autre source ne la contredit : elle la contredit en situant des logements là où la proposition n'en met pas, ou en y dépassant sa part de plus de 5 % (et d'au moins deux logements). Sinon, c'est une hypothèse, montrée avec les conditions remplies et ce qui la bloque ; elle peut être partielle, le reste demeurant à répartir. Une construction sous le seuil qui ne touche qu'un territoire y est située à titre d'hypothèse seulement, sans pouvoir contredire une autre source. Rien n'est partagé selon les surfaces. Les adresses se rapprochent par leur clé officielle, sinon par un libellé unique dans la commune (« 36 B » n'est pas « 36 »).

Tout se fait sur la fiche du bâtiment, ouverte depuis « Contrôle des logements » : carte, comparaison des sources, détail par construction et par adresse (avec les années d'Enedis), propositions, saisie et historique. La liste se filtre : avec proposition, avec hypothèse, avec contradiction, sans données complémentaires, correction à revoir. D'une fiche, on passe au bâtiment suivant de la liste filtrée ; au retour, elle reprend au même endroit. Les corrections à revoir ou à rattacher y ont leur onglet.

« Contrôle des logements » s'affiche aussi en carte : territoires, pâtés et, à partir du zoom 14, chaque bâtiment coloré selon son état (compté, corrigé, proposition, à répartir, contradiction, à revoir, inconnu, sans logement, hors territoire), avec sa fiabilité. La légende cache ou montre chaque état et chaque couche ; le fond est le plan IGN ou ses photographies aériennes. Il faut WebGL ; à défaut, la liste suffit. PostGIS calcule les tuiles à la demande (`/api/logements/carte/tuiles`, réservées aux administrateurs et superviseurs) ; le navigateur les garde tant que l'estimation ne change pas. Elles séparent les bâtiments (`batiments`) de leurs constructions physiques (`constructions`, au zoom 16), avec leur hauteur : `hauteur` de la BDNB, en mètres, et `fictive_height` quand elle est mise par défaut, faute de mesure.

« Relief » incline la carte et donne à chaque construction sa hauteur, sans exagération, à partir du zoom 16. Une hauteur supposée est rayée ; une hauteur inconnue laisse le bâtiment à plat. Le relief aide à se repérer : aucun nombre de logements n'en dépend. La fiche d'un bâtiment a la même vue : toucher une construction y donne sa hauteur, ses adresses, ses logements d'après l'IGN et son territoire.

La vue « Bilan » de la même page dit où sont les logements des communes chargées, globalement ou par commune, et si les territoires sont de taille comparable. Chaque chiffre et chaque graphique ouvre ses bâtiments ou ses territoires ; les filtres sont dans l'adresse.

- Les totaux partent des bâtiments, chacun compté une fois : attribués, à répartir, débords, zones d'activités, hors territoire et exclus font exactement le total de référence. Additionner les territoires répéterait les bâtiments partagés. Un logement compte dans la commune de son bâtiment, qui prend le nom de la ville dont les territoires y touchent le plus de bâtiments.
- Mode strict : territoires complets. Mode élargi : aussi ceux à qui il ne manque que des nombres inconnus ; leur total est un minimum (« ≥ »).
- Catégories, en part de la référence (médiane de la commune, médiane de la commune et du type, ou objectif) : très petit sous 50 %, petit sous 80 %, équilibré jusqu'à 120 %, grand jusqu'à 150 %, très grand au-delà. Un territoire incomplet sous 80 % est « à confirmer », jamais jugé petit. Une médiane demande cinq territoires ; à défaut, celle du type laisse place à celle de la commune, puis le territoire n'est pas classé.
- Les seuils et l'objectif se règlent dans Paramètres > Réglages (migration V16) ; un objectif essayé dans le bilan ne change pas ce réglage.
- Carte des écarts : du bleu (plus petit que la référence) au rouge (plus grand), hachures quand le nombre est un minimum.
- Simulation : logements des territoires actuels (attribués, à répartir et débords), ou de toute la commune, divisés par l'objectif et arrondis au supérieur, commune par commune ; la fourchette va du plus grand au plus petit nombre encore équilibré. Aucun territoire n'est modifié.
- Export Excel (`POST /api/logements/bilan/export`) : synthèse, communes, territoires, simulation et bâtiments à traiter. Le classement vient de l'écran, les logements du serveur ; la simulation est en formules, l'objectif s'y change.

Sur cette carte, « À traiter » estompe ce qui ne demande rien, et « Précédent » / « Suivant » parcourent en recentrant les bâtiments à traiter que laissent voir le filtre, la légende et le territoire mis en évidence ; un bâtiment partagé n'y passe qu'une fois. Au retour d'une fiche, la carte se rouvre au même endroit, avec les mêmes réglages (gardés dans l'onglet du navigateur). Les fiches d'un bâtiment et d'un territoire ont un lien « Voir sur la carte » (administrateurs et superviseurs). Une correction donne une nouvelle version de l'estimation, donc d'autres adresses de tuiles : aucune tuile gardée ne la masque. Une carte restée ouverte se met à jour quand on y revient.

Pendant le dessin d'un pâté (administrateurs et superviseurs), l'effet sur ce nombre s'affiche dès trois points, sans rien enregistrer : total avant et après, bâtiments concernés colorés sur la carte, territoires voisins touchés, médiane des autres territoires de la ville à l'estimation complète. Le pâté fermé reste modifiable jusqu'à « Enregistrer le pâté » ; une suppression montre le même aperçu avant sa confirmation. Sans données de logements, le dessin marche de la même façon, sans aperçu. Un tracé vide ou qui se croise est refusé.

Une ligne inexploitable est mise de côté avec son motif (`housing_import_reject`). Un fichier tronqué, sans une colonne attendue, avec une clé en double ou sans l'une des communes demandées est refusé en entier, sans rien laisser en base. Un nombre de logements absent reste inconnu : il n'est jamais remplacé par zéro.

Dans Paramètres > Données > Données des logements, un administrateur met à jour une source depuis son navigateur : envoi du fichier (pause et reprise possibles, page à laisser ouverte), choix du millésime et des communes, comparaison avec les données utilisées, puis activation à la main. L'historique permet de revenir à la version précédente et de supprimer les anciens imports. La commande plus bas fait la même chose sur le serveur.

Pour l'IGN, l'Arcep et Enedis, « Télécharger » évite l'envoi : TMS va chercher la source pour les communes de la BDNB active, remplit le millésime et la charge ; l'activation reste manuelle. Le serveur doit pouvoir joindre `data.geopf.fr`, `data.arcep.fr` (qui renvoie vers `arcep.s3.*.cloud.ovh.net`) et `opendata.enedis.fr` ; ces adresses sont fixées dans `HousingSourceClient`. L'écran signale un trimestre de l'Arcep ou une année d'Enedis plus récents que ceux chargés, vérifiés une fois par jour au plus. L'IGN change en continu et n'a pas de version : son millésime est le mois du téléchargement. L'Arcep publie un fichier par département : si les communes en couvrent plusieurs, l'envoi se fait à la main.

Côté serveur (`/api/logements/donnees`) :
- Le fichier arrive en morceaux de 8 Mo au plus (`PUT …/envois/{id}/contenu?position=`) : il reprend après une coupure, et la limite de taille de nginx ne vaut que pour un morceau. Un seul envoi à la fois, 1 Go au plus, suivi dans `housing_upload` (migration V17).
- Il est gardé dans le dossier temporaire du conteneur (`territoire.housing.upload-directory`), puis effacé une fois chargé, abandonné ou resté un jour sans suite. Une nouvelle version de TMS remplace le conteneur : un envoi en cours est alors à refaire.
- Le chargement tourne dans son propre processus (`logements charger`, 256 Mo : `territoire.housing.load-memory`) et n'active rien. Interrompu par un redémarrage, il ne laisse rien en base.
- Avant d'activer, `GET …/imports/{id}` compare avec l'import actif : bâtiments et logements par commune, lignes mises de côté, commune disparue, baisse de plus de 10 % et corrections manuelles sans bâtiment.

Sur le VPS, dans le dossier de `docker-compose.yml`, l'archive étant dans `./logements` et lisible par tous (`chmod a+r`, le conteneur ne tourne pas en root) :

```bash
logements() { docker compose run --rm --no-deps -v "$PWD/logements:/logements:ro" territoire-back java -Xmx512m -jar /app/app.jar logements "$@"; }

# 1. Lire et contrôler sans rien écrire. Codes INSEE des communes (pas les codes postaux), limitrophes comprises
logements simuler --fichier=/logements/open_data_millesime_2026-02-b_dep91_csv.zip --millesime=2026-02.b --communes=91326

# 2. Charger (mêmes options), puis activer l'import avec l'identifiant affiché
logements charger --fichier=/logements/open_data_millesime_2026-02-b_dep91_csv.zip --millesime=2026-02.b --communes=91326
logements activer --import=<identifiant>

logements lister   # * = import actif
logements retour   # réactive la version précédente
logements purger   # supprime ce qui ne sert ni à la version active ni à la précédente
```

Les autres sources se chargent de la même façon, chacune avec son `--source`, puis s'activent une par une ; la BDNB reste en place. Les fichiers se récupèrent à la main, dans `./logements` :

```bash
communes=91326

# Arcep : tout le département, chaque trimestre
curl -fL -o logements/base_imb_91.csv.gz https://data.arcep.fr/fixe/maconnexioninternet/base_imb/last/departement/base_imb_91.csv.gz
logements charger --source=arcep --fichier=/logements/base_imb_91.csv.gz --millesime=2026-T3 --communes=$communes

# Enedis : une réponse de 10 000 lignes au plus ; au-delà, demander moins de communes ou ajouter &annee_eq=2025
curl -fL -o logements/enedis.json "https://opendata.enedis.fr/data-fair/api/v1/datasets/consommation-annuelle-residentielle-par-adresse/lines?code_commune_in=$communes&size=10000&select=annee,adresse,nombre_de_logements,code_commune"
logements charger --source=enedis --fichier=/logements/enedis.json --millesime=2025 --communes=$communes

# IGN : pages de 5 000 bâtiments à la suite dans un seul fichier, sur l'emprise affichée au chargement de la BDNB
emprise=<emprise pour l'IGN>
ign="https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SORTBY=cleabs&PROPERTYNAME=cleabs,nombre_de_logements,appariement_fichiers_fonciers&BBOX=$emprise,EPSG:2154"
total=$(curl -fsS "$ign&COUNT=1" | grep -o '"numberMatched":[0-9]*' | cut -d: -f2)
for debut in $(seq 0 5000 $((total - 1))); do curl -fsS "$ign&COUNT=5000&STARTINDEX=$debut" || break; done > logements/ign.json
logements charger --source=ign --fichier=/logements/ign.json --millesime=2026-12 --communes=$communes
```

Un fichier incomplet est refusé. Paramètres > Réglages > « Sources des logements » montre le millésime actif de chaque source, sa date d'import, son nombre d'enregistrements et son état. Des données BDNB chargées avant la migration V14 n'ont pas le détail des constructions, ni leur hauteur avant la V15 : recharger le même fichier et l'activer.

En local, la même commande passe par le jar : `java -jar target/territoire-back-0.0.1-SNAPSHOT.jar logements lister`, avec `SPRING_PROFILES_ACTIVE=local`. Les tables sont celles des migrations V11, V14 et V15 (données) et V13 (corrections, jamais touchées par ces commandes), en Lambert-93 (métropole seulement) ; elles font partie des sauvegardes, d'où l'intérêt de ne charger que les communes utiles.

### Sauvegardes de la base
Le service `db-backup` (`config/backup`) fait chaque nuit à 02:00 UTC un `pg_dump`, le chiffre avec [age](https://age-encryption.org) et l'envoie avec [rclone](https://rclone.org) dans le dossier `territoire-backups` d'un Google Drive. Le VPS n'a que la clé publique : il ne peut pas relire ses propres sauvegardes, et Google ne voit que des fichiers chiffrés. Dans ce dossier :
- `daily/territoire_<date>.dump.age` : une par jour, gardées 7 jours (`BACKUP_RETENTION_DAYS`) ;
- `weekly/territoire_<année>-W<semaine>.dump.age` : la première de chaque semaine (à partir du lundi), gardée 35 jours (`BACKUP_WEEKLY_RETENTION_DAYS`) ;
- `monthly/territoire_<mois>.dump.age` : la première de chaque mois, gardée 365 jours (`BACKUP_MONTHLY_RETENTION_DAYS`).

Ces durées se règlent dans l'environnement du VPS (en jours, 0 = tout garder), puis `docker compose up -d db-backup`. Avec les images des cartes (`territory.territory_map`), chaque sauvegarde pèse environ 250 Mo : la rotation par défaut en garde 24 (7 + 5 + 12), soit environ 6 Go sur les 15 Go d'un compte Google gratuit. Elle supprime définitivement, sans passer par la corbeille du Drive : la corbeille compte dans le quota et y garderait chaque fichier 30 jours de plus. Tout autre stockage géré par rclone (S3, Backblaze B2, SFTP…) marche aussi : seuls `rclone config` et `BACKUP_REMOTE` changent.

Le test `Backup BDD` de la CI fait une sauvegarde puis une restauration complètes (procédure ci-dessous) à chaque modification de `config/backup` ou de `docker-compose.yml`.

**Mise en place (une fois)**
1. Sur ton poste Windows (pas sur le VPS), installer age et rclone puis générer la paire de clés :
   ```powershell
   winget install FiloSottile.age
   winget install Rclone.Rclone
   age-keygen -o territoire-backup.key
   ```
   Ranger `territoire-backup.key` dans le gestionnaire de mots de passe : sans cette clé privée, les sauvegardes sont illisibles. La ligne `# public key: age1…` donne la clé publique.
2. Ajouter dans l'environnement du VPS, à côté des autres secrets :
   ```bash
   BACKUP_REMOTE=gdrive:territoire-backups
   BACKUP_AGE_RECIPIENT=age1…   # clé publique
   BACKUP_HEALTHCHECK_URL=https://hc-ping.com/<uuid>   # facultatif, voir 6.
   ```
3. Créer un client OAuth Google : le client partagé de rclone cesse de fonctionner en 2026. Sur [console.cloud.google.com](https://console.cloud.google.com), avec le compte Google qui recevra les sauvegardes :
   - créer un projet (ex. `territoire-backup`), puis activer « Google Drive API » (API et services > Bibliothèque) ;
   - dans « Google Auth Platform » (API et services > Écran de consentement OAuth), configurer l'application (audience « Externe ») et ajouter le niveau d'accès `…/auth/drive.file` (Accès aux données) ;
   - dans Branding, renseigner une page d'accueil et une page de règles de confidentialité sur ton domaine (l'adresse de Territoire suffit) et ajouter ce domaine aux domaines autorisés. Google l'exige pour publier. Pas de logo : il imposerait une validation de l'application par Google ;
   - publier l'application (Audience > « Publier l'application », statut « En production »). En mode « Test », le jeton expire au bout de 7 jours et les sauvegardes s'arrêtent ;
   - dans « Clients », créer un client de type « Application de bureau » et ranger son ID et son code secret dans le gestionnaire de mots de passe.
4. Après le déploiement, connecter le Drive depuis le VPS (dans `~/territoire`) avec `docker compose run --rm db-backup rclone config`, puis répondre :
   - `n` (nouveau remote), nom `gdrive`, type de stockage `drive` ;
   - `client_id` et `client_secret` : ceux du client créé à l'étape 3 ;
   - `scope` : `drive.file`. rclone ne voit alors que les fichiers qu'il a créés, pas le reste du Drive ;
   - `service_account_file` : laisser vide, puis `n` à la configuration avancée ;
   - « Use web browser to automatically authenticate? » : `n`. rclone affiche une commande `rclone authorize "drive" "…"` : la lancer sur le poste Windows, se connecter au compte Google dans le navigateur, puis coller dans le terminal du VPS le jeton affiché ;
   - « Configure this as a Shared Drive? » : `n`, puis `y` pour garder le remote et `q` pour quitter.

   La configuration et le jeton Google sont enregistrés dans `~/territoire/rclone/`. Ne pas créer le dossier `territoire-backups` à la main : avec `drive.file`, rclone ne voit pas un dossier qu'il n'a pas créé lui-même.
5. Démarrer le service, lancer une première sauvegarde et vérifier qu'elle est arrivée (elle apparaît aussi sur drive.google.com). Tant que les étapes 2 à 4 ne sont pas faites, `db-backup` redémarre en boucle avec « Configuration incomplète ».
   ```bash
   docker compose up -d db-backup
   docker compose run --rm db-backup run
   docker compose run --rm db-backup list
   ```
6. Supervision : créer un check sur [healthchecks.io](https://healthchecks.io) (période 1 jour, délai de grâce 2 h) et mettre son URL dans `BACKUP_HEALTHCHECK_URL`. Il prévient par e-mail quand une sauvegarde échoue ou n'a pas eu lieu, par exemple si le jeton Google a été révoqué. Il faut alors reconnecter le Drive avec `docker compose run --rm db-backup rclone config reconnect gdrive:`.
7. Garder aussi une copie du fichier d'environnement du VPS dans le gestionnaire de mots de passe : sans `JWT_SECRET_KEY` / `ACCESS_LINK_SECRET`, les liens personnels `/m/…` seraient à régénérer.

**Restauration**

La procédure est la même sur le VPS actuel et sur un nouveau VPS. Sur un nouveau VPS, il faut d'abord remettre Docker, `docker-compose.yml`, `config/` et l'environnement, refaire l'étape 4 de la mise en place pour reconnecter le Drive (le client OAuth de l'étape 3 reste valable), puis lancer `docker compose up -d postgis`. La base en place est renommée, jamais supprimée.
```bash
cd ~/territoire
mkdir -p restauration
nano restauration/cle.txt   # coller la clé privée age (contenu de territoire-backup.key)

# 1. Choisir puis télécharger et déchiffrer une sauvegarde
docker compose run --rm db-backup list
docker compose run --rm -v "$PWD/restauration:/restauration" db-backup fetch daily/territoire_<date>.dump.age
#    Variante sans rclone : télécharger le fichier depuis drive.google.com, le copier dans
#    restauration/territoire.dump.age, puis le déchiffrer :
#    docker compose run --rm --no-deps -v "$PWD/restauration:/restauration" db-backup age --decrypt \
#      --identity /restauration/cle.txt --output /restauration/territoire.dump /restauration/territoire.dump.age

# 2. Mettre la base actuelle de côté et en créer une vide (avec les extensions PostGIS)
docker compose stop territoire-back postgres-exporter db-backup
docker compose exec postgis psql -U admin -d postgres -v ON_ERROR_STOP=1 \
  -c 'ALTER DATABASE territoire RENAME TO territoire_avant_restauration' \
  -c 'CREATE DATABASE territoire TEMPLATE template_postgis'

# 3. Restaurer (tout ou rien), redémarrer, puis retirer la clé privée du VPS
docker compose run --rm --no-deps -v "$PWD/restauration:/restauration" db-backup \
  pg_restore --no-owner --exit-on-error --single-transaction --schema=public --dbname=territoire /restauration/territoire.dump
docker compose up -d
rm -rf restauration
```
Si la restauration échoue, la base vide peut être supprimée et `territoire_avant_restauration` renommée en `territoire`. Une fois l'application vérifiée, `territoire_avant_restauration` peut être supprimée (`DROP DATABASE`).

### Rôles PostgreSQL
Le back et postgres-exporter se connectent avec des rôles dédiés plutôt qu'avec `admin`, le superutilisateur propriétaire des tables :
- `territoire_app` (back) lit et écrit les données, sans pouvoir créer, modifier ou supprimer une table, ni lire les fichiers du serveur ou y lancer des commandes : une faille de l'application ne donne pas la main sur la base entière. Les migrations Flyway passent toujours par `admin` (`SPRING_FLYWAY_USER`), et les tables qu'elles créent sont ouvertes d'office à `territoire_app`.
- `postgres_exporter` ne lit que les statistiques du serveur (rôle `pg_monitor`).
- `admin` reste utilisé par les migrations, la sauvegarde et les accès à la main.

Tant que ces rôles ne sont pas en place (variables ci-dessous absentes), tout passe par `admin`, comme avant. Le script `config/postgres/roles.sql` ne touche à aucune donnée ni à aucune table : seulement des rôles et des droits. `DatabaseRolesIntegrationTest` le vérifie en CI sur une copie du schéma de production.

**Mise en place (une fois, depuis `~/territoire`)**
1. Sauvegarde à jour : `docker compose run --rm db-backup run`.
2. Créer les rôles avec deux mots de passe neufs, à ranger dans le gestionnaire de mots de passe :
   ```bash
   MOT_DE_PASSE_APP=$(openssl rand -hex 24)
   MOT_DE_PASSE_EXPORTER=$(openssl rand -hex 24)
   docker compose exec -T postgis psql -U admin -d territoire -v ON_ERROR_STOP=1      -v mot_de_passe_app="$MOT_DE_PASSE_APP" -v mot_de_passe_exporter="$MOT_DE_PASSE_EXPORTER" < config/postgres/roles.sql
   echo "$MOT_DE_PASSE_APP $MOT_DE_PASSE_EXPORTER"
   ```
3. Dans l'environnement du VPS, à côté des autres secrets :
   ```bash
   DB_ADMIN_PASSWORD=…            # mot de passe d'admin : la valeur actuelle de SPRING_DATASOURCE_PASSWORD
   SPRING_DATASOURCE_USERNAME=territoire_app
   SPRING_DATASOURCE_PASSWORD=…   # MOT_DE_PASSE_APP
   PG_EXPORTER_USER=postgres_exporter
   PG_EXPORTER_PASSWORD=…         # MOT_DE_PASSE_EXPORTER
   ```
4. Recréer les services concernés, puis vérifier le back, les connexions et la sauvegarde :
   ```bash
   docker compose up -d territoire-back postgres-exporter db-backup
   docker compose ps territoire-back   # healthy
   docker compose exec postgis psql -U admin -d territoire      -c "SELECT usename, count(*) FROM pg_stat_activity WHERE datname = 'territoire' GROUP BY usename"
   docker compose run --rm db-backup run
   ```

Retour arrière : remettre `SPRING_DATASOURCE_PASSWORD` au mot de passe d'admin, retirer `SPRING_DATASOURCE_USERNAME`, `DB_ADMIN_PASSWORD` et `PG_EXPORTER_*`, puis relancer le même `docker compose up -d`. Les rôles peuvent rester en place.

### Montée de version de PostGIS
L'image `postgis/postgis` est figée dans `docker-compose.yml`. Une montée mineure (ex. `17-3.5` → `17-3.6`) recrée le conteneur au déploiement sur les données en place, mais deux étapes restent à faire à la main :
- les extensions PostGIS gardent leur ancienne version tant qu'elles ne sont pas mises à jour : `SELECT postgis_full_version();` affiche « need upgrade » ;
- si l'image change de version de Debian (`17-3.6` : bullseye → trixie), la glibc change aussi, et avec elle l'ordre de tri du texte. Les index sur du texte sont alors à reconstruire. PostgreSQL le signale à chaque connexion (« collation version mismatch » dans `docker compose logs postgis`).

Les données ne sont pas modifiées : seuls les index et les fonctions de PostGIS sont reconstruits. Depuis `~/territoire` :
```bash
# Avant de fusionner la montée de version : une sauvegarde à jour
docker compose run --rm db-backup run

# Après le déploiement : extensions PostGIS (bases territoire et template_postgis)
docker compose exec postgis update-postgis.sh

# Si la version de Debian a changé : index et version de collation de chaque base
for db in territoire postgres template1 template_postgis; do
  docker compose exec postgis psql -U admin -d "$db" -v ON_ERROR_STOP=1 \
    -c "REINDEX DATABASE \"$db\"" -c "ALTER DATABASE \"$db\" REFRESH COLLATION VERSION"
done
```
En local, la base de `docker-compose-mini.yml` se met à jour de la même façon (`docker compose -f docker-compose-mini.yml exec postgis …`).

## Évolutions envisagées
- Relances automatiques avant échéance et en cas de retard.

## Licence
MIT, voir [LICENSE](LICENSE).
