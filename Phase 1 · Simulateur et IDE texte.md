# Phase 1 — Simulateur Arduino et IDE texte

Dec 1, 2026 · @Serigne Saliou Mbacké Mbaye

Premier lot de la phase 1 : un atelier où l'on monte un circuit autour d'un Arduino Uno, où l'on écrit son programme en C++ et où on le voit tourner, sans rien installer. Tout le reste de la phase 1 s'appuie sur lui.

Cet onglet détaille ce que Cible : école d'électronique décrit à grands traits dans sa section Atelier.

## Périmètre

Ce lot livre l'atelier seul : on y monte, on y programme et on y simule, mais on n'y suit pas encore de cours.

| Dans ce lot | Hors de ce lot, décrit dans l'onglet Cible |
| --- | --- |
| Plan de travail avec Arduino Uno et plaque d'essai | Programmation par blocs |
| Onze composants et leur comportement simulé | Enregistrement et lecture des cours |
| Éditeur de programme en C++ Arduino | Points de contrôle |
| Service de compilation | Catalogue, comptes, progression |
| Simulation dans le navigateur et moniteur série | Tuteur IA |
| Sauvegarde et partage d'un montage | ESP32, WiFi, téléversement sur une vraie carte |

Deux contraintes viennent des lots suivants et s'imposent dès celui-ci :

- **Un montage se décrit action par action.** Chaque geste d'édition est une action nommée, que l'enregistreur de cours pourra capter et rejouer.
- **La simulation est reproductible.** Le même montage, le même programme et les mêmes gestes donnent le même résultat à chaque lecture.

## Montage

Un montage tient sur un plan de travail quadrillé : une carte Arduino Uno, une plaque d'essai, des composants et des fils.

### Plan de travail

| Élément | Règle |
| --- | --- |
| Grille | Pas de 2,54 mm, celui des trous de la plaque d'essai. Tout s'aligne dessus ; les positions sont des nombres entiers de pas |
| Vue | Zoom de 25 % à 400 %, déplacement à la souris ou au pavé tactile, bouton « Ajuster à l'écran » |
| Carte | Une Arduino Uno par montage, toujours présente, déplaçable, non supprimable |
| Plaque d'essai | 400 points. Trente rangées numérotées, chacune faite de deux groupes de cinq trous reliés (a à e, f à j) que la rainure centrale sépare. Quatre rails de 25 trous, reliés chacun sur toute sa longueur |
| Taille d'un montage | 60 composants et 120 fils au plus (limites proposées) |

### Connexions

Un point de connexion est une broche de la carte, un trou de la plaque ou une patte de composant.

| Règle | Détail |
| --- | --- |
| Tracer un fil | Deux clics relient deux points. Un clic sur le plan pendant le tracé pose un coude ; Échap annule |
| Enficher | Un composant s'enfiche quand toutes ses pattes tombent sur des trous libres. À moitié posé, il revient à sa place |
| Un fil par point | Un trou reçoit une patte ou un fil ; une broche de la carte ou une patte hors plaque reçoit un fil. Comme sur le vrai matériel |
| Couleur du fil | Rouge depuis le 5 V ou un rail +, noir depuis GND ou un rail −, sinon la couleur suivante d'une palette. Modifiable |
| Points reliés | Survoler un point met en évidence tous ceux qui lui sont reliés |

La règle « un fil par point » oblige à passer par les rails, comme avec le kit. Un montage simulé se refait alors à l'identique sur la table.

### Édition

| Action | Geste |
| --- | --- |
| Ajouter un composant | Le glisser depuis la palette |
| Déplacer | Glisser, ou flèches du clavier pour un pas. Les fils attachés aux pattes suivent ; déplacer la plaque emporte les composants enfichés |
| Pivoter | Touche R, par quarts de tour |
| Régler | Panneau du composant sélectionné : couleur, valeur, adresse |
| Supprimer | Touche Suppr. Les fils attachés aux pattes partent avec le composant |
| Modifier un fil | Glisser une extrémité vers un autre point, glisser un coude, changer la couleur |
| Sélectionner plusieurs éléments | Maj + clic, ou cadre tracé à la souris |
| Copier, coller, dupliquer | Ctrl ou Cmd + C, V, D |
| Annuler, rétablir | Ctrl ou Cmd + Z, et Maj + Z. Cent niveaux au moins, séparés de l'historique du programme |

Chaque ligne est une action nommée, inscrite avec ses paramètres dans un journal. L'enregistreur de cours captera ce journal dans le lot suivant.

Pendant la simulation, le montage est figé. Seuls restent les gestes de simulation : appuyer, tourner, régler un capteur.

### Contrôles avant lancement

| Contrôle | Effet |
| --- | --- |
| 5 V et GND reliés directement | Bloquant : pas de lancement, les points fautifs sont mis en évidence |
| Programme vide ou de plus de 100 Ko | Bloquant |
| Patte de composant reliée à rien | Avertissement |
| Servo, capteur ou écran sans alimentation | Avertissement |
| Composant sur les broches 0 ou 1 alors que le programme utilise Serial | Avertissement : ces broches portent la liaison série |
| Deux écrans à la même adresse I2C | Avertissement |

Un avertissement n'empêche pas de lancer. Il s'affiche dans le panneau Problèmes et sur le composant concerné.

## Composants

Le lot livre la carte, la plaque d'essai et onze composants. Chacun a des broches nommées, des réglages, parfois un geste pendant la simulation, et un effet visible.

