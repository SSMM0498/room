// Block labels, tooltips and category names, in French and English.
// Each entry is [english, french]; "%1" are the block's inputs, as in Blockly.
// Keys become Blockly.Msg entries, which the JSON block definitions read as
// "%{BKY_<key>}" when a block is created (so a language change needs new blocks).

export type BlocksLocale = 'fr' | 'en';

const TABLE: Record<string, [string, string]> = {
  // Categories
  ARDU_CAT_STRUCTURE: ['Program', 'Programme'],
  ARDU_CAT_PINS: ['Pins', 'Broches'],
  ARDU_CAT_TIME: ['Time', 'Temps'],
  ARDU_CAT_LOGIC: ['Logic', 'Logique'],
  ARDU_CAT_LOOPS: ['Loops', 'Boucles'],
  ARDU_CAT_MATH: ['Math', 'Maths'],
  ARDU_CAT_TEXT: ['Text', 'Texte'],
  ARDU_CAT_VARIABLES: ['Variables', 'Variables'],
  ARDU_CAT_SERIAL: ['Serial', 'Liaison série'],
  ARDU_CAT_COMPONENTS: ['Components', 'Composants'],

  // Structure
  ARDU_PROGRAM: ['Arduino program', 'Programme Arduino'],
  ARDU_PROGRAM_SETUP: ['setup (once)', 'setup (une fois)'],
  ARDU_PROGRAM_LOOP: ['loop (forever)', 'loop (en boucle)'],
  ARDU_PROGRAM_TIP: ['The program: setup runs once, loop runs again and again.', 'Le programme : setup s’exécute une fois, loop se répète sans fin.'],

  // Pins
  ARDU_PINMODE: ['set pin %1 as %2', 'régler la broche %1 en %2'],
  ARDU_PINMODE_TIP: ['pinMode: configures a pin as input or output.', 'pinMode : configure une broche en entrée ou en sortie.'],
  ARDU_MODE_INPUT: ['input', 'entrée'],
  ARDU_MODE_OUTPUT: ['output', 'sortie'],
  ARDU_MODE_PULLUP: ['input with pull-up', 'entrée avec pull-up'],
  ARDU_DIGITAL_WRITE: ['write pin %1 %2', 'écrire sur la broche %1 : %2'],
  ARDU_DIGITAL_WRITE_TIP: ['digitalWrite: sets a pin HIGH (5 V) or LOW (0 V).', 'digitalWrite : met une broche à HIGH (5 V) ou LOW (0 V).'],
  ARDU_DIGITAL_READ: ['read pin %1', 'lire la broche %1'],
  ARDU_DIGITAL_READ_TIP: ['digitalRead: HIGH or LOW.', 'digitalRead : HIGH ou LOW.'],
  ARDU_ANALOG_WRITE: ['PWM on pin %1 value %2 (0-255)', 'PWM sur la broche %1 valeur %2 (0-255)'],
  ARDU_ANALOG_WRITE_TIP: ['analogWrite: PWM signal, only on pins 3, 5, 6, 9, 10, 11.', 'analogWrite : signal PWM, seulement sur les broches 3, 5, 6, 9, 10, 11.'],
  ARDU_ANALOG_READ: ['analog read %1', 'lecture analogique %1'],
  ARDU_ANALOG_READ_TIP: ['analogRead: a value from 0 to 1023.', 'analogRead : une valeur de 0 à 1023.'],
  ARDU_HIGH_LOW_TIP: ['A logic level.', 'Un niveau logique.'],

  // Time
  ARDU_DELAY: ['wait %1 ms', 'attendre %1 ms'],
  ARDU_DELAY_TIP: ['delay: pauses the program.', 'delay : met le programme en pause.'],
  ARDU_DELAY_US: ['wait %1 µs', 'attendre %1 µs'],
  ARDU_DELAY_US_TIP: ['delayMicroseconds: a very short pause.', 'delayMicroseconds : une très courte pause.'],
  ARDU_MILLIS: ['milliseconds since start', 'millisecondes depuis le démarrage'],
  ARDU_MILLIS_TIP: ['millis()', 'millis()'],
  ARDU_MICROS: ['microseconds since start', 'microsecondes depuis le démarrage'],
  ARDU_MICROS_TIP: ['micros()', 'micros()'],

  // Math
  ARDU_MAP: ['map %1 from %2 - %3 to %4 - %5', 'convertir %1 de %2 - %3 vers %4 - %5'],
  ARDU_MAP_TIP: ['map: rescales a value from one range to another.', 'map : change l’échelle d’une valeur d’une plage vers une autre.'],
  ARDU_CONSTRAIN: ['constrain %1 between %2 and %3', 'limiter %1 entre %2 et %3'],
  ARDU_CONSTRAIN_TIP: ['constrain: keeps a value inside a range.', 'constrain : garde une valeur dans une plage.'],
  ARDU_RANDOM: ['random from %1 to %2', 'aléatoire de %1 à %2'],
  ARDU_RANDOM_TIP: ['random: from the minimum up to the maximum, both included.', 'random : du minimum au maximum, tous deux inclus.'],
  ARDU_ABS: ['absolute value of %1', 'valeur absolue de %1'],
  ARDU_ABS_TIP: ['abs()', 'abs()'],
  ARDU_MINMAX: ['%1 of %2 and %3', '%1 de %2 et %3'],
  ARDU_MINMAX_TIP: ['The smaller or the larger of two numbers.', 'Le plus petit ou le plus grand de deux nombres.'],
  ARDU_MIN: ['smaller', 'plus petit'],
  ARDU_MAX: ['larger', 'plus grand'],

  // Variables
  ARDU_VAR_DECLARE: ['declare %1 %2 = %3', 'déclarer %1 %2 = %3'],
  ARDU_VAR_DECLARE_TIP: ['Gives a variable its type (the declaration goes at the top of the program) and a value at this point.', 'Donne son type à une variable (la déclaration va en haut du programme) et une valeur à cet endroit.'],
  ARDU_TYPE_INT: ['integer', 'entier'],
  ARDU_TYPE_FLOAT: ['decimal', 'décimal'],
  ARDU_TYPE_BOOL: ['boolean', 'booléen'],
  ARDU_TYPE_STRING: ['text', 'texte'],

  // Serial
  ARDU_SERIAL_BEGIN: ['start serial at %1 baud', 'démarrer la liaison série à %1 bauds'],
  ARDU_SERIAL_BEGIN_TIP: ['Serial.begin: opens the serial link.', 'Serial.begin : ouvre la liaison série.'],
  ARDU_SERIAL_PRINT: ['serial %1 %2', 'série %1 %2'],
  ARDU_SERIAL_PRINT_TIP: ['Sends a value to the serial monitor.', 'Envoie une valeur au moniteur série.'],
  ARDU_SERIAL_PRINT_PLAIN: ['print', 'écrire'],
  ARDU_SERIAL_PRINT_LINE: ['print line', 'écrire une ligne'],
  ARDU_SERIAL_AVAILABLE: ['serial bytes available', 'octets reçus disponibles'],
  ARDU_SERIAL_AVAILABLE_TIP: ['Serial.available(): how many bytes can be read.', 'Serial.available() : combien d’octets peuvent être lus.'],
  ARDU_SERIAL_READ: ['serial read one byte', 'lire un octet reçu'],
  ARDU_SERIAL_READ_TIP: ['Serial.read(): -1 when nothing was received.', 'Serial.read() : -1 si rien n’a été reçu.'],
  ARDU_SERIAL_PARSEINT: ['serial read a number', 'lire un nombre reçu'],
  ARDU_SERIAL_PARSEINT_TIP: ['Serial.parseInt()', 'Serial.parseInt()'],

  // Components
  ARDU_LED_SET: ['LED on pin %1 %2', 'LED sur la broche %1 : %2'],
  ARDU_LED_SET_TIP: ['Turns a LED on or off. The pin is set as an output for you.', 'Allume ou éteint une LED. La broche est réglée en sortie pour vous.'],
  ARDU_STATE_ON: ['on', 'allumée'],
  ARDU_STATE_OFF: ['off', 'éteinte'],
  ARDU_LED_BRIGHTNESS: ['LED on pin %1 brightness %2 (0-255)', 'LED sur la broche %1 luminosité %2 (0-255)'],
  ARDU_LED_BRIGHTNESS_TIP: ['Sets the brightness of a LED with PWM (pins 3, 5, 6, 9, 10, 11).', 'Règle la luminosité d’une LED en PWM (broches 3, 5, 6, 9, 10, 11).'],
  ARDU_RGB: ['RGB LED pins R %1 G %2 B %3 colour R %4 G %5 B %6', 'LED RVB broches R %1 V %2 B %3 couleur R %4 V %5 B %6'],
  ARDU_RGB_TIP: ['Sets the colour of a common-cathode RGB LED, each channel from 0 to 255.', 'Règle la couleur d’une LED RVB à cathode commune, chaque canal de 0 à 255.'],
  ARDU_BUZZER_TONE: ['buzzer on pin %1 play %2 Hz', 'buzzer sur la broche %1 jouer %2 Hz'],
  ARDU_BUZZER_TONE_TIP: ['tone: plays a note until noTone.', 'tone : joue une note jusqu’à noTone.'],
  ARDU_BUZZER_TONE_MS: ['buzzer on pin %1 play %2 Hz for %3 ms', 'buzzer sur la broche %1 jouer %2 Hz pendant %3 ms'],
  ARDU_BUZZER_TONE_MS_TIP: ['tone with a duration.', 'tone avec une durée.'],
  ARDU_BUZZER_OFF: ['buzzer on pin %1 stop', 'buzzer sur la broche %1 arrêter'],
  ARDU_BUZZER_OFF_TIP: ['noTone', 'noTone'],
  ARDU_BUTTON: ['button on pin %1 pressed?', 'bouton sur la broche %1 appuyé ?'],
  ARDU_BUTTON_TIP: ['The button joins the pin to GND; the pin uses the internal pull-up, so pressed reads LOW.', 'Le bouton relie la broche à GND ; la broche utilise le pull-up interne, donc appuyé se lit LOW.'],
  ARDU_POT: ['potentiometer on %1 value', 'potentiomètre sur %1 valeur'],
  ARDU_POT_TIP: ['A value from 0 to 1023.', 'Une valeur de 0 à 1023.'],
  ARDU_LDR: ['light level on %1', 'luminosité sur %1'],
  ARDU_LDR_TIP: ['Photoresistor reading, 0 to 1023.', 'Lecture de la photorésistance, 0 à 1023.'],
  ARDU_TMP36: ['temperature °C (TMP36) on %1', 'température °C (TMP36) sur %1'],
  ARDU_TMP36_TIP: ['Converts the TMP36 voltage into degrees Celsius.', 'Convertit la tension du TMP36 en degrés Celsius.'],
  ARDU_SERVO_WRITE: ['servo on pin %1 go to angle %2', 'servo sur la broche %1 aller à l’angle %2'],
  ARDU_SERVO_WRITE_TIP: ['SG90 servo, angle from 0 to 180. The servo is attached for you.', 'Servo SG90, angle de 0 à 180. Le servo est attaché pour vous.'],
  ARDU_ULTRASONIC: ['distance cm (HC-SR04) trig %1 echo %2', 'distance cm (HC-SR04) trig %1 echo %2'],
  ARDU_ULTRASONIC_TIP: ['Distance in centimetres; 0 when no echo comes back.', 'Distance en centimètres ; 0 si aucun écho ne revient.'],
  ARDU_LCD_INIT: ['LCD 16x2 I2C at address %1', 'écran LCD 16x2 I2C à l’adresse %1'],
  ARDU_LCD_INIT_TIP: ['Declares the screen. Its set-up code goes to setup by itself; any LCD block does the same with address 0x27.', 'Déclare l’écran. Son code d’initialisation va dans setup tout seul ; tout bloc LCD fait de même avec l’adresse 0x27.'],
  ARDU_LCD_PRINT: ['LCD print %1', 'LCD écrire %1'],
  ARDU_LCD_PRINT_TIP: ['Writes text or a number at the cursor.', 'Écrit du texte ou un nombre au curseur.'],
  ARDU_LCD_CURSOR: ['LCD cursor column %1 row %2', 'LCD curseur colonne %1 ligne %2'],
  ARDU_LCD_CURSOR_TIP: ['Columns 0-15, rows 0-1.', 'Colonnes 0-15, lignes 0-1.'],
  ARDU_LCD_CLEAR: ['LCD clear', 'LCD effacer'],
  ARDU_LCD_CLEAR_TIP: ['Clears the screen.', 'Efface l’écran.'],
};

/** Every Blockly.Msg entry of rOOm's blocks for one language. */
export function blockMessages(locale: BlocksLocale): Record<string, string> {
  const index = locale === 'fr' ? 1 : 0;
  const out: Record<string, string> = {};
  for (const [key, pair] of Object.entries(TABLE)) out[key] = pair[index];
  return out;
}
