# rOOm — Spécifications de l'école d'électronique

Nov 27, 2026 · @Serigne Saliou Mbacké Mbaye

rOOm devient une école en ligne d'électronique : l'apprenant rejoue le cours d'un instructeur dans un simulateur de circuits Arduino, reprend la main à tout moment, et un tuteur IA l'aide quand il bloque. Cet onglet décrit le produit cible, phase par phase.

L'état du code actuel reste décrit dans Tab 1. Le modèle économique et la feuille de route sont dans Doc.

## Produit en bref

rOOm enseigne l'électronique par la pratique : le cours est un enregistrement d'actions joué dans un vrai simulateur, pas une vidéo.

| Espace | Ce que l'on y fait |
| --- | --- |
| Catalogue | Trouver un cours, suivre un parcours, voir sa progression, découvrir les tutoriels de la communauté |
| Atelier | Monter un circuit, programmer la carte en texte ou en blocs, lancer la simulation |
| Lecteur | Rejouer le cours d'un instructeur dans l'atelier, s'arrêter, reprendre la main, valider les points de contrôle |

Un tuteur IA accompagne l'apprenant dans l'atelier et dans le lecteur.

| Phase | Ce qu'elle livre |
| --- | --- |
| 0 · Fondations | Base sécurisée, rôles, fin des schools |
| 1 · Bêta gratuite | Atelier Arduino Uno, cours rejouables, premier cours d'initiation, tutoriels de la communauté |
| 2 · Premium | Tuteur IA, paiement, premier parcours avancé, certificats |
| 3 · Classes | Compte enseignant, classes, devoirs |
| 4 · ESP32 et auteurs invités | Simulation ESP32 et WiFi, projets privés, auteurs invités, lecteur intégrable |
| 5 · Conception 3D | Atelier 3D pour pièces imprimables (formes et trous, gabarits électroniques, export STL et 3MF), cours rejouables et lives dans cet atelier |

Dans les tableaux qui suivent, la colonne Phase dit quand la fonction arrive. Les phases 0 à 2 sont détaillées ; les phases 3 à 5 ne figurent qu'à grands traits.

## Vue d'ensemble

Le navigateur de l'apprenant fait tourner l'atelier et la simulation. Le serveur garde les comptes et les contenus, compile les programmes et relaie les questions au modèle d'IA.