| Composant | Broches | Réglages et gestes | Ce que l'on voit ou entend |
| --- | --- | --- | --- |
| Arduino Uno | 0 à 13, A0 à A5, 5V, 3.3V, trois GND. VIN, AREF, IOREF et RESET sont dessinées mais inertes | En simulation : le bouton de réinitialisation relance le programme | Voyant d'alimentation, voyant « L » de la broche 13, voyants TX et RX |
| Plaque d'essai | 400 points |  | Trous reliés mis en évidence au survol |
| LED | Anode, cathode | Au montage : rouge, verte, jaune ou bleue | Luminosité selon le courant ; en PWM, selon le rapport cyclique |
| LED RGB | Rouge, verte, bleue, commune | Au montage : cathode commune ou anode commune | Mélange des trois couleurs |
| Résistance | Deux pattes | Au montage : de 1 Ω à 10 MΩ, 220 Ω par défaut | Anneaux de couleur selon la valeur |
| Bouton poussoir | Quatre pattes, reliées deux à deux | Au montage : couleur, rebonds simulés ou non. En simulation : appui le temps du clic, Maj + clic pour le verrouiller | Bouton enfoncé |
| Potentiomètre | Deux extrémités et un curseur | Au montage : valeur totale, 10 kΩ par défaut. En simulation : rotation de 0 à 100 % | Position du bouton |
| Buzzer piézo | +, − |  | Son à la fréquence du signal ; ondes dessinées autour du buzzer |
| Photorésistance | Deux pattes | En simulation : curseur de lumière | Niveau de lumière affiché |
| Capteur TMP36 | +Vs, Vout, GND | En simulation : curseur de −40 à 125 °C, 25 °C au départ | Température affichée |
| Servomoteur SG90 | GND, V+, signal |  | Bras entre 0° et 180° |
| Capteur HC-SR04 | VCC, Trig, Echo, GND | En simulation : curseur de 2 à 400 cm | Distance affichée |
| Écran LCD 16×2 I2C | GND, VCC, SDA, SCL | Au montage : adresse I2C, 0x27 par défaut | Texte, curseur, rétroéclairage |

L'état de départ d'un geste se règle aussi au montage : position du potentiomètre, lumière, température, distance. Il fait partie du montage enregistré.

### Comportement simulé

L'émulateur ne fournit aucun composant externe : le comportement de chacun est à écrire.

| Composant | Modèle |
| --- | --- |
| LED | Diode à seuil : elle conduit au-delà d'environ 2 V en rouge, jaune et vert, 3 V en bleu (valeurs typiques, à ajuster). Au-delà de 20 mA, le courant recommandé par broche de l'Uno, un avertissement s'affiche |
| LED RGB | Trois LED qui partagent une patte |
| Résistance | Loi d'Ohm |
| Bouton poussoir | Interrupteur fermé pendant l'appui. Avec les rebonds : quelques basculements dans les premières millisecondes |
| Potentiomètre | Deux résistances en série de somme constante ; le curseur est leur point commun |
| Buzzer piézo | Le son suit la fréquence mesurée entre ses pattes. Un niveau fixe ne produit aucun son |
| Photorésistance | Résistance qui baisse quand la lumière monte, d'environ 1 MΩ dans le noir à 1 kΩ en pleine lumière (courbe à fixer) |
| TMP36 | Tension de sortie de 0,5 V plus 10 mV par degré, soit 0,75 V à 25 °C. Alimentation de 2,7 à 5,5 V |
| Servomoteur SG90 | L'angle suit la largeur de l'impulsion reçue : 544 µs pour 0°, 2 400 µs pour 180° avec la bibliothèque Servo. Le bras tourne à vitesse limitée (environ 0,1 s pour 60°, à vérifier) |
| HC-SR04 | Une impulsion d'au moins 10 µs sur Trig déclenche une mesure. Echo passe alors à l'état haut pendant 58 µs par centimètre |
| Écran LCD | Circuit PCF8574 à l'adresse choisie, qui pilote un contrôleur HD44780 en mode 4 bits. Huit caractères personnalisés |

