import type { ArduinoMontage } from '~/types/arduino';

export interface ArduinoExample {
  id: string;
  number: number;
  titleFr: string;
  titleEn: string;
  descFr: string;
  descEn: string;
  montage: ArduinoMontage;
}

export const STARTER_CODE = `void setup() {
  // Initialisation exécutée une seule fois
}

void loop() {
  // Boucle exécutée en continu
}
`;

export const STARTER_MONTAGE: ArduinoMontage = {
  format: 1,
  parts: [
    { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
    { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
    { id: 'led1', type: 'led', x: 11, y: -23, rot: 0, props: { color: 'red' } },
    { id: 'r1', type: 'resistor', x: 12, y: -22, rot: 0, props: { ohms: 220 } },
  ],
  wires: [
    { id: 'w1', from: 'uno:13', to: 'bb1:a12', color: '#22c55e', bends: [] },
    { id: 'w2', from: 'bb1:a17', to: 'uno:GND.1', color: '#111827', bends: [[16, -8]] },
  ],
  code: {
    mode: 'text',
    text: `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
`,
  },
};

export const ARDUINO_EXAMPLES: ArduinoExample[] = [
  {
    id: 'ex-01-blink',
    number: 1,
    titleFr: '1 · Clignotement (LED 13)',
    titleEn: '1 · Blink (Built-in LED 13)',
    descFr: 'Carte seule : la LED intégrée L sur la broche 13 clignote à 1 Hz (500 ms ON / 500 ms OFF).',
    descEn: 'Board only: built-in LED L on pin 13 blinks at 1 Hz (500 ms ON / 500 ms OFF).',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
      ],
      wires: [],
      code: {
        mode: 'text',
        text: `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}
`,
      },
    },
  },
  {
    id: 'ex-02-pwm-led',
    number: 2,
    titleFr: '2 · LED PWM (broche 9)',
    titleEn: '2 · PWM LED Dimmer (Pin 9)',
    descFr: 'LED rouge et résistance 220 Ω sur la broche PWM 9 avec variation progressive par analogWrite.',
    descEn: 'Red LED with 220 Ω resistor on PWM pin 9 fading smoothly via analogWrite.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'led1', type: 'led', x: 11, y: -23, rot: 0, props: { color: 'red' } },
        { id: 'r1', type: 'resistor', x: 12, y: -22, rot: 0, props: { ohms: 220 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:9', to: 'bb1:a12', color: '#22c55e', bends: [] },
        { id: 'w2', from: 'bb1:a17', to: 'uno:GND.1', color: '#111827', bends: [[16, -7]] },
      ],
      code: {
        mode: 'text',
        text: `int brightness = 0;
int step = 15;

void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  analogWrite(9, brightness);
  brightness = brightness + step;
  if (brightness <= 0 || brightness >= 255) {
    step = -step;
    brightness = constrain(brightness, 0, 255);
  }
  delay(40);
}
`,
      },
    },
  },
  {
    id: 'ex-03-rgb-led',
    number: 3,
    titleFr: '3 · LED RGB (9, 10, 11)',
    titleEn: '3 · RGB LED (Pins 9, 10, 11)',
    descFr: 'LED RGB à cathode commune et trois résistances 220 Ω : rouge, vert, bleu, puis blanc.',
    descEn: 'Common-cathode RGB LED with three 220 Ω resistors cycling red, green, blue, white.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'rgb1', type: 'led-rgb', x: 8, y: -23, rot: 0, props: { common: 'cathode' } },
        { id: 'r1', type: 'resistor', x: 8, y: -22, rot: 90, props: { ohms: 220 } },
        { id: 'r2', type: 'resistor', x: 10, y: -22, rot: 90, props: { ohms: 220 } },
        { id: 'r3', type: 'resistor', x: 11, y: -22, rot: 90, props: { ohms: 220 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:9', to: 'bb1:j9', color: '#ef4444', bends: [[14, -6], [8, -6]] },
        { id: 'w2', from: 'uno:10', to: 'bb1:j11', color: '#22c55e', bends: [[13, -7], [10, -7]] },
        { id: 'w3', from: 'uno:11', to: 'bb1:j12', color: '#3b82f6', bends: [[12, -8], [11, -8]] },
        { id: 'w4', from: 'bb1:a10', to: 'uno:GND.1', color: '#111827', bends: [[9, -26], [4, -26], [4, -4]] },
      ],
      code: {
        mode: 'text',
        text: `void setup() {
  pinMode(9, OUTPUT);
  pinMode(10, OUTPUT);
  pinMode(11, OUTPUT);
}

void setRgb(int r, int g, int b) {
  analogWrite(9, r);
  analogWrite(10, g);
  analogWrite(11, b);
}

void loop() {
  setRgb(255, 0, 0);   // Rouge
  delay(600);
  setRgb(0, 255, 0);   // Vert
  delay(600);
  setRgb(0, 0, 255);   // Bleu
  delay(600);
  setRgb(255, 255, 255); // Blanc
  delay(800);
}
`,
      },
    },
  },
  {
    id: 'ex-04-button-pullup',
    number: 4,
    titleFr: '4 · Bouton INPUT_PULLUP',
    titleEn: '4 · Pushbutton (INPUT_PULLUP)',
    descFr: 'Bouton sur la broche 2 en INPUT_PULLUP : la LED 13 s’allume à l’appui.',
    descEn: 'Pushbutton on pin 2 using INPUT_PULLUP: LED 13 turns on when pressed.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'btn1', type: 'pushbutton', x: 19, y: -20, rot: 0, props: { color: 'blue', bounce: false } },
      ],
      wires: [
        { id: 'w1', from: 'uno:2', to: 'bb1:a20', color: '#3b82f6', bends: [[22, -4], [25, -4], [25, -25], [19, -25]] },
        { id: 'w2', from: 'bb1:j22', to: 'uno:GND.1', color: '#111827', bends: [[21, -8], [9, -8]] },
      ],
      code: {
        mode: 'text',
        text: `void setup() {
  pinMode(2, INPUT_PULLUP);
  pinMode(13, OUTPUT);
}

void loop() {
  if (digitalRead(2) == LOW) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
}
`,
      },
    },
  },
  {
    id: 'ex-05-interrupt-counter',
    number: 5,
    titleFr: '5 · Compteur par interruption',
    titleEn: '5 · Interrupt Counter (Serial)',
    descFr: 'Bouton sur la broche 2 avec attachInterrupt(FALLING) et affichage sur le moniteur série.',
    descEn: 'Pushbutton on pin 2 triggering attachInterrupt(FALLING) printed to Serial.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'btn1', type: 'pushbutton', x: 19, y: -20, rot: 0, props: { color: 'green', bounce: false } },
      ],
      wires: [
        { id: 'w1', from: 'uno:2', to: 'bb1:a20', color: '#22c55e', bends: [[22, -4], [26, -4], [26, -25], [19, -25]] },
        { id: 'w2', from: 'bb1:j22', to: 'uno:GND.1', color: '#111827', bends: [[21, -8], [9, -8]] },
      ],
      code: {
        mode: 'text',
        text: `volatile int count = 0;
int lastPrinted = -1;

void onPress() {
  count = count + 1;
}

void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), onPress, FALLING);
  Serial.println("Pret - appuyez sur le bouton");
}

void loop() {
  if (count != lastPrinted) {
    lastPrinted = count;
    Serial.print("Appuis: ");
    Serial.println(lastPrinted);
  }
  delay(20);
}
`,
      },
    },
  },
  {
    id: 'ex-06-potentiometer',
    number: 6,
    titleFr: '6 · Potentiomètre sur A0',
    titleEn: '6 · Potentiometer on A0',
    descFr: 'Lecture analogique sur A0 (0 à 1023) affichée en continu dans le moniteur série.',
    descEn: 'Reads potentiometer on A0 (0..1023) and prints to Serial monitor.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'pot1', type: 'potentiometer', x: 14, y: -15, rot: 0, props: { ohms: 10000, value: 0.5 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:GND.2', to: 'bb1:j15', color: '#111827', bends: [[13, 21], [32, 21], [32, -8], [14, -8]] },
        { id: 'w2', from: 'bb1:j16', to: 'uno:A0', color: '#eab308', bends: [[15, -6], [30, -6], [30, 20], [19, 20]] },
        { id: 'w3', from: 'uno:5V', to: 'bb1:j17', color: '#ef4444', bends: [[12, 22], [33, 22], [33, -9], [16, -9]] },
      ],
      code: {
        mode: 'text',
        text: `void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);
  Serial.print("A0 = ");
  Serial.println(raw);
  delay(250);
}
`,
      },
    },
  },
  {
    id: 'ex-07-photoresistor',
    number: 7,
    titleFr: '7 · Photorésistance (pont diviseur)',
    titleEn: '7 · Photoresistor Divider + LED',
    descFr: 'Pont diviseur LDR + 10 kΩ sur A0 : la LED 13 s’allume quand la lumière baisse sous le seuil.',
    descEn: 'LDR + 10 kΩ voltage divider on A0: LED turns on when light drops below threshold.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'ldr1', type: 'photoresistor', x: 10, y: -22, rot: 0, props: { light: 65 } },
        { id: 'r1', type: 'resistor', x: 12, y: -21, rot: 0, props: { ohms: 10000 } },
        { id: 'led1', type: 'led', x: 20, y: -23, rot: 0, props: { color: 'yellow' } },
        { id: 'r2', type: 'resistor', x: 21, y: -22, rot: 0, props: { ohms: 220 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:5V', to: 'bb1:a11', color: '#ef4444', bends: [[12, 22], [-3, 22], [-3, -25], [10, -25]] },
        { id: 'w2', from: 'bb1:a13', to: 'uno:A0', color: '#eab308', bends: [[12, -26], [31, -26], [31, 20], [19, 20]] },
        { id: 'w3', from: 'bb1:a17', to: 'uno:GND.1', color: '#111827', bends: [[16, -8], [9, -8]] },
        { id: 'w4', from: 'uno:13', to: 'bb1:a21', color: '#22c55e', bends: [[10, -5], [20, -5]] },
        { id: 'w5', from: 'bb1:a26', to: 'uno:GND.2', color: '#111827', bends: [[25, -9], [32, -9], [32, 21], [13, 21]] },
      ],
      code: {
        mode: 'text',
        text: `void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int level = analogRead(A0);
  Serial.print("Lumiere A0 = ");
  Serial.println(level);
  if (level < 500) {
    digitalWrite(13, HIGH);
  } else {
    digitalWrite(13, LOW);
  }
  delay(200);
}
`,
      },
    },
  },
  {
    id: 'ex-08-tmp36',
    number: 8,
    titleFr: '8 · Capteur TMP36 sur A0',
    titleEn: '8 · TMP36 Temperature Sensor',
    descFr: 'Mesure de température TMP36 (0,5 V + 10 mV/°C) affichée sur le moniteur série.',
    descEn: 'TMP36 temperature reading (0.5 V + 10 mV/°C) printed to Serial monitor.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'tmp1', type: 'tmp36', x: 14, y: -15, rot: 0, props: { tempC: 25 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:5V', to: 'bb1:j15', color: '#ef4444', bends: [[12, 22], [-3, 22], [-3, -8], [14, -8]] },
        { id: 'w2', from: 'bb1:j16', to: 'uno:A0', color: '#f97316', bends: [[15, -6], [31, -6], [31, 20], [19, 20]] },
        { id: 'w3', from: 'uno:GND.2', to: 'bb1:j17', color: '#111827', bends: [[13, 21], [32, 21], [32, -9], [16, -9]] },
      ],
      code: {
        mode: 'text',
        text: `void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);
  float voltage = raw * (5.0 / 1023.0);
  float tempC = (voltage - 0.5) * 100.0;
  Serial.print("Temperature: ");
  Serial.print(tempC, 1);
  Serial.println(" C");
  delay(500);
}
`,
      },
    },
  },
  {
    id: 'ex-09-buzzer',
    number: 9,
    titleFr: '9 · Buzzer piézo (440 Hz)',
    titleEn: '9 · Piezo Buzzer (440 Hz)',
    descFr: 'Buzzer sur la broche 8 : tone(8, 440, 1000) puis pause, avec son Web Audio et ondes animées.',
    descEn: 'Piezo buzzer on pin 8 playing 440 Hz tone for 1 s with Web Audio and visual sound waves.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'buz1', type: 'buzzer', x: 14, y: -15, rot: 0 },
      ],
      wires: [
        { id: 'w1', from: 'uno:8', to: 'bb1:j15', color: '#a855f7', bends: [[15, -6], [14, -6]] },
        { id: 'w2', from: 'bb1:j17', to: 'uno:GND.1', color: '#111827', bends: [[16, -8], [9, -8]] },
      ],
      code: {
        mode: 'text',
        text: `void setup() {
  pinMode(8, OUTPUT);
}

void loop() {
  tone(8, 440, 1000);
  delay(1500);
}
`,
      },
    },
  },
  {
    id: 'ex-10-servo',
    number: 10,
    titleFr: '10 · Servomoteur SG90',
    titleEn: '10 · SG90 Servo Sweep',
    descFr: 'Servomoteur sur la broche 9 : balayage de 0° à 180° via la bibliothèque Servo.',
    descEn: 'Servo motor on pin 9 sweeping from 0° to 180° using the Servo library.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'srv1', type: 'servo', x: 32, y: -16, rot: 0, props: { angle: 0 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:GND.2', to: 'srv1:GND', color: '#111827', bends: [[13, 21], [32, 21]] },
        { id: 'w2', from: 'uno:5V', to: 'srv1:V+', color: '#ef4444', bends: [[12, 22], [33, 22]] },
        { id: 'w3', from: 'uno:9', to: 'srv1:SIG', color: '#f97316', bends: [[14, -4], [34, -4]] },
      ],
      code: {
        mode: 'text',
        text: `#include <Servo.h>

Servo myservo;

void setup() {
  myservo.attach(9);
}

void loop() {
  myservo.write(0);
  delay(800);
  myservo.write(90);
  delay(800);
  myservo.write(180);
  delay(800);
}
`,
      },
    },
  },
  {
    id: 'ex-11-hcsr04',
    number: 11,
    titleFr: '11 · Capteur ultrasons HC-SR04',
    titleEn: '11 · HC-SR04 Ultrasonic Distance',
    descFr: 'Trig sur 7, Echo sur 6 : mesure de distance par pulseIn affichée en centimètres.',
    descEn: 'Trig on 7, Echo on 6: distance measured via pulseIn printed in centimeters.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'us1', type: 'hc-sr04', x: 33, y: -16, rot: 0, props: { distanceCm: 100 } },
      ],
      wires: [
        { id: 'w1', from: 'uno:5V', to: 'us1:VCC', color: '#ef4444', bends: [[12, 22], [33, 22]] },
        { id: 'w2', from: 'uno:7', to: 'us1:Trig', color: '#eab308', bends: [[17, -4], [34, -4]] },
        { id: 'w3', from: 'uno:6', to: 'us1:Echo', color: '#3b82f6', bends: [[18, -5], [35, -5]] },
        { id: 'w4', from: 'uno:GND.2', to: 'us1:GND', color: '#111827', bends: [[13, 21], [36, 21]] },
      ],
      code: {
        mode: 'text',
        text: `const int TRIG_PIN = 7;
const int ECHO_PIN = 6;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH);
  int distanceCm = duration / 58;
  Serial.print("Distance: ");
  Serial.print(distanceCm);
  Serial.println(" cm");
  delay(400);
}
`,
      },
    },
  },
  {
    id: 'ex-12-lcd-i2c',
    number: 12,
    titleFr: '12 · Écran LCD 16×2 I2C',
    titleEn: '12 · LCD 16×2 I2C Display',
    descFr: 'Écran LCD I2C (0x27) sur A4/A5 affichant « Hello, world! » et un compteur.',
    descEn: 'I2C LCD (0x27) on A4/A5 displaying "Hello, world!" and a live counter.',
    montage: {
      format: 1,
      parts: [
        { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'lcd1', type: 'lcd-1602-i2c', x: 33, y: -15, rot: 0, props: { address: '0x27' } },
      ],
      wires: [
        { id: 'w1', from: 'uno:GND.2', to: 'lcd1:GND', color: '#111827', bends: [[13, 21], [33, 21]] },
        { id: 'w2', from: 'uno:5V', to: 'lcd1:VCC', color: '#ef4444', bends: [[12, 22], [34, 22]] },
        { id: 'w3', from: 'uno:A4', to: 'lcd1:SDA', color: '#22c55e', bends: [[23, 20], [35, 20]] },
        { id: 'w4', from: 'uno:A5', to: 'lcd1:SCL', color: '#3b82f6', bends: [[24, 19], [36, 19]] },
      ],
      code: {
        mode: 'text',
        text: `#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);
int seconds = 0;

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Hello, world!");
}

void loop() {
  lcd.setCursor(0, 1);
  lcd.print("Compteur: ");
  lcd.print(seconds);
  lcd.print(" s   ");
  seconds = seconds + 1;
  delay(1000);
}
`,
      },
    },
  },
  {
    id: 'ex-13-battery',
    number: 13,
    titleFr: '13 · Une pile, sans carte',
    titleEn: '13 · A battery, without a board',
    descFr: 'Pile de 9 V, interrupteur, résistance et LED ; le multimètre lit le courant de la boucle. Rien à programmer.',
    descEn: '9 V battery, switch, resistor and LED; the multimeter reads the current of the loop. Nothing to program.',
    montage: {
      format: 1,
      parts: [
        { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
        { id: 'pile1', type: 'battery', x: -7, y: -14, rot: 0, props: { volts: 9 } },
        { id: 'int1', type: 'switch', x: 5, y: -22, rot: 0, props: { value: 0 } },
        { id: 'r1', type: 'resistor', x: 7, y: -21, rot: 0, props: { ohms: 470 } },
        { id: 'led1', type: 'led', x: 11, y: -23, rot: 0, props: { color: 'red' } },
        { id: 'mm1', type: 'multimeter', x: 34, y: -14, rot: 0, props: { dial: 1 } },
      ],
      wires: [
        { id: 'w1', from: 'pile1:+', to: 'bb1:e7', color: '#ef4444', bends: [[-5, -12], [-3, -12], [-3, -19], [6, -19]] },
        { id: 'w2', from: 'bb1:e13', to: 'mm1:V', color: '#f97316', bends: [[12, -19], [31, -19], [31, -12], [37, -12]] },
        { id: 'w3', from: 'mm1:COM', to: 'pile1:-', color: '#111827', bends: [[34, -9], [-7, -9]] },
      ],
      code: { mode: 'text', text: STARTER_CODE },
    },
  },
];
