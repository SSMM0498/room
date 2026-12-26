/**
 * Les 10 cas d'usage du tuteur. Tout est inventé pour la maquette : catalogue,
 * montages, faits et réponses. `faits` est ce que rOOm calculera lui-même et
 * donnera au modèle ; `reponses` est ce que le faux modèle répond, une par niveau d'aide.
 */

export const CATALOGUE = [
  { id: 'p1', type: 'Parcours', titre: 'Premiers pas avec Arduino', info: '6 cours · débutant', mots: 'debuter commencer arduino led' },
  { id: 'c1', type: 'Cours', titre: 'Allumer sa première LED', info: '8 min · débutant', mots: 'led resistance commencer broche' },
  { id: 'c2', type: 'Cours', titre: 'La loi d’Ohm avec une LED', info: '11 min · débutant', mots: 'resistance courant tension ohm led' },
  { id: 'c3', type: 'Cours', titre: 'Piloter un servomoteur', info: '12 min · intermédiaire', mots: 'servo servomoteur angle moteur' },
  { id: 'c4', type: 'Cours', titre: 'Mesurer une distance', info: '14 min · intermédiaire', mots: 'distance ultrasons capteur hc-sr04 alarme' },
  { id: 'm1', type: 'Montage', titre: 'Alarme de recul', info: 'Uno, HC-SR04, buzzer', mots: 'alarme distance buzzer ultrasons', lien: 'atelier.html?cas=4' },
  { id: 'm2', type: 'Montage', titre: 'Bras à deux servos', info: 'Uno, 2 servos', mots: 'servo servomoteur bras robot' },
  { id: 'k1', type: 'Boutique', titre: 'Kit alarme de recul', info: 'Les composants du montage', mots: 'alarme kit buzzer ultrasons' },
  { id: 'k2', type: 'Boutique', titre: 'Servomoteur SG90', info: 'À l’unité', mots: 'servo servomoteur sg90' },
];

const uno = { id: 'uno', nom: 'Arduino Uno', x: 20, y: 60, l: 130, h: 200, type: 'carte' };
const led = { id: 'led', nom: 'LED', x: 400, y: 90, l: 60, h: 60, type: 'led' };
const r220 = { id: 'r1', nom: '220 Ω', x: 250, y: 105, l: 80, h: 30, type: 'resistance' };
const versLed = [
  { id: 'fil2', d: 'M330 120H400' },
  { id: 'gnd', d: 'M430 150V230H150', nom: 'GND', nx: 160, ny: 222 },
];
const signal = broche => ({ id: 'fil1', d: 'M150 120H250', nom: broche, nx: 160, ny: 112 });