Valeurs tirées de la fiche du [TMP36](https://www.analog.com/en/products/tmp36.html) et de son [guide Adafruit](https://learn.adafruit.com/tmp36-temperature-sensor/overview), de la fiche du [HC-SR04](https://cse.unl.edu/%7Ejfalkinburg/cse_courses/2019/236/HC-SR04.pdf), de la référence de la [bibliothèque Servo](https://ccrma.stanford.edu/%7Efgeorg/250a/lab2/arduino-0019/reference/ServoAttach.html) et de la page [LCD1602 de Wokwi](https://docs.wokwi.com/parts/wokwi-lcd1602).

## Format d'un montage

Un montage s'enregistre comme un seul document JSON : les composants, les fils et le programme. Le même document sert à la sauvegarde, au partage et, plus tard, au point de départ d'un cours.

```json
{
  "format": 1,
  "parts": [
    { "id": "uno", "type": "arduino-uno", "x": 0, "y": 0, "rot": 0 },
    { "id": "bb1", "type": "breadboard-400", "x": 0, "y": -24, "rot": 0 },
    { "id": "led1", "type": "led", "x": 11, "y": -23, "rot": 0, "props": { "color": "red" } },
    { "id": "r1", "type": "resistor", "x": 12, "y": -22, "rot": 0, "props": { "ohms": 220 } }
  ],
  "wires": [
    { "id": "w1", "from": "uno:13", "to": "bb1:a12", "color": "green", "bends": [] },
    { "id": "w2", "from": "bb1:a17", "to": "uno:GND.1", "color": "black", "bends": [[16, -8]] }
  ],
  "code": {
    "mode": "text",
    "text": "void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);\n}\n"
  }
}
```

Dans cet exemple, la plaque est posée en (0, −24) : c'est la position de son trou a1, et la rangée 12 se trouve donc en x = 11. La LED occupe les trous b12 et b13, la résistance va de c13 à c17.

| Champ | Règle |
| --- | --- |
| `format` | Version du format. Un montage ancien est converti à l'ouverture, jamais refusé |
| `id` | Unique dans le montage, stable, jamais réattribué après une suppression. Les enregistrements de cours s'y référeront |
| `type` | Type de composant. Son empreinte, c'est-à-dire la position de ses pattes, ne change plus une fois publiée |
| `x`, `y`, `rot` | Position de l'origine du composant en pas de grille, nombres entiers. L'origine est sa première patte ; pour la plaque, le trou a1. Rotation de 0, 90, 180 ou 270 degrés |
| `props` | Réglages du composant et état de départ de ses gestes |
| `from`, `to` | Un point de connexion : identifiant du composant, deux-points, nom de la broche. Exemples : `uno:A0`, `uno:GND.1`, `bb1:a12`, `led1:A` |
| `bends` | Coudes du fil, en pas de grille |
| `code` | Le programme : son mode, `text` dans ce lot, et son texte |

Quatre règles complètent le format :

- **Nom des trous.** Un trou se nomme par sa lettre et sa rangée : `a12`. Les rails se nomment `tp` et `tn` en haut, `bp` et `bn` en bas, suivis du numéro du trou : `tp3`.
- **Enfichage déduit.** L'enfichage ne s'enregistre pas. Une patte est enfichée quand elle occupe exactement le pas d'un trou.
- **Fiche à part.** Le nom, l'auteur et les dates appartiennent à la fiche du montage dans la base, pas à ce document.
- **Taille.** 200 Ko au plus, dont 100 Ko pour le programme (limite proposée).

Tout ce qui détermine la simulation est dans ce document. Deux lancements du même document, avec les mêmes gestes, donnent le même résultat.

## IDE texte

L'éditeur sert à écrire un programme Arduino en C++, dans un seul fichier par montage, et à comprendre ses erreurs sans quitter la page.

| Fonction | Règle |
| --- | --- |
| Langage | C++ Arduino. Un fichier par montage, 100 Ko au plus |
| Programme de départ | `setup()` et `loop()` vides, avec une ligne de commentaire chacune |
| Confort d'écriture | Coloration du C++ et des mots Arduino (`HIGH`, `OUTPUT`, `A0`), indentation automatique de 2 espaces, fermeture des parenthèses et des accolades, numéros de ligne |
| Complétion | Liste fixe : les fonctions Arduino et celles des bibliothèques fournies, avec leur signature et une ligne d'aide. Pas d'analyse du code |
| Recherche | Rechercher et remplacer dans le programme |
| Raccourcis | Lancer : Ctrl ou Cmd + Entrée. Commenter une ligne : Ctrl ou Cmd + / |
| Erreurs | Après une compilation ratée : ligne soulignée, message en clair, message d'origine du compilateur à la demande. Un clic dans le panneau Problèmes mène à la ligne |
| Exemples | Un montage d'exemple par composant du lot, circuit et programme. Il s'ouvre comme une copie |
| Bibliothèques | Jeu fixe : Servo et LiquidCrystal I2C, plus Wire et EEPROM, livrées avec le cœur Arduino. Toute autre inclusion donne un message qui liste les bibliothèques disponibles |
| Sauvegarde | Automatique, 1 s après la dernière frappe, pour un compte connecté |
| Téléchargement | Fichier .ino, à ouvrir dans l'IDE Arduino |
| Pendant la simulation | Le programme reste modifiable. Celui qui tourne est celui du lancement ; le bouton devient « Relancer » |
| Apparence | Thème clair ou sombre, taille du texte réglable |

L'éditeur actuel de rOOm couvre déjà la coloration, les thèmes et la sauvegarde après 1 s. Il est repris tel quel si l'audit du dépôt le confirme.

Hors de ce lot : plusieurs fichiers, installation libre de bibliothèques, complétion par analyse du code, explication des erreurs par le tuteur IA.

## Compilation

Le programme est compilé sur le serveur par un service isolé, qui renvoie soit le binaire, soit la liste des erreurs. C'est le seul moment où l'atelier a besoin du réseau.

### Trajet d'un programme

1. Le navigateur envoie le programme au serveur d'application.
2. Le serveur vérifie le quota et la taille, puis calcule l'empreinte du programme.
3. Si l'empreinte est connue, il renvoie le résultat gardé en cache.
4. Sinon il appelle le service de compilation, qui lance arduino-cli pour la carte Uno dans un conteneur isolé.
5. Le résultat revient au navigateur : le binaire au format Intel HEX et ses tailles, ou les erreurs.
6. Le navigateur charge le binaire dans le processeur simulé et démarre.

### Contrat du service

La demande porte la carte et le programme :

```json
{ "board": "uno", "code": "void setup() { }\nvoid loop() { }\n" }
```

La réponse en cas de succès :

```json
{
  "ok": true,
  "hex": ":100000000C945C000C946E00…",
  "flash": { "used": 924, "max": 32256 },
  "ram": { "used": 9, "max": 2048 },
  "warnings": [],
  "cached": false
}
```

La réponse en cas d'erreur :

```json
{
  "ok": false,
  "errors": [
    { "line": 7, "column": 3, "code": "missing-semicolon", "raw": "expected ';' before '}' token" }
  ]
}
```

Les valeurs sont des exemples. Le plafond de 32 256 octets est la mémoire de programme de l'Uno, 32 Ko, moins les 0,5 Ko du chargeur de démarrage.

| Sujet | Règle |
| --- | --- |
| Outil | arduino-cli avec le cœur `arduino:avr`, carte `arduino:avr:uno`. Version figée ; elle entre dans l'empreinte |
| Cœur précompilé | Le cœur Arduino est compilé une fois dans l'image du service. Seul le programme de l'apprenant est compilé à chaque demande |
| Isolation | Conteneur sans réseau et sans secret, utilisateur sans privilège, fichiers en lecture seule hors d'un dossier temporaire détruit après chaque demande |
| Limites | Programme de 100 Ko au plus, 10 s de compilation, un cœur de processeur et 512 Mo de mémoire (ces deux derniers proposés) |
| Quotas | 20 compilations par minute et par compte. Pour un visiteur, 10 par minute et par adresse IP (proposé) |
| Cache | Clé : empreinte SHA-256 de la carte, de la version de l'outil et du programme. Succès et erreurs sont gardés 30 jours (proposé) |
| Délais visés | Moins de 5 s sans cache, moins de 1 s avec |
| Sans état | Le service ne garde ni compte ni programme. Seul le serveur d'application peut l'appeler ; il n'est pas joignable depuis Internet |
| Panne | Service injoignable ou délai dépassé : message clair et bouton pour réessayer. Le montage reste intact |

Le programme d'un apprenant est une entrée hostile : une inclusion peut viser un fichier du serveur, un programme piégé peut épuiser la mémoire. L'isolation et les limites répondent à ces deux cas.

Un cours fait compiler le même programme à tous ses apprenants : le cache en sert la plupart sans recompiler.

### Erreurs en clair

Le service renvoie un code d'erreur stable et le message d'origine. Le navigateur affiche le message en clair dans la langue de l'apprenant, en anglais ou en français.

| Message du compilateur | Message affiché |
| --- | --- |
| `expected ';' before …` | Il manque un point-virgule à la fin de l'instruction précédente |
| `'x' was not declared in this scope` | Le nom « x » est inconnu ici : variable non déclarée ou faute de frappe |
| `expected '}' at end of input` | Il manque une accolade fermante |
| `expected ')' before …` | Il manque une parenthèse fermante |
| `X.h: No such file or directory` | La bibliothèque X n'est pas disponible. Suit la liste des bibliothèques fournies |
| `too few arguments to function …` | Il manque une valeur dans l'appel de cette fonction |
| `undefined reference to 'setup'` | Le programme doit contenir `setup()` et `loop()` |
| `stray '\342' in program` | Caractère interdit, souvent un guillemet copié depuis un document |
| `lvalue required as left operand of assignment` | Affectation impossible ici. Pour comparer deux valeurs, écrire `==` |
| `Sketch too big` | Le programme dépasse la mémoire de la carte |

Trois règles accompagnent cette table :

- **Bonne ligne.** Le compilateur signale un point-virgule manquant sur la ligne suivante. Le marqueur est ramené sur la ligne de l'instruction incomplète.
- **Repli.** Un message sans traduction s'affiche tel quel.
- **Table vivante.** Ces dix messages sont un point de départ, écrit de mémoire et à vérifier sur le compilateur réel. La table s'étoffe avec les erreurs rencontrées pendant la bêta.

## Simulation

Le binaire compilé tourne dans le navigateur sur un ATmega328P émulé. rOOm y ajoute le monde extérieur : les fils, les composants et le temps.

### La carte simulée

| Caractéristique | Valeur |
| --- | --- |
| Processeur | ATmega328P à 16 MHz |
| Mémoire | 32 Ko de programme dont 0,5 Ko de chargeur de démarrage, 2 Ko de mémoire vive, 1 Ko d'EEPROM |
| Entrées et sorties | 14 broches numériques, dont 6 en PWM (3, 5, 6, 9, 10, 11), et 6 entrées analogiques sur 10 bits |
| Courant par broche | 20 mA recommandés, 40 mA à ne jamais dépasser |
| Résistance de rappel interne | 20 à 50 kΩ, déconnectée par défaut |
| Broches particulières | Liaison série sur 0 et 1, interruptions sur 2 et 3, I2C sur A4 et A5, LED intégrée sur 13 |

Valeurs de la [fiche technique de l'Uno R3](https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf) et de ses [caractéristiques détaillées](https://assets.alliedelec.com/v1666346725/Datasheets/1fc4e705fd6603c4514361ceec13cc09.pdf).

### Ce que l'émulateur fournit, ce que rOOm écrit

[avr8js](https://github.com/wokwi/avr8js) émule le processeur et ses périphériques internes, mais aucun composant externe. Le vrai cœur Arduino s'exécute : chaque fonction se comporte comme sur la carte, à condition que le monde extérieur réponde juste.

| Fonctions Arduino | Périphérique émulé | Ce que rOOm fournit |
| --- | --- | --- |
| `pinMode`, `digitalWrite`, `digitalRead` | Ports d'entrée et de sortie | L'état de chaque fil vu par la broche, rappel interne compris |
| `analogRead` | Convertisseur 10 bits, environ 100 µs par lecture | La tension de A0 à A5, issue du calcul électrique |
| `analogWrite` | Minuteurs en PWM : 490 Hz, 980 Hz sur les broches 5 et 6 | La mesure du rapport cyclique, pour la luminosité |
| `delay`, `millis`, `micros` | Minuteur 0 | Rien : le temps découle du nombre de cycles exécutés |
| `tone`, `noTone` | Minuteur 2 | La mesure de la fréquence, puis le son. Pas de note sous 31 Hz et PWM perturbé sur 3 et 11, comme sur la carte |
| `Serial` | Liaison série | Le moniteur série |
| `attachInterrupt` | Interruptions externes des broches 2 et 3 | Les fronts du signal, à l'instant exact |
| `pulseIn` | Boucle de mesure du cœur Arduino | Une impulsion Echo juste à la microseconde |
| Bibliothèque Servo | Minuteur 1 ; PWM coupé sur 9 et 10, comme sur la carte | La mesure de la largeur d'impulsion |
| Bibliothèque Wire | Bus I2C en maître | La réponse de l'écran à son adresse |
| Bibliothèque EEPROM | Mémoire EEPROM | Sa conservation entre deux lancements, tant que le montage reste ouvert |

Wokwi, qui repose sur le même émulateur, [liste ces périphériques comme simulés](https://docs.wokwi.com/parts/wokwi-arduino-uno). Les fréquences et les limites viennent de la référence Arduino : [analogWrite](https://arduino.cc/en/Reference/AnalogWrite), [analogRead](https://arduino.cc/en/Reference/AnalogRead?setlang=en), [tone](https://reference.arduino.cc/reference/en/language/functions/advanced-io/tone), [Servo](https://ccrma.stanford.edu/%7Efgeorg/250a/lab2/arduino-0019/reference/Servo.html).

Hors de ce lot : le comparateur analogique, le bus SPI, qu'aucun composant du lot n'utilise, la référence analogique externe et les modes d'économie d'énergie.

### Le temps

| Règle | Détail |
| --- | --- |
| Une seule horloge | Le nombre de cycles exécutés par le processeur, 16 millions par seconde simulée. Chaque composant date ses événements avec elle, jamais avec l'horloge de l'ordinateur |
| Cadence | À chaque image, la simulation exécute les cycles qui la ramènent au temps réel, 50 ms au plus d'un coup (proposé) |
| Ordinateur trop lent | La simulation ralentit sans rien fausser. L'indicateur de vitesse apparaît sous 95 % pendant plus de 2 s |
| Gestes | Un geste s'applique à un instant simulé précis et s'inscrit au journal avec cet instant. Rejouer le journal redonne la même simulation |
| Hasard | Rebonds et entrées en l'air tirent leurs valeurs d'un générateur à graine fixe |
| Pause automatique | Onglet masqué : pause, reprise au retour. Dix minutes sans interaction : pause, bouton Reprendre |
| Affichage | Processeur et composants tournent hors du fil d'affichage. L'écran se rafraîchit 60 fois par seconde au plus |

### L'électricité

Ce lot calcule les tensions utiles au programme et repère les erreurs de câblage courantes. Il ne remplace pas un simulateur de circuits.

1. **Nœuds.** Au lancement, les points reliés par les fils, les rangées et les rails sont regroupés en nœuds. Le montage étant figé, ce regroupement ne se refait pas.
2. **Calcul.** Un calcul en courant continu donne la tension de chaque nœud. Il part des sources (5 V, 3,3 V, GND, broches en sortie, TMP36), des résistances (résistances, potentiomètre, photorésistance, rappels internes) et des LED.
3. **Déclenchement.** Le calcul se refait quand une entrée change : niveau ou mode d'une broche, bouton, curseur. Ses résultats sont gardés par état : un signal PWM qui alterne entre deux états ne coûte que deux calculs.
4. **Lecture numérique.** Une broche en entrée lit haut ou bas selon les seuils de l'ATmega328P, environ 3 V et 1,5 V sous 5 V (à vérifier dans sa fiche). Entre les deux, elle garde sa valeur.
5. **Signaux rapides.** Les liaisons purement numériques (I2C, Trig, Echo, signal du servo) ne passent pas par le calcul. Leurs fronts vont au composant, datés au cycle près.

| Avertissement | Détection | Effet |
| --- | --- | --- |
| LED sans résistance | Plus de 20 mA dans une LED | Icône sur la LED, ligne dans Problèmes. La simulation continue |
| Broche en surcharge | Plus de 40 mA dans une broche de la carte | Icône sur la broche, ligne dans Problèmes. La simulation continue |
| Court-circuit | 5 V et GND dans le même nœud | Bloquant, avant le lancement |
| Composant à l'envers | LED polarisée en inverse sans avoir jamais conduit ; capteur, servo ou écran alimenté à l'envers | Message d'aide ; le composant reste inactif |
| Entrée en l'air | Broche en entrée, câblée, dont le nœud n'est relié à aucune source | Message d'aide ; la broche lit une valeur instable |

Les condensateurs, diodes, transistors, relais et régulateurs ont été ajoutés ensuite : voir « Composants analogiques ».

### Montages sans carte

La carte se retire du plan de travail. Un montage peut alors s'étudier avec une pile, un interrupteur et un multimètre, sans programme.

| Composant | Règle |
| --- | --- |
| Pile | 1,5, 3, 4,5, 6, 9 ou 12 V, avec sa petite résistance interne. Branchée en court-circuit, elle empêche le lancement |
| Interrupteur | À trois broches, il relie celle du milieu à l'une des deux autres. Il se bascule pendant la simulation |
| Multimètre | Volts, milliampères, ohms et continuité, lus dans le même calcul que le reste. Au-delà de 500 mA son fusible saute ; une mesure en ohms demande un circuit éteint |
| Résistance | Au-delà d'un quart de watt, elle est signalée en surchauffe |

### Composants analogiques

| Composant | Règle |
| --- | --- |
| Diode | Laisse passer dans un seul sens, avec une chute d'environ 0,7 V |
| Diode Zener | Comme une diode, et conduit à l'envers au-delà de sa tension marquée |
| Condensateur | Se charge et se décharge au fil du temps simulé. Un modèle polarisé monté à l'envers est signalé |
| Transistor NPN | Commandé par le courant de sa base. Une base sans résistance est signalée |
| MOSFET | Commandé par la tension de sa grille. Une grille en l'air est signalée |
| Relais | Sa bobine déplace un contact, avec un court délai. Coupée sans diode à ses bornes, elle est signalée |
| Régulateur | Donne une tension fixe tant que son entrée est assez haute ; sinon il le dit |

Deux exercices de plus peuvent être vérifiés : la valeur d'un condensateur, et une lampe qui s'allume dans le noir et s'éteint au jour.

Un exercice peut aussi vérifier l'effet d'un bouton : l'atelier fait tourner le programme à part, appuie une ou plusieurs fois, puis regarde si une broche change d'état ou si un texte arrive au moniteur série. Les appuis sont rapides : un programme bloqué dans un `delay()` en manque.

### Pas à pas

À côté de « Lancer », « Pas à pas » exécute le programme une ligne à la fois, pour comprendre ce qu'il fait.

| Règle | Détail |
| --- | --- |
| Ligne en cours | Surlignée dans le programme. Elle n'a pas encore été exécutée. Entre deux lignes, le temps et le circuit sont figés |
| Commandes | Ligne suivante (F10), lecture lente (une ligne par seconde), continuer à la vitesse normale, s'arrêter à la prochaine ligne |
| Variables | Un onglet à côté du moniteur série donne leur nom, leur type et leur valeur. Un tableau est montré case par case. Ce qui vient de changer ressort |
| Attentes et bibliothèques | `delay(500)` compte pour une ligne. L'intérieur des bibliothèques n'est pas montré |
| Bouton poussoir | Un clic l'enfonce, un autre le relâche : la souris est libre pour avancer |
| Pendant ce temps | Le programme ne se modifie pas |
| Dans un cours | La ligne et les valeurs sont rejouées avec la voix. L'élève qui reprend la main continue à la même ligne, à son rythme |
| Pas disponible | Avec les blocs, sans carte, et pour ceux qui suivent un live |

## Moniteur série

Le moniteur série affiche ce que le programme envoie avec `Serial` et lui transmet ce que l'apprenant tape.

| Fonction | Règle |
| --- | --- |
| Emplacement | Sous l'éditeur, dans le même panneau que Problèmes. Il s'ouvre au premier caractère reçu |
| Affichage | Texte à chasse fixe, défilement automatique débrayable, boutons Effacer et Copier |
| Envoi | Un champ et un bouton Envoyer. Fin de ligne au choix : aucune, saut de ligne (par défaut), retour chariot, les deux |
| Vitesse | Aucun réglage : le moniteur suit la vitesse choisie par `Serial.begin` |
| Rythme d'envoi | Les caractères partent au rythme de la liaison, pour ne pas déborder le tampon de réception de la carte |
| Caractères | UTF-8. Un octet illisible s'affiche par un caractère de remplacement |
| Limites | Les 2 000 dernières lignes sont gardées. L'affichage se rafraîchit 30 fois par seconde au plus (proposé) |
| Lancement et arrêt | Le moniteur se vide au lancement. Il garde son contenu après l'arrêt |

Le traceur de courbes arrive en phase 2.

## Performances et compatibilité

Ces cibles sont des propositions. Elles se mesurent dès la première étape de construction, sur une machine de référence à choisir.

| Sujet | Cible proposée | Mesure |
| --- | --- | --- |
| Vitesse de simulation | 100 % du temps réel sur les montages de référence | Temps simulé rapporté au temps réel, sur 60 s |
| Justesse du temps | Un clignotement d'une seconde dure 1 000 ms à 1 ms près, en temps simulé | Test automatisé |
| Compilation | Moins de 5 s sans cache, moins de 1 s avec, 95 fois sur 100 | Journal du serveur |
| Démarrage | Moins de 1 s entre la réponse du serveur et le premier cycle simulé | Navigateur |
| Ouverture de l'atelier | Utilisable en moins de 3 s avec une connexion de 10 Mbit/s ; 1,5 Mo transférés au plus | Navigateur |
| Fluidité | 60 images par seconde pendant la simulation ; un geste répond en moins de 100 ms | Navigateur |

La compatibilité tient en six règles :

| Sujet | Règle |
| --- | --- |
| Navigateurs | Dernières versions de Chrome, Edge, Firefox et Safari, sur ordinateur |
| Écran | Conçu pour 1 280 × 720, utilisable dès 1 024 px de large |
| Tablette et téléphone | Atelier non proposé dans ce lot ; un message l'explique |
| Hors connexion | Une fois le binaire reçu, la simulation tourne sans réseau |
| Langues | Anglais par défaut et français, messages d'erreur compris |
| Clavier | Barre d'outils, éditeur et moniteur utilisables au clavier. Le câblage demande une souris dans ce lot |

## Critères d'acceptation

Le lot est accepté quand les quatorze montages de référence passent, chacun vérifié par un test automatisé. Les douze premiers deviennent les exemples de l'éditeur.

| N° | Montage | Programme | Résultat attendu |
| --- | --- | --- | --- |
| 1 | Carte seule | La LED 13 clignote : 500 ms allumée, 500 ms éteinte | Période de 1 000 ms à 1 ms près sur la broche 13 |
| 2 | LED rouge et 220 Ω sur la broche 9 | Variation de luminosité par `analogWrite` | Rapport cyclique égal à la valeur écrite sur 255, à 1 % près. Fréquence de 490 Hz à 2 % près |
| 3 | LED RGB et trois résistances sur 9, 10 et 11 | Rouge, vert, bleu, puis blanc | La couleur affichée suit chaque étape |
| 4 | Bouton sur la broche 2 en `INPUT_PULLUP` | La LED 13 suit le bouton | À l'appui, la broche 2 lit LOW et la LED s'allume en moins de 1 ms simulée |
| 5 | Bouton sur la broche 2 | Compteur par `attachInterrupt`, envoyé sur `Serial` | Dix appuis sans rebond : le moniteur affiche 10 |
| 6 | Potentiomètre sur A0 | `analogRead` envoyé sur `Serial` | Curseur à 0, 50 et 100 % : 0, 511 ou 512, 1023 |
| 7 | Photorésistance et 10 kΩ en pont diviseur sur A0 | Une LED s'allume sous un seuil de lumière | La LED bascule quand le curseur de lumière franchit le seuil |
| 8 | TMP36 sur A0 | Température calculée, envoyée sur `Serial` | Curseur à 25 °C : 25 °C affichés à 1 °C près |
| 9 | Buzzer sur la broche 8 | `tone` à 440 Hz pendant 1 s | Fréquence mesurée de 440 Hz à 1 % près, durée de 1 s à 1 % près. Le son se vérifie à l'oreille |
| 10 | Servo sur la broche 9 | Balayage de 0° à 180° | Impulsions de 544 à 2 400 µs. Bras à 0°, 90° et 180°, à 1° près |
| 11 | HC-SR04, Trig sur 7 et Echo sur 6 | Distance par `pulseIn`, envoyée sur `Serial` | Curseur à 10, 100 et 400 cm : distance affichée à 1 cm près |
| 12 | Écran LCD sur A4 et A5 | « Hello, world! » en première ligne, compteur en seconde | Texte exact aux bonnes positions, rétroéclairage allumé |
| 13 | Carte seule | Programme où il manque un point-virgule | Pas de lancement. Message en clair sur la ligne de l'instruction incomplète |
| 14 | LED sur la broche 13 sans résistance, puis 5 V relié à GND | Clignotement | Avertissement « LED sans résistance », puis lancement refusé pour court-circuit |

Cinq critères portent sur l'ensemble :

- **Tests sans écran.** Les quatorze tests tournent sans navigateur, à chaque modification du code : le cœur de la simulation ne dépend pas de l'affichage.
- **Reproductibilité.** Deux exécutions du même montage avec le même journal de gestes donnent la même sortie série, octet pour octet.
- **Vitesse.** Les douze exemples tournent à 100 % du temps réel sur la machine de référence.
- **Sauvegarde et partage.** Un montage enregistré puis rouvert est identique. Son lien public s'ouvre en lecture et permet d'en faire une copie.
- **Service de compilation.** Une inclusion visant un fichier du serveur, un programme trop long à compiler et un programme trop gourmand en mémoire sont refusés proprement.

## Ordre de construction

Le lot se construit en sept étapes, chacune livrée en préproduction et utilisable seule. L'ensemble est estimé entre 8,5 et 12 semaines, à 36 heures par semaine.

| Étape | Ce qu'elle livre | Ce qu'elle démontre | Durée estimée |
| --- | --- | --- | --- |
| 1 | La chaîne la plus courte : service de compilation, processeur émulé, carte seule, éditeur minimal, Lancer et Arrêter | Un vrai programme se compile et s'exécute. Premières mesures de vitesse et de délai | 1 à 2 semaines |
| 2 | Le plan de travail : plaque d'essai, placement, fils, édition, annulation, format du montage. LED, résistance, bouton et calcul électrique | Un circuit monté à la main réagit au programme | 2 à 3 semaines |
| 3 | L'IDE : erreurs en clair sur la bonne ligne, complétion, exemples. Le moniteur série dans les deux sens | On écrit, on se trompe, on comprend, on corrige | 1 semaine |
| 4 | L'analogique : potentiomètre, photorésistance, TMP36, PWM, LED RGB, avertissements | Les tensions lues par le programme sont justes | 1 à 1,5 semaine |
| 5 | Les composants à temps précis : buzzer et son, servo, ultrasons | Le temps simulé est juste à la microseconde | 1 à 1,5 semaine |
| 6 | Le bus I2C et l'écran LCD | Un protocole complet fonctionne | 1 semaine |
| 7 | Sauvegarde, liste des montages, partage, anglais et français, tests de référence automatisés, passe sur les quatre navigateurs | Le lot est prêt pour les apprenants | 1,5 à 2 semaines |

Trois précisions :

- **Durées.** Ce sont des estimations, à recaler après l'étape 1, qui donne les premières mesures réelles.
- **Phase 0.** Les étapes 1 à 6 ne dépendent pas des comptes : l'atelier se construit comme un module autonome, en parallèle de la phase 0. L'étape 7 attend ses rôles et ses règles d'accès.
- **Accord.** Chaque étape se termine par une démonstration en préproduction et l'accord du fondateur avant la suivante.

La phase 1 est annoncée entre 4 et 6 mois. Ce lot en prend environ la moitié ; le reste va aux blocs, aux cours rejouables sur un circuit, au catalogue et au premier cours.

## Choix techniques

Le lot réutilise quatre briques existantes et en écrit trois : le plan de travail, le comportement des composants et le calcul électrique.

| Besoin | Brique retenue | Raison | Reste à faire ou à vérifier |
| --- | --- | --- | --- |
| Processeur | [avr8js](https://github.com/wokwi/avr8js), licence MIT | Émule l'ATmega328P en JavaScript ; c'est le cœur du simulateur Wokwi | Tout le monde extérieur : la brique ne fournit aucun composant externe |
| Dessin des composants | [Éléments Wokwi](https://www.github.com/wokwi/wokwi-elements), licence MIT | Composants web prêts à afficher | Aucune simulation fournie. Liste exacte à vérifier ; plaque d'essai, TMP36 et photorésistance à dessiner |
| Compilation | [arduino-cli](https://arduino.github.io/arduino-cli/1.0/commands/arduino-cli_compile) et cœur `arduino:avr` ; outil sous licence GPL-3.0 | L'outil officiel : même résultat que l'IDE Arduino | Usage sur un serveur commercial à valider |
| Éditeur | Celui de rOOm | Déjà livré : coloration, thèmes, sauvegarde | Composant à confirmer à l'audit du dépôt. Complétion et marqueurs d'erreur à ajouter |
| Plan de travail | Écrit pour rOOm, en SVG | Soixante composants au plus : le navigateur suffit, sans moteur graphique | Fluidité à mesurer à l'étape 2 |
| Comportement des composants | Écrit pour rOOm | Les éléments Wokwi ne dessinent que l'apparence | Onze modèles, décrits dans la section Composants |
| Calcul électrique | Écrit pour rOOm | Petit, rapide, reproductible ; il suffit aux onze composants | EEcircuit reste l'option si la phase 2 demande condensateurs et régimes transitoires |
| Son | Web Audio, fourni par le navigateur | Une onde carrée à la fréquence mesurée | Le son ne démarre qu'après un geste : le clic sur Lancer |
| Exécution | Fil d'arrière-plan du navigateur (Web Worker) | L'interface reste fluide pendant le calcul | À confirmer par les mesures de l'étape 1 |
| Tests | Simulation sans affichage, puis tests de bout en bout dans un vrai navigateur | Les montages de référence tournent à chaque modification | Outil de test à choisir à l'audit du dépôt |

L'auteur d'avr8js [décrit la même architecture](https://blog.wokwi.com/avr8js-simulate-arduino-in-javascript/) : émulation dans le navigateur, compilation par un service qui utilise Arduino CLI.

Le binaire renvoyé au navigateur contient le cœur Arduino et, selon le programme, la bibliothèque Servo ou celle de l'écran, comme tout programme compilé avec l'IDE Arduino. Leurs licences font partie de la validation juridique.

## Risques et questions à trancher

Sept risques pèsent sur ce lot, et sept décisions reviennent au fondateur.

### Risques

| Risque | Conséquence | Parade |
| --- | --- | --- |
| Simulation trop lente sur un ordinateur modeste | La promesse du temps réel ne tient pas pour une partie des apprenants | Mesure dès l'étape 1 sur la machine de référence, exécution en arrière-plan, indicateur de vitesse |
| Temps mal reproduit par un composant | Un programme juste paraît faux | Événements datés au cycle près, montages de référence automatisés |
| Service de compilation attaqué | Fuite de fichiers, serveur saturé | Isolation, limites, quotas, revue de sécurité avant l'ouverture |
| Licence d'une brique contestée | Retrait de la brique après coup | Validation juridique d'arduino-cli, du cœur Arduino et de la bibliothèque de l'écran avant l'étape 7 |
| Dessins manquants ou de styles différents | Atelier peu soigné | Dessins maison au même style pour la plaque, le TMP36 et la photorésistance |
| Charge de compilation | Hébergement au-delà des 30 € par mois du plan | Cache, quotas, mesure du coût par compilation à l'étape 1 |
| Écart avec le vrai matériel | Un montage qui marche ici échoue avec le kit | Règle « un fil par point », avertissements électriques, exemples essayés sur une vraie carte |

### Questions à trancher

- [ ] **Blocs.** La programmation par blocs reste-t-elle en phase 1, comme lot suivant celui-ci ? Proposition : oui, juste après l'étape 7. Non
- [ ] **Plaque d'essai.** Est-elle obligatoire, ou peut-on aussi câbler de broche à broche ? Proposition : présente par défaut, supprimable. Oui on peut
- [ ] **Un fil par point.** Garde-t-on cette règle du vrai matériel ? Proposition : oui, pour que le montage se refasse à l'identique avec le kit.
- [ ] **Bibliothèque de l'écran.** [LiquidCrystal I2C](https://arduinolibraries.info/libraries/liquid-crystal-i2-c), celle des tutoriels, n'affiche aucune licence. Trois voies : la fournir telle quelle, en choisir une autre à l'interface différente, ou écrire la nôtre avec les mêmes méthodes. Proposition : écrire la nôtre, environ deux jours de travail.
- [ ] **Visiteurs.** Un visiteur sans compte peut-il compiler ? Proposition : oui, 10 fois par minute et par adresse IP.
- [ ] **Machine de référence.** Sur quel ordinateur mesure-t-on le temps réel ? Proposition : un portable à deux cœurs et 4 Go de mémoire.
- [ ] **Vrai matériel.** Qui refait les douze exemples sur une vraie carte avant la bêta ?

## Sources

Pages ouvertes le 1er décembre 2026.

- [Arduino UNO R3, fiche technique](https://docs.arduino.cc/resources/datasheets/A000066-datasheet.pdf) : processeur, mémoire, nombre de broches.
- [Arduino Uno Rev3, caractéristiques](https://assets.alliedelec.com/v1666346725/Datasheets/1fc4e705fd6603c4514361ceec13cc09.pdf), copie de la fiche du magasin Arduino chez un distributeur : courant par broche, rappel interne, rôle des broches.
- Référence Arduino : [analogWrite](https://arduino.cc/en/Reference/AnalogWrite), [analogRead](https://arduino.cc/en/Reference/AnalogRead?setlang=en), [tone](https://reference.arduino.cc/reference/en/language/functions/advanced-io/tone).
- Bibliothèque Servo : [présentation](https://ccrma.stanford.edu/%7Efgeorg/250a/lab2/arduino-0019/reference/Servo.html) et [attach](https://ccrma.stanford.edu/%7Efgeorg/250a/lab2/arduino-0019/reference/ServoAttach.html), copie de la référence Arduino hébergée par l'université Stanford. La page officielle ne s'est pas chargée.
- [avr8js](https://github.com/wokwi/avr8js) : licence et périmètre de l'émulateur.
- [Article de l'auteur d'avr8js](https://blog.wokwi.com/avr8js-simulate-arduino-in-javascript/) : architecture, compilation par Arduino CLI.
- Wokwi : [carte Arduino Uno](https://docs.wokwi.com/parts/wokwi-arduino-uno) pour les périphériques simulés, [écran LCD1602](https://docs.wokwi.com/parts/wokwi-lcd1602), [éléments Wokwi](https://www.github.com/wokwi/wokwi-elements) pour la licence et les limites.
- [arduino-cli compile](https://arduino.github.io/arduino-cli/1.0/commands/arduino-cli_compile) : options de compilation.
- TMP36 : [fiche Analog Devices](https://www.analog.com/en/products/tmp36.html) et [guide Adafruit](https://learn.adafruit.com/tmp36-temperature-sensor/overview).
- [HC-SR04, fiche technique](https://cse.unl.edu/%7Ejfalkinburg/cse_courses/2019/236/HC-SR04.pdf), copie hébergée par l'université du Nebraska.
- [LiquidCrystal I2C](https://arduinolibraries.info/libraries/liquid-crystal-i2-c) : licence indiquée comme inconnue.

Restent à vérifier à la construction, faute de page ouverte : les seuils d'entrée de l'ATmega328P, les tensions de seuil des LED, la vitesse du servo SG90, la courbe de la photorésistance, la liste des éléments Wokwi, le texte exact des messages du compilateur et les minuteurs utilisés par `delay`, `tone` et Servo.