*Diagram: La simulation tourne chez l’apprenant ; le serveur compile, stocke et relaie l’IA (vue d'ensemble · navigateur, serveur, services tiers)*

Deux conséquences. Un apprenant gratuit ne coûte presque rien au serveur. Et chacun travaille sur sa propre copie, jamais dans l'espace de travail d'un autre.

L'envoi des e-mails passe aussi par un service tiers, non dessiné.

## Utilisateurs et rôles

Le compte unique où chacun est à la fois apprenant et instructeur disparaît : chaque compte porte un rôle, et le premium est un droit qui s'y ajoute.

| Profil | Ce qu'il peut faire | Comment on le devient | Phase |
| --- | --- | --- | --- |
| Visiteur | Parcourir le catalogue, lire les cours gratuits et le premier chapitre des cours premium, ouvrir un montage public | Aucun compte | 1 |
| Apprenant | En plus : reprendre la main, sauvegarder ses essais et ses montages, suivre sa progression, publier dans la Communauté, commenter, interroger le tuteur IA dans la limite du quota gratuit | Inscription. E-mail vérifié pour publier et commenter | 1 |
| Membre premium | En plus : parcours avancés, tuteur IA étendu, certificats, simulation avancée, projets privés | Paiement mensuel ou annuel | 2 |
| Enseignant | Créer des classes, donner des devoirs, suivre ses élèves | Offre Classes | 3 |
| Élève | Les droits d'un membre premium, rattaché à une classe | Invitation par un enseignant | 3 |
| Auteur invité | En plus : publier dans le catalogue officiel après relecture, voir l'audience de ses cours | Invitation par un administrateur | 4 |
| Administrateur | Gérer les rôles, relire et retirer des contenus, publier le catalogue officiel, voir les chiffres | Désigné dans l'application | 0 |

Trois conséquences pour le produit :

- **L'école créée pour chaque compte disparaît.** Chaque compte garde un profil d'auteur public : nom, présentation, avatar, tutoriels, abonnés.
- **On ne s'inscrit toujours pas à un cours.** On le lance, et la progression s'enregistre dès que l'on est connecté.
- **L'administration se fait dans l'application**, et plus dans la console de la base de données.

## Boucle d'apprentissage

Le cours avance tant que l'apprenant regarde. Il s'arrête à chaque point de contrôle et ne reprend qu'après un essai.

*Diagram: À chaque point de contrôle, l’apprenant passe de spectateur à acteur (boucle d'apprentissage · 6 étapes, 1 vérification)*

Hors point de contrôle, l'apprenant met en pause et reprend la main quand il veut. Il peut aussi passer un point de contrôle : la suite du cours montre la solution, mais le point ne compte pas comme validé.

## Atelier : circuit, code et simulation

L'atelier réunit sur une page le montage, le programme et la simulation d'une carte Arduino Uno. Tout y tourne dans le navigateur ; seule la compilation passe par le serveur.

Son premier lot, le simulateur Arduino et l'IDE texte, est détaillé dans Phase 1 · Simulateur et IDE texte.

### Montage du circuit

| Fonction | Phase | Règle |
| --- | --- | --- |
| Plan de travail | 1 | Une carte Arduino Uno et une plaque d'essai de 400 points. Zoom et déplacement de la vue |
| Composants de la bêta | 1 | LED en quatre couleurs, LED RGB, résistance, bouton poussoir, potentiomètre, buzzer, photorésistance, capteur de température TMP36, servomoteur SG90, capteur à ultrasons HC-SR04, écran LCD 16×2 en I2C |
| Câblage | 1 | Deux clics relient deux points par un fil. Les composants s'enfichent sur la plaque d'essai, dont les rangées et les rails sont reliés comme sur une vraie |
| Édition | 1 | Placer, déplacer, pivoter, supprimer, annuler, rétablir. Le montage est figé pendant la simulation |
| Réglages d'un composant | 1 | Couleur d'une LED, valeur d'une résistance. Pendant la simulation : appui sur le bouton, position du potentiomètre, lumière, température, distance |
| Liste des composants | 1 | Tirée du montage, avec les quantités. Elle sert de liste d'achat pour le kit |
| Composants supplémentaires | 2 | Afficheur 7 segments, capteur de mouvement, relais, moteur à courant continu avec transistor, anneau de LED adressables |
| Carte ESP32 et WiFi simulé | 4 | Réservés aux membres premium |

### Programme

| Fonction | Phase | Règle |
| --- | --- | --- |
| Éditeur texte | 1 | C++ Arduino, un fichier par montage. Coloration, indentation, erreurs de compilation affichées sur la ligne fautive |
| Éditeur par blocs | 1 | Blocs pour la structure du programme, les broches, le temps, la logique, les boucles, les variables, la liaison série et les composants de la bêta. Le code C++ généré reste visible |
| Des blocs au texte | 1 | À sens unique : un programme en blocs se convertit en texte, pas l'inverse |
| Bibliothèques | 1 | Un jeu fixe et préinstallé : Servo et LiquidCrystal I2C à la bêta. Pas d'installation libre |
| Moniteur série | 1 | Lecture et envoi de texte. Traceur de courbes en phase 2 |
| Télécharger le programme | 1 | Fichier .ino, à ouvrir dans l'IDE Arduino |
| Téléverser sur une vraie carte | 4 | Depuis le navigateur, par le port série. Chrome, Edge et Firefox sur ordinateur |

### Simulation

| Fonction | Phase | Règle |
| --- | --- | --- |
| Lancer et arrêter | 1 | Un bouton compile puis démarre. Arrêt et redémarrage à tout moment |
| Fidélité du programme | 1 | Le binaire réellement compilé s'exécute sur un processeur ATmega328P émulé. Temporisations, PWM, interruptions et liaison série se comportent comme sur la carte |
| Composants vivants | 1 | LED et son intensité, son du buzzer, angle du servo, texte de l'écran, valeurs lues par les capteurs |
| Électricité | 1 | Niveaux logiques, PWM et tensions des entrées analogiques. Avertissements : LED sans résistance, court-circuit entre 5 V et la masse, composant monté à l'envers |
| Mesures | 2 | Multimètre, calcul complet des tensions et des courants |
| Vitesse | 1 | Temps réel. Un indicateur prévient quand l'ordinateur ne suit pas |
| Mise en veille | 1 | La simulation se met en pause après 10 minutes sans interaction ; un bouton la reprend |

### Montages enregistrés

| Fonction | Phase | Règle |
| --- | --- | --- |
| Sauvegarde | 1 | Automatique pour un compte connecté. Un visiteur perd son montage en quittant la page |
| Mes montages | 1 | Lister, renommer, dupliquer, supprimer |
| Partage | 1 | Lien public. Un autre compte peut en faire une copie, qui cite l'auteur d'origine |
| Montages privés | 4 | Réservés aux membres premium |
| Lecteur intégrable | 4 | Un montage ou un cours s'affiche dans une page externe |

Trois briques libres portent l'atelier : [avr8js](https://github.com/wokwi/avr8js) pour le processeur, les [éléments Wokwi](https://www.github.com/wokwi/wokwi-elements) pour le dessin des composants et [Blockly](https://blockly.com/) pour les blocs. Les deux premières sont sous licence MIT, la troisième sous Apache 2.0.

avr8js n'émule que le processeur et les éléments Wokwi ne font que l'affichage. Le comportement de chaque composant, la plaque d'essai et le générateur de code des blocs restent à écrire : c'est le gros du travail de la phase 1.

## Cours rejouables

Un cours est l'enregistrement de ce que l'instructeur fait dans l'atelier, synchronisé à sa voix. L'apprenant le rejoue dans son propre atelier, s'arrête où il veut et reprend la main.

### Enregistrement

| Fonction | Phase | Règle |
| --- | --- | --- |
| Ce qui est capté | 1 | La voix, les actions sur le montage, la frappe avec sa position et ses suppressions, les blocs, le lancement et l'arrêt de la simulation, les gestes sur les composants, le curseur |
| Ce qui ne l'est pas | 1 | Les sorties de la simulation. Elles se recalculent à la lecture, à partir du montage, du programme et des gestes |
| Instantanés | 1 | L'état complet du montage et du programme est mémorisé toutes les 20 secondes et à chaque chapitre |
| Pause | 1 | Elle suspend ensemble la voix et les actions |
| Chapitres | 1 | Posés pendant ou après l'enregistrement, chacun avec un titre |
| Refaire un chapitre | 1 | Un chapitre se réenregistre seul. S'il ne finit pas dans le même état qu'avant, les chapitres suivants sont signalés à refaire |
| Aperçu | 1 | L'auteur relit son cours avant de le publier |
| Envoi | 1 | Par morceaux, avec reprise. L'enregistrement reste sur l'ordinateur tant que le serveur ne l'a pas confirmé |
| Sous-titres | 2 | Générés depuis la voix, corrigeables par l'auteur |
| Traduction des sous-titres | 4 | Générée, puis relue par l'auteur |

### Lecture

| Fonction | Phase | Règle |
| --- | --- | --- |
| Lecteur | 1 | Lecture, pause, avance et recul de 10 secondes, vitesse de 0,75 à 2, plein écran |
| Déplacement libre | 1 | On saute à n'importe quel instant. L'atelier affiche l'état exact de cet instant, reconstruit depuis l'instantané le plus proche |
| Chapitres | 1 | Liste cliquable et repères sur la barre de temps |
| Fidélité | 1 | Le rendu ne dépend pas de la taille de la fenêtre : les positions sont celles du plan de travail |
| Reprise | 1 | Un compte connecté retrouve le cours à l'instant où il l'a quitté |
| Accès | 1 | Sans compte pour les cours gratuits et le premier chapitre des cours premium |
| Sous-titres | 2 | Affichables, dans la langue du cours |

### Reprise en main

| Fonction | Phase | Règle |
| --- | --- | --- |
| Essayer | 1 | À la pause, l'apprenant reçoit une copie du montage et du programme à cet instant. Il modifie et simule librement |
| Revenir au cours | 1 | L'atelier reprend l'état du cours et la lecture continue. L'essai est conservé |
| Essais | 1 | Rattachés au cours, au compte et à l'instant. Un repère les signale sur la barre de temps |
| Garder un essai | 1 | Un essai se copie dans Mes montages |
| Compte requis | 1 | Un visiteur regarde. Il faut un compte pour reprendre la main |

### Points de contrôle

| Fonction | Phase | Règle |
| --- | --- | --- |
| Principe | 1 | L'auteur pose une consigne sur la barre de temps. La lecture s'arrête et l'apprenant doit agir |
| Vérification du montage | 1 | Présence d'un composant, liaison entre deux points, valeur d'une résistance dans une plage |
| Vérification du programme | 1 | Il compile et contient un appel ou une structure attendus |
| Vérification du comportement | 1 | Sur quelques secondes de simulation : état ou fréquence d'une broche, texte envoyé sur la liaison série, angle du servo |
| Question à choix | 1 | Une ou plusieurs bonnes réponses, avec une explication |
| Résultat | 1 | Réussi, ou la liste en clair de ce qui manque encore |
| Indices | 1 | Trois niveaux écrits par l'auteur, du plus vague au plus précis. Le tuteur IA prend le relais en phase 2 |
| Passer | 1 | Toujours possible : la suite du cours montre la solution. Un point passé ne compte pas comme validé |
| Devoir | 3 | Un enseignant impose à sa classe une liste de points de contrôle |

## Catalogue, parcours et progression

Le catalogue a deux rayons : les cours rOOm, relus et organisés en parcours, et la Communauté, ouverte à tous et gratuite.

### Contenus

| Type | Rayon | Ce que c'est | Phase |
| --- | --- | --- | --- |
| Cours | Cours rOOm | Un enregistrement rejouable, avec chapitres et points de contrôle. Gratuit ou premium | 1 |
| Parcours | Cours rOOm | Une suite ordonnée de cours, conclue par un projet final. Il remplace le cursus | 1 |
| Tutoriel | Communauté | Un enregistrement rejouable publié par un utilisateur. Toujours gratuit | 1 |
| Montage | Communauté | Un circuit et son programme, sans enregistrement | 1 |

### Découverte

| Fonction | Phase | Règle |
| --- | --- | --- |
| Accueil | 1 | Présente l'école, un cours à essayer sans compte et les parcours |
| Catalogue | 1 | Deux rayons distincts, toujours étiquetés. Pagination |
| Recherche et filtres | 1 | Par niveau, thème, carte, durée, langue, gratuit ou premium |
| Thèmes | 1 | LED et affichage, capteurs, moteurs, son, communication. Ils remplacent les technologies |
| Fiche de cours | 1 | Auteur, niveau, durée, chapitres, prérequis, liste des composants, accès, progression de l'apprenant |
| Profil d'auteur | 1 | Présentation, tutoriels, montages, abonnés, bouton pour suivre |
| Mise en avant | 1 | Un administrateur choisit les contenus de la Communauté mis en avant |
| Liens d'achat | 2 | La liste des composants d'un cours renvoie vers des revendeurs, en affiliation |

### Accès et progression

| Fonction | Phase | Règle |
| --- | --- | --- |
| Cours gratuits | 1 | Lisibles sans compte |
| Cours premium | 2 | Premier chapitre libre, la suite pour les membres premium |
| Progression | 1 | Par cours : instant atteint et points de contrôle validés. Enregistrée pour les comptes connectés |
| Cours terminé | 1 | Tous les points de contrôle validés. Sans point de contrôle : 95 % de la durée atteinte |
| Mes cours | 1 | Cours commencés, avec reprise en un clic, et cours terminés |
| Certificat | 2 | Délivré aux membres premium à la fin d'un parcours, quand tous ses cours sont terminés et le projet final validé |
| Page du certificat | 2 | Publique, vérifiable par un identifiant unique, téléchargeable en PDF |

### Échanges

| Fonction | Phase | Règle |
| --- | --- | --- |
| Commentaires | 1 | Sous chaque cours, avec un niveau de réponse. Compte vérifié requis |
| Avis | 1 | « Utile » ou « pas utile », un par compte et par cours |
| Suivre un auteur | 1 | Compteur d'abonnés. Fil des nouveautés en phase 2 |
| Signaler | 1 | Tout contenu et tout commentaire se signalent à l'administration |
| Notifications | 2 | Par e-mail : réponse à un commentaire, nouveau cours d'un auteur suivi |

## Tuteur IA

Le tuteur répond à partir de ce que l'apprenant a sous les yeux : son montage, son programme et l'étape du cours. Il arrive en phase 2.

| Fonction | Phase | Règle |
| --- | --- | --- |
| Où il se trouve | 2 | Un panneau dans l'atelier et dans le lecteur |
| Ce qu'il voit | 2 | Le montage (composants et liaisons), le programme, les erreurs de compilation, la sortie série, l'étape du cours et sa consigne, les derniers échanges |
| Question libre | 2 | En langage courant, dans la langue de l'interface |
| « Pourquoi ça ne marche pas ? » | 2 | Un bouton lance le diagnostic du montage et du programme |
| « Explique cette erreur » | 2 | Un bouton sur chaque erreur de compilation |
| Aux points de contrôle | 2 | Il guide par indices successifs et ne donne la solution qu'à la demande |
| Quota gratuit | 2 | 5 questions par jour, remises à zéro à minuit UTC |
| Quota premium | 2 | Usage étendu. Plafond proposé de 200 questions par jour, contre l'abus |
| Choix du modèle | 2 | Un petit modèle par défaut, un modèle plus puissant quand le diagnostic échoue |
| Retour de l'apprenant | 2 | Pouce levé ou baissé sur chaque réponse, signalement d'une réponse fausse |
| Limites affichées | 2 | Le tuteur s'en tient à l'électronique et à la programmation, et rappelle qu'il peut se tromper |

Les questions passent par le serveur : la clé du fournisseur d'IA ne va jamais dans le navigateur.

### Autres usages de l'IA

| Fonction | Phase | Règle |
| --- | --- | --- |
| Pré-tri des contributions | 1 | Chaque tutoriel soumis est classé : publiable, à relire, à refuser. Un administrateur tranche les cas à relire |
| Sous-titres et chapitres | 2 | Proposés à l'auteur à partir de sa voix |
| Questions à choix | 2 | Proposées à l'auteur à partir du contenu du cours. Il les valide une à une |
| Aide à la relecture | 4 | Signale à l'auteur les étapes où les apprenants décrochent ou échouent |

## Comptes, premium et paiement

Le compte est gratuit. Le premium s'achète chez un prestataire qui encaisse à la place de rOOm : aucune donnée de carte ne passe par l'application.

### Compte

| Fonction | Phase | Règle |
| --- | --- | --- |
| Inscription | 0 | E-mail, nom d'utilisateur et mot de passe. Connexion immédiate |
| Vérification de l'e-mail | 0 | Par un lien traité dans l'application. Exigée pour publier et commenter |
| Mot de passe oublié | 0 | Du début à la fin dans l'application |
| Réglages | 0 | Nom, nom d'utilisateur, avatar, présentation, e-mail, mot de passe, langue |
| Envoi des e-mails | 0 | Un service d'envoi configuré, des modèles en anglais et en français |
| Suppression du compte | 0 | Par l'utilisateur lui-même, après confirmation |
| Connexion Google et GitHub | 1 | En un clic. Les boutons Microsoft sont retirés |
| Export des données | 1 | L'utilisateur télécharge ses montages, ses essais et sa progression |

### Premium

| Fonction | Phase | Règle |
| --- | --- | --- |
| Offres | 2 | 9 € par mois ou 84 € par an. Prix à tester |
| Achat | 2 | Par carte, sur la page de paiement du prestataire, ouverte depuis rOOm |
| Activation | 2 | Le prestataire prévient rOOm, qui ouvre les droits premium sans délai |
| Gestion | 2 | Changer de formule, résilier et retrouver ses factures sur le portail du prestataire |
| Résiliation | 2 | Les droits restent ouverts jusqu'à la fin de la période payée |
| Paiement échoué | 2 | 7 jours de grâce avec rappel par e-mail, puis retour au compte gratuit |
| Remboursement | 2 | Il ferme les droits premium aussitôt |
| Retour au gratuit | 2 | Rien n'est supprimé. Les contenus premium se ferment, la progression et les certificats obtenus sont gardés |
| Tarif régional | 4 | Prix ajusté au pays de l'acheteur |

En phase 3, une école achète des places sur facture. L'enseignant invite ses élèves, qui reçoivent les droits premium tant que l'abonnement de la classe court.

## Communauté, auteurs et modération

Tout compte vérifié publie gratuitement dans la Communauté. Seuls rOOm et les auteurs invités publient dans le catalogue officiel.

### Publier dans la Communauté

| Fonction | Phase | Règle |
| --- | --- | --- |
| Qui publie | 1 | Tout compte dont l'e-mail est vérifié |
| Création | 1 | Un assistant en étapes : informations, montage de départ, enregistrement, points de contrôle, publication. Un brouillon se reprend là où il s'est arrêté |
| Soumission | 1 | Un tutoriel exige un enregistrement. Un montage exige un circuit qui se lance sans erreur |
| Pré-tri | 1 | Automatique. Publiable : en ligne aussitôt. À relire : en attente d'un administrateur. À refuser : renvoyé à l'auteur avec le motif |
| Visibilité | 1 | Public ou non répertorié |
| Limite | 1 | Trois publications par jour et par compte |
| Mise à jour | 1 | L'auteur modifie, dépublie, archive ou supprime ses contenus |
| Tableau de bord | 1 | Ses contenus par statut, avec lectures, cours terminés et avis |

### Auteurs invités

| Fonction | Phase | Règle |
| --- | --- | --- |
| Invitation | 4 | Un administrateur donne le rôle à un compte |
| Publication | 4 | Dans le catalogue officiel, après relecture par un administrateur |
| Rémunération | 4 | Forfait ou partage de revenus, à décider |

### Administration

| Fonction | Phase | Règle |
| --- | --- | --- |
| Rôles | 0 | Donner et retirer les rôles, suspendre un compte |
| Thèmes | 0 | Créer et renommer les thèmes |
| File de relecture | 1 | Contenus à relire et signalements, avec leur motif. Publier, refuser, retirer |
| Catalogue officiel | 1 | Créer cours et parcours, fixer gratuit ou premium, ordonner, mettre en avant |
| Chiffres | 1 | Inscriptions, apprenants actifs, cours lancés et terminés. Membres premium en phase 2 |
| Journal | 1 | Chaque action d'administration est tracée : qui, quoi, quand |

Les règles de contenu et la licence des contributions restent à écrire. Elles relèvent du juridique.

## Modèle de données

Dix-huit objets métier, dont onze nouveaux. Chaque objet d'apprentissage relie un compte à un contenu.

*Diagram: L’apprentissage est entièrement neuf ; le compte et le contenu s’adaptent (modèle de données cible · 18 objets, 11 nouveaux)*

Deux objets disparaissent : l'école et l'espace de travail. Le cours live est gardé (décidé le 25/12/2026). Le cursus devient le parcours, et les technologies deviennent les thèmes.

Le prix d'un cours laisse la place à un accès gratuit ou premium. La note en « j'aime » laisse la place à l'avis.

## Règles métier et droits d'accès

Toutes ces règles s'appliquent sur le serveur, jamais dans le seul navigateur. C'est la principale correction par rapport à l'existant, où la base accepte toute écriture.

| Sujet | Règle |
| --- | --- |
| Lecture d'un cours | Cours gratuit : tout le monde. Cours premium : premier chapitre pour tous, la suite pour les membres premium, les élèves et l'auteur |
| Statuts d'un contenu | Brouillon, en relecture, public, non répertorié, archivé, retiré par l'administration |
| Visibilité | Seul le public apparaît dans le catalogue et les profils. Le non répertorié se lit avec son lien. Un brouillon ne se lit que par son auteur et les administrateurs |
| Publication officielle | Réservée aux administrateurs et, après relecture, aux auteurs invités |
| Publication dans la Communauté | E-mail vérifié, pré-tri passé, trois publications par jour au plus |
| Modification | Seul l'auteur modifie, dépublie, archive ou supprime son contenu. Un administrateur peut le retirer |
| Montages | Publics pour un compte gratuit, privés possibles pour un membre premium. Une copie cite toujours l'auteur d'origine |
| Essais | Visibles de leur seul auteur |
| Progression | Enregistrée pour les comptes connectés. Terminé : tous les points de contrôle validés, ou 95 % de la durée sans point de contrôle |
| Certificat | Parcours terminé, projet final validé, premium actif au moment de la délivrance. Il reste acquis ensuite |
| Tuteur IA | Compte requis. 5 questions par jour en gratuit, plafond de 200 en premium |
| Droits premium | Ouverts par le signal du prestataire de paiement, jamais par une valeur envoyée par le navigateur |
| Commentaires | Compte vérifié, un niveau de réponse. Seul leur auteur les modifie ou les supprime ; un administrateur peut les retirer |
| Nom d'utilisateur | Unique, de 3 à 30 caractères, modifiable |
| Adresse d'un contenu | Tirée du titre, garantie unique |
| Compte | Mot de passe de 8 caractères au moins. L'adresse e-mail n'est jamais visible des autres utilisateurs |
| Suppression d'un compte | Ses contenus, ses essais et sa progression sont supprimés avec lui |
| Enregistrement | 512 Mo au plus. Durée conseillée d'un cours : 5 à 15 minutes |
| Compilation | Limites proposées : programme de 100 Ko, 10 secondes de calcul, 20 compilations par minute et par compte |

## Exigences techniques et contraintes

Le serveur s'allège : plus d'environnement de code par cours, seulement une application, une base, un stockage et un service de compilation.

| Sujet | Exigence |
| --- | --- |
| Navigateurs | Dernières versions de Chrome, Edge, Firefox et Safari sur ordinateur pour l'atelier. Catalogue et lecture sur tablette et téléphone |
| Débit | Un cours pèse environ 1 Mo par minute, presque entièrement la voix. Mesure de l'enregistreur actuel : 283 Ko pour 16,6 secondes |
| Simulation | Dans le navigateur, sans serveur. Un Arduino Uno en temps réel sur un ordinateur portable courant |
| Compilation | Un service sans état, isolé et sans accès au réseau. Résultat mis en cache par empreinte du programme. Réponse visée en moins de 5 secondes |
| Stockage | Comptes, contenus et progression dans la base. Enregistrements et voix dans le stockage de fichiers |
| Ce qui disparaît | Les espaces de travail Kubernetes, les terminaux, le canal temps réel de l'IDE et les 14 modèles de langage |
| Sécurité de la base | Des règles d'accès par type de donnée. Aucune écriture sans compte, aucune adresse e-mail lisible, statut, rôle et prix validés par le serveur |
| Secrets | Hors du dépôt. Les identifiants d'administration du fichier d'exemple sont changés |
| IA | Appels faits par le serveur, quota par compte, suivi du coût par membre |
| Paiement | Signaux du prestataire vérifiés par leur signature. Aucune donnée de carte dans rOOm |
| E-mails | Un service d'envoi configuré, des modèles en anglais et en français |
| Langues | Interface en anglais par défaut et en français. Chaque cours déclare sa langue |
| Accessibilité | Sous-titres, lecteur pilotable au clavier, contrastes suffisants |
| Sauvegardes | Quotidiennes pour la base et le stockage, avec un essai de restauration avant la bêta |
| Tests automatisés | Sur le rejeu d'un enregistrement, les vérifications des points de contrôle et les droits d'accès |
| Préproduction | Un environnement semblable à la production, où chaque version passe avant sa mise en ligne |
| Mesure | Les erreurs du navigateur et du serveur, et les chiffres d'audience : inscriptions, apprenants actifs, passages au premium |
| Licences | avr8js et éléments Wokwi : MIT. Blockly : Apache 2.0. [arduino-cli](https://github.com/arduino/arduino-cli), pressenti pour la compilation : GPL-3.0, usage sur un serveur commercial à valider |

Une hypothèse reste à confirmer par l'audit du dépôt en phase 0 : l'application web, la base PocketBase et le stockage de fichiers actuels sont conservés.

Deux briques sont repérées pour la suite. [EEcircuit](https://github.com/eelab-dev/EEcircuit), sous licence MIT, fait tourner le simulateur ngspice dans le navigateur et peut porter le calcul électrique complet. Le téléversement sur une vraie carte passe par le port série du navigateur, présent dans Chrome et Edge et, depuis sa [version 151](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/), dans Firefox.

## Ce qui change par rapport à l'existant

Les comptes, le catalogue et le principe de l'enregistrement restent. L'IDE généraliste et ses serveurs s'en vont. L'atelier, les points de contrôle, le tuteur et le paiement sont neufs.

| Élément | Devenir | Ce qu'il faut faire |
| --- | --- | --- |
| Comptes et connexion | Gardé, corrigé | Vérification d'e-mail et mot de passe oublié traités dans l'application, envoi des e-mails, connexion Google et GitHub |
| Catalogue, recherche, filtres | Gardé, adapté | Deux rayons, thèmes à la place des technologies, pagination. La colonne « Top », qui n'était pas un classement, est retirée |
| Commentaires | Gardé | Le bouton « j'aime », défectueux, est retiré |
| Suivre un utilisateur | Gardé | Rien à changer à la bêta |
| Langues | Gardé, complété | Tous les écrans traduits en anglais et en français |
| Enregistreur | Gardé, étendu | Capter le montage et les blocs, la frappe avec sa position et ses suppressions, une vraie pause, les chapitres, un envoi fiable |
| Lecteur | Gardé, corrigé | Instantanés pour se déplacer, vitesse de lecture, positions indépendantes de la fenêtre |
| Reprise en main | Refait | Une copie de l'état dans le navigateur de l'apprenant, enregistrée sous son compte, à la place de l'espace partagé de l'instructeur |
| Cursus | Adapté | Il devient le parcours, réservé au catalogue officiel, avec un projet final |
| Prix d'un cours | Remplacé | Un cours est gratuit ou premium. Le prix par cours disparaît |
| Note d'un cours | Remplacé | Avis « utile » ou « pas utile » |
| Écoles | Retiré | Chaque école devient le profil d'auteur de son propriétaire : nom, description, logo |
| Cours live | Fait | Séance suivie en direct dans l'atelier : voix, questions, essai sur une copie, main donnée, montage d'un élève partagé, puis brouillon à publier (25/12/2026) |
| IDE multi-langage et terminaux | Retiré | Remplacés par l'atelier : éditeur C++ Arduino, blocs, moniteur série |
| Espaces de travail Kubernetes | Retiré | Remplacés par la simulation dans le navigateur et le service de compilation |
| Progression | Nouveau | Voir Catalogue, parcours et progression |
| Points de contrôle | Nouveau | Voir Cours rejouables |
| Tuteur IA | Nouveau | Voir Tuteur IA |
| Premium et paiement | Nouveau | Voir Comptes, premium et paiement |
| Administration et modération | Nouveau | Dans l'application, et plus dans la console de la base |
| Accueil, À propos, Contact, conditions d'utilisation | À réécrire | Elles annoncent aujourd'hui des fonctions absentes. Les conditions relèvent du juridique |
| Cours de programmation déjà publiés | À décider | Ils ne se rejouent pas dans l'atelier : les archiver ou les supprimer |

## Questions à trancher

Ces décisions vous reviennent. Les quatre premières conditionnent la phase 1.

- [x] Voix des cours : enregistrée par l'instructeur, pas de voix de synthèse (décidé le 25/12/2026).
- [ ] Sujet du premier cours gratuit et du premier parcours premium.
- [ ] Électricité à la bêta : avertissements simples, comme décrit ici, ou calcul complet des tensions et des courants dès le départ ?
- [ ] Plaque d'essai : imposée dans tous les cours, ou câblage direct permis pour les premiers pas ?
- [ ] Cours de programmation déjà publiés : archiver ou supprimer ?
- [x] Lecture seule sur téléphone : suffisante, pas d'atelier tactile (décidé le 25/12/2026).
- [ ] Plafond du tuteur en premium : 200 questions par jour ?
- [ ] Limite de trois publications par jour dans la Communauté : la bonne mesure ?
- [ ] Durée de conservation des échanges avec le tuteur IA.
- [ ] Juridique : âge minimum et comptes de mineurs.
- [ ] Juridique : licence des contributions et règles de contenu de la Communauté.
- [ ] Juridique : conditions de remboursement du premium.
- [ ] Juridique : usage d'arduino-cli, sous GPL-3.0, sur un serveur commercial.

## Sources

Pages consultées le 27 novembre 2026 pour les briques techniques.

- [avr8js](https://github.com/wokwi/avr8js) : émulateur du processeur AVR, licence MIT, processeur seul
- [Éléments Wokwi](https://www.github.com/wokwi/wokwi-elements) : dessin des composants, licence MIT, sans simulation
- [Blockly](https://blockly.com/) : programmation par blocs, licence Apache 2.0
- [arduino-cli](https://github.com/arduino/arduino-cli) : compilation en ligne de commande, licence GPL-3.0
- [EEcircuit](https://github.com/eelab-dev/EEcircuit) : ngspice dans le navigateur, licence MIT
- [Web Serial dans Firefox 151](https://hacks.mozilla.org/2026/05/web-serial-support-in-firefox/) : port série depuis le navigateur
- [arduino-web-uploader](https://github.com/rafaelaroca/snek-web-uploader) : téléversement sur Arduino Uno depuis une page web, licence MIT
