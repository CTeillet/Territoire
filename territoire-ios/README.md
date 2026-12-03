# TMS pour iPhone — avec la Brother PT-P710BT

Une seule app sur l'écran d'accueil : **TMS**. Elle affiche le site TMS
(`TMSBaseURL` dans App/Info.plist, https://tms.cteillet.fr) et imprime les
étiquettes d'attribution sur la PT-P710BT, sans passer par Safari ni par une
autre app. Elle s'installe depuis TestFlight (identifiant `fr.cteillet.tms`), ou
depuis Windows avec Sideloadly et un compte Apple gratuit.

Les écrans de TMS viennent du site : un déploiement du front suffit à les mettre
à jour, sans réinstaller l'app. L'app n'ajoute que ce qu'un navigateur ne sait pas
faire sur iPhone, c'est-à-dire parler à l'imprimante en Bluetooth.

**Validation sur le matériel, 3 novembre 2026 :** la version 1.0, installée depuis
Windows avec Sideloadly, a imprimé l'étiquette de test sur la PT-P710BT. Le même
jour, la version 2.1 (TMS dans l'app, impression directe depuis TMS) a été
installée et utilisée avec succès sur l'iPhone.

L'impression utilise l'API publique Apple External Accessory et une adaptation du
protocole raster de territoire-front/lib/ptouch.ts. Aucun SDK Brother privé ni
serveur d'impression n'est requis. À l'utilisation, seuls l'iPhone, l'imprimante
et l'accès à TMS sont nécessaires. L'abonnement Apple Developer ne sert qu'à
TestFlight ; sans lui, le PC signe l'app et la renouvelle tous les 7 jours.

## Utiliser l'app

1. Installer TMS depuis TestFlight, ou l'IPA avec Sideloadly (voir plus bas).
2. Ouvrir **TMS** et se connecter avec son compte TMS. La session reste ouverte
   d'un lancement à l'autre, comme dans Safari ; elle est propre à l'app (se
   connecter dans Safari ne connecte pas l'app).
3. Après une attribution, classique ou depuis une demande, une carte **Étiquette
   prête à imprimer** propose **Imprimer**. L'app se connecte à la PT-P710BT et
   imprime le prénom, l'initiale du nom et la date de retour sur le ruban TZe
   détecté. TMS affiche le résultat : étiquette imprimée, ou ce qui l'empêche avec
   **Réessayer** et **Imprimante**.
4. Dans **Paramètres > Autres paramètres > Imprimante d'étiquettes** : étiquette de
   test, **Réglages de l'imprimante** et **Imprimer l'étiquette à chaque attribution
   faite depuis cet appareil**, qui imprime sans passer par la carte. Ce réglage est
   propre à l'app.
5. La fiche du territoire réimprime l'étiquette de l'attribution en cours, avec son
   échéance actuelle.

Une campagne sans personne ne génère aucune étiquette. L'écran **Imprimante**
(Réglages de l'imprimante) sert à appairer la P710BT, choisir entre plusieurs
imprimantes visibles, vérifier la connexion et partager un diagnostic ; le fermer
pour revenir à TMS.

Dans Safari, ou TMS ajouté à l'écran d'accueil depuis Safari, l'étiquette reste un
fichier LBX pour Brother Design&Print 2 : seule l'app imprime directement. Les liens
`tmsprint` de TMS Impression 1.x ne sont plus pris en charge depuis la version 2.2.

## Ce que l'app fait du site

- Les pages de TMS restent dans l'app ; retour arrière par glissement depuis le bord.
- Depuis la version 2.4, tirer la page vers le bas la recharge, comme une liste d'iPhone. La roue
  apparaît juste sous la barre d'état et tourne jusqu'à la fin du chargement ; un échec affiche l'écran
  « TMS est injoignable ». Sur une carte, le glissement déplace la carte (Leaflet le garde pour elle).
- Depuis la version 2.4, un appui long sur un lien vers une page de TMS n'ouvre ni aperçu ni menu et ne
  sélectionne pas son texte, comme une ligne d'une app native. Les liens qui sortent de TMS (itinéraires,
  téléphone, e-mail) et les images gardent leur menu. L'app ajoute pour cela une feuille de style aux pages
  (`-webkit-touch-callout: none` sur les liens internes, Core/WebPolicy.swift) : WebKit ne permet pas de
  retirer ce menu depuis Swift sans retirer aussi celui des images.
- Depuis la version 2.3, la page occupe tout l'écran, sous la barre d'état et le trait
  d'accueil, comme une app native. Sur téléphone, TMS y place une barre de navigation
  (bouton retour vers la page précédente, recherche) et une barre d'onglets en bas
  (Accueil, Territoires, Personnes, Demandes, Plus). Déployer le site avant l'app : une
  page qui ne prévoit pas les zones sûres reste tenue à l'écart par WebKit.
- Depuis la version 2.5, l'app suit le réglage Clair / Sombre de l'iPhone : TMS
  (`prefers-color-scheme`), la barre d'état et l'écran Imprimante. Les plans des
  cartes restent clairs. Déployer le site avant l'app, sinon la page reste claire
  sous une barre d'état sombre.
- Les itinéraires (Google Maps, Plans, Waze) et les autres sites s'ouvrent dans leur
  app ou dans Safari. Les liens vers une autre app que Téléphone, Messages, Mail ou
  Plans sont ignorés.
- Les fichiers téléchargés (export Excel d'une campagne, étiquette LBX…) ouvrent la
  feuille de partage d'iOS : Enregistrer dans Fichiers, AirDrop, Design&Print 2…
- La carte d'un territoire s'ouvre dans une fenêtre avec un bouton Fermer. Un appui
  long sur l'image permet de l'enregistrer.
- L'import de fichiers (.vcf, .xlsx, photo de la carte) passe par le sélecteur
  d'iOS. La position sur la carte demande l'autorisation de localisation.
- Si TMS est injoignable, un écran propose de réessayer et donne accès à l'écran
  Imprimante.

Le service worker du site n'est pas actif dans l'app (il faudrait déclarer les
domaines de l'app à iOS) : il ne servait qu'au cache du logo et du manifeste.

## Pont entre la page TMS et l'app

Dans l'app, le front détecte `window.webkit.messageHandlers.tmsPrinter`
(territoire-front/lib/native-app.ts) ; ce pont n'existe pas dans Safari. Messages :

    { action: "print", id: "<UUID>", name: "Corentin T.", dueDate: "2027-03-03" }
    { action: "openSettings" }

Une impression répond `{ printed: true }` une fois la fin d'impression confirmée par
la P710BT, sinon `{ printed: false, message }` avec le message affiché par TMS
(imprimante occupée, absente, erreur, ou résultat incertain à vérifier).

L'app vérifie le nom (128 caractères au plus, sans retour à la ligne ni caractère de
contrôle) et la date (jour calendrier `AAAA-MM-JJ`, sans conversion de fuseau
horaire), puis dessine l'étiquette elle-même : deux lignes, accents, nom en gras.
Les 200 derniers identifiants de travaux sont mémorisés avant l'envoi : chaque
toucher de « Imprimer » ou « Réessayer » crée un nouveau travail, et aucun travail
envoyé n'est relancé automatiquement. Après un envoi partiel ou une fin non
confirmée, vérifier la sortie de l'imprimante avant de réessayer. Plusieurs P710BT
visibles demandent une sélection dans l'écran Imprimante.

L'app n'accepte ces messages que de la page principale, à l'origine exacte de
`TMSBaseURL` : ni d'un cadre intégré, ni d'une fenêtre ouverte par la page, ni d'un
autre site. Le message ne contient aucune commande d'imprimante.

## Installer avec TestFlight (compte Apple Developer)

Avec l'Apple Developer Program (99 € par an), la CI signe l'app et l'envoie sur
TestFlight à chaque modification de ce dossier poussée sur master, ainsi que le
1er de chaque mois. L'iPhone installe et met à jour TMS depuis l'app TestFlight,
sans PC et sans renouvellement tous les 7 jours. Une version TestFlight expire
après 90 jours ; l'envoi mensuel en fournit toujours une plus récente.

Les versions sont réservées aux testeurs internes de l'équipe : elles ne passent
pas par la vérification d'Apple, et l'accord MFi de Brother (PPID), exigé pour
l'App Store, n'est pas demandé.

### Mise en place, une fois, depuis Windows

Travailler dans un dossier hors du dépôt : les fichiers créés contiennent des clés
privées.

1. Adhérer à l'[Apple Developer Program](https://developer.apple.com/programs/enroll/)
   en tant que particulier. Relever l'**identifiant d'équipe** (Team ID,
   10 caractères) dans [Membership details](https://developer.apple.com/account).
2. Dans [Identifiers](https://developer.apple.com/account/resources/identifiers/list),
   créer un App ID de type App, avec l'identifiant explicite `fr.cteillet.tms`, sans
   capacité supplémentaire.
3. Créer la clé privée et la demande de certificat dans Git Bash :

       openssl genrsa -out tms-distribution.key 2048
       MSYS_NO_PATHCONV=1 openssl req -new -key tms-distribution.key -out tms-distribution.csr -subj "/CN=TMS Distribution/C=FR"

   `MSYS_NO_PATHCONV=1` empêche Git Bash de prendre `/CN=…` pour un chemin.

   Dans [Certificates](https://developer.apple.com/account/resources/certificates/list),
   créer un certificat **Apple Distribution** avec `tms-distribution.csr`, télécharger
   `distribution.cer`, puis :

       openssl x509 -inform DER -in distribution.cer -out tms-distribution.pem
       openssl pkcs12 -export -inkey tms-distribution.key -in tms-distribution.pem -out tms-distribution.p12 -certpbe PBE-SHA1-3DES -keypbe PBE-SHA1-3DES -macalg sha1

   Choisir un mot de passe à l'invite. Les options `-certpbe`, `-keypbe` et `-macalg`
   produisent un fichier que le trousseau de macOS sait importer.
4. Dans [Profiles](https://developer.apple.com/account/resources/profiles/list), créer
   un profil de distribution **App Store Connect** pour `fr.cteillet.tms` avec ce
   certificat, puis le télécharger (fichier `.mobileprovision`).
5. Dans [App Store Connect](https://appstoreconnect.apple.com/apps), créer une nouvelle
   app iOS : langue française, identifiant `fr.cteillet.tms`, référence (SKU)
   `tms-ios` par exemple. Le nom doit être unique sur l'App Store, « TMS » est
   probablement pris ; sur l'écran d'accueil, l'app s'appelle toujours TMS.
6. Dans App Store Connect, **Utilisateurs et accès > Intégrations > App Store Connect
   API**, générer une clé d'équipe avec le rôle **Gestionnaire d'apps**. Télécharger
   `AuthKey_<ID de clé>.p8` (possible une seule fois) et relever l'**ID de clé** et
   l'**ID de l'émetteur**.
7. Dans l'app, onglet **TestFlight > Tests internes**, créer un groupe, s'y ajouter
   et laisser la distribution automatique activée.
8. Enregistrer les variables et les secrets du dépôt, dans Git Bash depuis ce
   dossier :

       gh variable set APPLE_TEAM_ID -R CTeillet/Territoire --body "<Team ID>"
       gh variable set APP_STORE_CONNECT_KEY_ID -R CTeillet/Territoire --body "<ID de clé>"
       gh variable set APP_STORE_CONNECT_ISSUER_ID -R CTeillet/Territoire --body "<ID de l'émetteur>"
       gh secret set APP_STORE_CONNECT_PRIVATE_KEY -R CTeillet/Territoire < AuthKey_<ID de clé>.p8
       base64 -w0 tms-distribution.p12 | gh secret set IOS_DISTRIBUTION_P12_BASE64 -R CTeillet/Territoire
       gh secret set IOS_DISTRIBUTION_P12_PASSWORD -R CTeillet/Territoire
       base64 -w0 <profil>.mobileprovision | gh secret set IOS_APPSTORE_PROFILE_BASE64 -R CTeillet/Territoire

   La sixième commande demande le mot de passe du `.p12` sans l'afficher. Tant que
   `APPLE_TEAM_ID` n'existe pas, le workflow ne tente aucun envoi.
9. Lancer le workflow **iOS - App TMS** sur master (Run workflow). Après le traitement
   par Apple, souvent 5 à 30 minutes, installer
   [TestFlight](https://apps.apple.com/app/testflight/id899247664) sur l'iPhone,
   accepter l'invitation et installer TMS.

L'identifiant change par rapport à l'app installée avec Sideloadly
(`fr.cteillet.tms.printerdiagnostic`) : la version TestFlight s'installe à côté.
S'y connecter, réactiver si besoin **Imprimer l'étiquette à chaque attribution faite
depuis cet appareil**, essayer une impression, puis supprimer l'ancienne app.

### Chaque année

Le certificat Apple Distribution et le profil expirent au bout d'un an. Le résumé
de chaque envoi donne la date d'expiration du profil, et Apple prévient par e-mail.
Refaire les étapes 3 et 4, puis remplacer les secrets `IOS_DISTRIBUTION_P12_BASE64`,
`IOS_DISTRIBUTION_P12_PASSWORD` et `IOS_APPSTORE_PROFILE_BASE64`. La clé d'API
n'expire pas. Sans renouvellement, les envois échouent ; l'app déjà installée reste
utilisable jusqu'à l'expiration de sa version TestFlight.

## Obtenir le fichier d'installation sans Mac

1. Ouvrir le workflow **iOS - App TMS** dans les Actions du dépôt.
2. Choisir une exécution réussie correspondant à la branche voulue.
3. Dans **Artifacts**, télécharger **tms-ios-unsigned**.
4. Décompresser cette archive : elle contient **TMS-unsigned.ipa**,
   son empreinte SHA-256, le journal de compilation et ce mode d'emploi.

Les modifications de ce dossier déclenchent une compilation sur un runner macOS.
Elle se fait avec Xcode 27 (image `xcode-27` de GitHub) : à partir d'avril 2027,
App Store Connect refuse les versions compilées avec un SDK plus ancien que
iOS 27 (avertissement ITMS-90725).
Le workflow utilise uniquement des permissions de lecture. L'IPA non signé ne
demande aucun certificat, secret Apple ou clé de signature ; seul l'envoi TestFlight,
sur master, utilise les secrets décrits plus haut.

Le bouton Run workflow devient disponible lorsque le workflow est présent sur la
branche par défaut. Avant cela, un push sur une branche de travail le déclenche
également.

## Installer depuis Windows avec un compte Apple gratuit, sans TestFlight

Le fichier IPA produit n'est pas directement installable : il doit être signé pour
ton appareil avec ton propre compte Apple.

1. Installer [Sideloadly](https://sideloadly.io/) depuis son site officiel et suivre
   ses indications pour les composants Apple requis sous Windows.
2. Brancher l'iPhone en USB, le déverrouiller et accepter de faire confiance au PC.
3. Ouvrir Sideloadly, sélectionner l'iPhone et le fichier IPA, puis effectuer la
   signature/installation avec ton compte Apple dans l'outil.
4. Sur l'iPhone, autoriser le développeur dans Réglages > Général > VPN et gestion
   de l'appareil si iOS le demande.
5. Activer le Mode développeur dans Réglages > Confidentialité et sécurité, puis
   redémarrer si demandé (iOS 16 et suivants).
6. Ouvrir **TMS**.

Une mise à jour s'installe de la même façon, par-dessus la version en place : la
session TMS et les réglages de l'app sont conservés. L'identifiant est devenu
`fr.cteillet.tms` avec TestFlight : une première installation par-dessus une TMS ou
une TMS Impression plus ancienne (`fr.cteillet.tms.printerdiagnostic`) s'ajoute à
côté, et l'ancienne app est à supprimer.

[AltStore Classic pour Windows](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows)
est une autre possibilité de signature/installation.

Avec un compte gratuit, les profils expirent après **7 jours** et Apple limite le
nombre d'apps personnelles installées simultanément. Prévoir le renouvellement
avec l'outil choisi, par USB ou sur le même réseau Wi-Fi lorsque son mécanisme le
permet. Le PC sert à l'installation/au renouvellement, pas à l'impression.

## Premier essai sur l'iPhone

1. Allumer la PT-P710BT et vérifier qu'elle fonctionne avec l'app Brother utilisée
   pour la V1 LBX. Puis fermer Design&Print 2 et iPrint&Label pour libérer la liaison.
2. Dans Réglages > Bluetooth, appairer la PT-P710BT avec l'iPhone.
3. Ouvrir l'écran Imprimante : dans TMS, **Paramètres > Autres paramètres >
   Imprimante d'étiquettes**, toucher **Réglages de l'imprimante**. Accepter l'accès
   Bluetooth si demandé, puis **Actualiser**.
   Le bouton **Appairer…** présente aussi le sélecteur Apple.
4. Sélectionner la P710BT et examiner le modèle et les protocoles affichés.
5. Toucher **Ouvrir la connexion**, puis **Lire l'état — sans imprimer**.
6. Si une réponse Brother est reçue, le diagnostic affiche la largeur de ruban et
   les éventuelles erreurs. C'est une preuve de communication sur cette session.
7. Facultativement, toucher **Imprimer une étiquette de test…**, puis confirmer.
   Une étiquette pixelisée **TMS TEST / P710BT** d'environ 40 mm (plus la marge
   mécanique de l'imprimante) est envoyée, sur le ruban TZe détecté. Le texte est
   volontairement simple pour tester le transport, sans dépendre d'une police.
8. **Partager le diagnostic** permet de copier ou d'enregistrer le rapport.

Une demande d'état seule ne comporte aucune instruction d'avance, de coupe ou
d'impression. Si les flux s'ouvrent mais restent sans réponse, reconnecter puis
essayer, dans **Diagnostic avancé**, la lecture avec initialisation raster. Celle-ci
vide le tampon de l'imprimante : attendre la fin de tout autre travail avant de la
confirmer.

La session est fermée lorsque l'app passe en arrière-plan. Aucune impression n'est
relancée automatiquement, notamment après un échec ou une absence de confirmation.

## Comprendre les résultats

| Résultat | Conclusion possible |
| --- | --- |
| App installée | La compilation, la signature et l'installation fonctionnent. Le Bluetooth n'est pas encore validé. |
| Aucun accessoire visible | Vérifier l'appairage, l'autre app encore connectée, les protocoles déclarés et l'accès MFi. Cela ne prouve pas une incompatibilité. |
| Accessoire visible, pas de protocole commun | Le protocole annoncé ne correspond pas à ceux déclarés dans cette version de l'app. |
| Session créée, flux refusés ou fermés | Examiner les détails iOS du rapport ; une session existante ne suffit pas à valider la communication. |
| Réponse d'état Brother de 32 octets | La communication native fonctionne pour cette session et cette installation. |
| Étiquette sortie et fin d'impression reçue | L'essai d'impression de bout en bout est validé sur ton appareil. |
| Données envoyées, confirmation absente | Résultat incertain : vérifier l'étiquette avant un nouvel essai manuel. |

Le rapport contient la version de l'app, le modèle/firmware, les protocoles,
les événements des flux et les octets de diagnostic. Il n'inclut ni compte Apple,
ni identifiant TMS, ni numéro de série de l'imprimante.

## Protocole MFi : ce que l'app vérifie

La déclaration est **com.brother.ptcbp**, le protocole documenté dans le
guide iOS général de Brother. L'impression physique a été confirmée avec le build
1.0 qui déclarait ce protocole. Une déclaration dans Info.plist ne crée pas,
à elle seule, d'autorisation MFi.

L'app tente uniquement les protocoles à la fois annoncés par l'accessoire et
déclarés dans son propre Info.plist. Elle enregistre ces deux listes dans le
diagnostic. Si Brother confirme un autre nom de protocole, il faut reconstruire
l'app avec ce nom :

- Une fois le workflow sur la branche par défaut, renseigner **extra_protocols**
  lors d'une exécution manuelle (noms reverse-DNS séparés par des virgules).
- Sur une branche de travail, on peut aussi compléter la liste dans App/Info.plist
  et pousser le commit pour déclencher un nouveau build.

Le fabricant contrôle l'accès des apps aux accessoires MFi. Brother précise que
les modèles hors liste standard, dont la PT-P710BT, demandent une requête spéciale
pour la distribution d'applications. Le sideloading ne garantit pas cet accès et
cette app ne valide pas une future autorisation de distribution. Cet accord, qui
fournit le PPID demandé par Apple, n'est exigé que pour l'App Store : Sideloadly et
les testeurs internes de TestFlight s'en passent.

## Développement et vérifications

Les tests du dossier Core ne simulent pas un succès matériel. Ils contrôlent le
découpage des trames reçues, les erreurs et médias, l'orientation des points et le
décodage indépendant du flux raster complet. Ils vérifient aussi la politique de
navigation de la vue web (pages TMS gardées, liens externes, contenus générés,
liens bloqués), les liens qui perdent leur menu d'appui long et les noms des
fichiers téléchargés.

Sur un Mac équipé de Xcode et XcodeGen :

    cd territoire-ios
    swift test
    bash scripts/build-ipa.sh

Le runner effectue ces mêmes vérifications et compile pour iphoneos, pas seulement
pour le simulateur. Un simulateur ne permet pas de tester la connexion physique.

Les tests Swift couvrent aussi les messages du pont et l'origine acceptée, les noms
et dates invalides et l'historique contre les doublons. Les tests frontend
contrôlent la date du backend, l'impression par le pont simulé, les réglages dans
l'app, la carte après attribution et le fichier LBX dans Safari.
La compilation ne remplace ni l'essai matériel, ni celui du site dans l'app :
connexion, carte et position, imports et exports de fichiers, liens d'itinéraire,
tirer pour actualiser et appui long sur les liens et les images.

## Références

- [Apple — External Accessory](https://developer.apple.com/documentation/externalaccessory)
- [Apple — Protocoles déclarés par une app](https://developer.apple.com/documentation/bundleresources/information-property-list/uisupportedexternalaccessoryprotocols)
- [Brother — Configuration iOS, protocole et PPID](https://support.brother.com/g/s/es/htmldoc/mobilesdk/guide/getting-started/getting-started-ios.html)
- [Brother — Modèles et prise en charge sur demande](https://support.brother.com/g/s/es/htmldoc/mobilesdk/reference/ios_v4/brlmprinterdefine.html)
- [Apple — Comptes personnels et expiration des profils](https://developer.apple.com/help/account/basics/about-your-developer-account)
- [Sideloadly — Installation et renouvellement](https://sideloadly.io/faq.html)