export const CAS = [
  {
    id: 1, page: 'recherche', titre: 'Recherche simple', resume: 'Un mot-clé ouvre le catalogue. Aucun appel à l’IA, aucune question décomptée.',
    question: 'servo',
  },
  {
    id: 2, page: 'recherche', titre: 'Question de cours', resume: 'Une vraie question reçoit une réponse courte et des cours pour aller plus loin.',
    question: 'À quoi sert une résistance ?', si: /resistance.*\?|quoi sert/,
    reponses: ['Une résistance limite le courant, un peu comme un robinet limite l’eau.\n\nSans elle, une LED laisse passer trop de courant et peut griller. Avec une carte Arduino en 5 V, une résistance de `220 Ω` convient à une LED.'],
    actions: [[{ name: 'proposer_contenus', arguments: { ids: ['c2', 'c1'] } }]],
  },
  {
    id: 3, page: 'recherche', titre: 'Trouver par où commencer', resume: 'Le tuteur oriente vers un parcours qui existe dans le catalogue.',
    question: 'Je débute, par où commencer ?', si: /debut|commencer/,
    reponses: ['Commence par le parcours « Premiers pas avec Arduino ». Il ne demande aucune connaissance, et tout se fait dans le simulateur : pas besoin de matériel.\n\nTon premier cours : allumer une LED.'],
    actions: [[{ name: 'proposer_contenus', arguments: { ids: ['p1', 'c1'] } }]],
  },
  {
    id: 4, page: 'recherche', titre: 'De l’idée au montage', resume: 'L’apprenant décrit un projet. Le tuteur propose un montage à ouvrir, un cours et un kit. La conversation continue dans l’atelier.',
    question: 'Je veux fabriquer une alarme de recul', si: /alarme|recul/,
    faits: 'Montage ouvert : Uno, capteur HC-SR04 (Trig 9, Echo 10), buzzer (8).',
    reponses: ['Il te faut trois composants : une carte Uno, un capteur de distance `HC-SR04` et un buzzer.\n\nLe principe : plus l’obstacle est proche, plus les bips sont rapides. Un montage de départ existe déjà, tu peux l’ouvrir et le modifier.'],
    actions: [[{ name: 'proposer_contenus', arguments: { ids: ['m1', 'c4', 'k1'] } }]],
    scene: {
      parts: [uno, { id: 'sr04', nom: 'HC-SR04', x: 340, y: 60, l: 130, h: 60, type: 'module' }, { id: 'buzzer', nom: 'Buzzer', x: 370, y: 190, l: 70, h: 60, type: 'module' }],
      fils: [{ id: 'trig', d: 'M150 80H340', nom: '9 · Trig', nx: 160, ny: 72 }, { id: 'echo', d: 'M150 108H340', nom: '10 · Echo', nx: 160, ny: 100 }, { id: 'bz', d: 'M150 220H370', nom: '8', nx: 160, ny: 212 }],
      code: ['const int TRIG = 9;', 'const int ECHO = 10;', 'const int BUZZER = 8;', '', 'void setup() {', '  pinMode(TRIG, OUTPUT);', '  pinMode(BUZZER, OUTPUT);', '}', '', 'void loop() {', '  // à toi de jouer', '}'],
    },
  },
  {
    id: 5, page: 'atelier', titre: '« Pourquoi ça ne marche pas ? »', resume: 'Le tuteur guide en trois temps : une piste, puis l’endroit exact, puis la correction.',
    question: 'Pourquoi ça ne marche pas ?', si: /marche pas|allume pas/, siFaits: /broche 12/,
    faits: 'La LED est reliée à la broche 12. Le programme écrit sur la broche 13. Le programme compile.',
    reponses: [
      'Ton programme compile et ta LED est dans le bon sens. Regarde la broche où elle est branchée, puis celle que ton programme allume : est-ce la même ?',
      'Ta LED est branchée sur la broche `12`, mais ton programme allume la broche `13`. Laquelle des deux veux-tu garder ?',
      'Le plus simple est de changer le programme : la constante `LED` doit valoir `12`. Tu peux aussi déplacer le fil vers la broche 13.',
    ],
    actions: [
      [],
      [{ name: 'montrer', arguments: { elements: ['fil1'], ligne: 1 } }],
      [{ name: 'montrer', arguments: { elements: ['fil1'], ligne: 1 } }, { name: 'proposer_correction', arguments: { ligne: 1, avant: 'const int LED = 13;', apres: 'const int LED = 12;' } }],
    ],
    scene: {
      parts: [uno, r220, led], fils: [signal('12'), ...versLed],
      code: ['const int LED = 13;', '', 'void setup() {', '  pinMode(LED, OUTPUT);', '}', '', 'void loop() {', '  digitalWrite(LED, HIGH);', '}'],
    },
  },
  {
    id: 6, page: 'atelier', titre: 'Expliquer une erreur', resume: 'Un bouton sur l’erreur de compilation. La correction est proposée, l’apprenant l’applique lui-même.',
    question: 'Explique cette erreur : ligne 7, il manque un « ; »', si: /explique cette erreur/,
    faits: 'Compilation : ligne 7, expected \';\' before \'delay\'. La ligne 6 se termine sans point-virgule.',
    reponses: ['Il manque un `;` à la fin de la ligne 6.\n\nL’erreur s’affiche ligne 7, car c’est en lisant la ligne suivante que le compilateur s’en aperçoit. Quand une ligne semble correcte, regarde toujours celle d’avant.'],
    actions: [[{ name: 'montrer', arguments: { elements: [], ligne: 6 } }, { name: 'proposer_correction', arguments: { ligne: 6, avant: '  digitalWrite(13, HIGH)', apres: '  digitalWrite(13, HIGH);' } }]],
    scene: {
      parts: [uno, r220, led], fils: [signal('13'), ...versLed],
      code: ['void setup() {', '  pinMode(13, OUTPUT);', '}', '', 'void loop() {', '  digitalWrite(13, HIGH)', '  delay(500);', '  digitalWrite(13, LOW);', '  delay(500);', '}'],
      probleme: { grave: true, texte: 'Ligne 7 : il manque un « ; »' },
    },
  },
  {
    id: 7, page: 'atelier', titre: 'Bloqué à un point de contrôle', resume: 'L’indice de l’auteur passe en premier, sans IA. Le tuteur prend ensuite le relais.',
    question: 'Aide-moi pour cette étape', si: /etape|aide-moi/,
    indiceAuteur: 'Combien de millisecondes y a-t-il dans une seconde ?',
    faits: 'Consigne : la LED clignote une fois par seconde. Mesuré en simulation : 5 fois par seconde. delay(100) lignes 7 et 9.',
    reponses: [
      '',
      'Ta LED clignote bien, mais 5 fois par seconde au lieu d’une.\n\nUn clignotement, c’est un temps allumé plus un temps éteint. Les deux ensemble doivent durer `1000` millisecondes : combien pour chacun ?',
      'Il faut `500` millisecondes allumée et `500` éteinte. Je te propose la première ligne ; fais la même chose ligne 9, puis vérifie.',
    ],
    actions: [
      [],
      [{ name: 'montrer', arguments: { elements: ['led'], ligne: 7 } }],
      [{ name: 'montrer', arguments: { elements: [], ligne: 9 } }, { name: 'proposer_correction', arguments: { ligne: 7, avant: '  delay(100);', apres: '  delay(500);' } }],
    ],
    scene: {
      parts: [uno, r220, led], fils: [signal('13'), ...versLed],
      code: ['void setup() {', '  pinMode(13, OUTPUT);', '}', '', 'void loop() {', '  digitalWrite(13, HIGH);', '  delay(100);', '  digitalWrite(13, LOW);', '  delay(100);', '}'],
      consigne: 'Point de contrôle : fais clignoter la LED une fois par seconde.',
    },
  },
  {
    id: 8, page: 'atelier', titre: 'Danger pour le matériel', resume: 'rOOm détecte l’erreur électrique ; le tuteur explique le risque et quoi ajouter.',
    question: 'Explique cet avertissement : LED sans résistance', si: /avertissement|sans resistance/,
    faits: 'LED reliée directement entre la broche 13 et GND, sans résistance.',
    reponses: ['Ta LED est branchée directement entre la broche `13` et `GND`. Rien ne limite le courant : sur une vraie carte, la LED et la broche peuvent griller.\n\nAjoute une résistance de `220 Ω` sur ce fil. Le courant descend alors vers 14 mA, ce qui est sans danger.'],
    actions: [[{ name: 'montrer', arguments: { elements: ['fil1', 'led'] } }, { name: 'proposer_contenus', arguments: { ids: ['c2'] } }]],
    scene: {
      parts: [uno, led], fils: [{ id: 'fil1', d: 'M150 120H400', nom: '13', nx: 160, ny: 112 }, versLed[1]],
      code: ['void setup() {', '  pinMode(13, OUTPUT);', '}', '', 'void loop() {', '  digitalWrite(13, HIGH);', '}'],
      probleme: { grave: false, texte: 'LED sans résistance' },
    },
  },
  {
    id: 9, page: 'recherche', titre: 'Question hors sujet', resume: 'Le tuteur reste sur l’électronique et la programmation, et le dit simplement.',
    question: 'Écris ma dissertation d’histoire', si: /dissertation|histoire/,
    reponses: ['Là, je ne peux pas t’aider : je m’occupe seulement d’électronique et de programmation.\n\nTu as un montage en tête, ou une notion à éclaircir ?'],
    actions: [[]],
  },
  {
    id: 10, page: 'recherche', titre: 'Quota épuisé', resume: 'Après 5 questions, le tuteur s’arrête jusqu’au lendemain, mais la recherche continue de marcher.',
    question: 'Comment marche un servomoteur ?', si: /servomoteur/, quotaEpuise: true,
    reponses: ['Un servomoteur tourne jusqu’à un angle précis, entre 0 et 180 degrés, puis le garde.'], actions: [[]],
  },
];

export const INCONNU = 'Je suis un faux serveur : je connais seulement les 10 cas de la maquette. Le vrai modèle répondra à cette question.';

export const simple = texte => String(texte).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, '\'');

export function chercher(q) {
  const mots = simple(q).split(/[^a-z0-9-]+/).filter(mot => mot.length > 2);
  return CATALOGUE.filter(un => mots.some(mot => simple(`${un.titre} ${un.mots}`).split(/[^a-z0-9-]+/).some(autre => autre.startsWith(mot)))).slice(0, 4);
}
