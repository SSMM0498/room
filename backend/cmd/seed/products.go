package main

import "fmt"

type sampleProduct struct {
	slug, name, nameFR string
	about, aboutFR     string
	category, part     string
	color, theme       string
	price, stock       int // price in cents
	contents           []content
}

type content struct {
	Slug  string `json:"slug"`
	Count int    `json:"count"`
}

// Prices and stocks are examples, to be set in the administration.
var sampleProducts = []sampleProduct{
	{"starter-kit", "Starter kit", "Kit Découverte", "Everything for the first circuits: the board, the breadboard and the parts of the beginner courses.", "Tout pour les premiers montages : la carte, la plaque d'essai et les composants des cours débutants.", "kit", "", "sky", "prototyping", 3900, 25,
		[]content{{"arduino-uno", 1}, {"usb-cable", 1}, {"breadboard", 1}, {"jumper-wires", 1}, {"led", 5}, {"resistor", 10}, {"pushbutton", 2}, {"potentiometer", 1}, {"buzzer", 1}}},
	{"sensors-kit", "Sensors kit", "Kit Capteurs", "Measure light, temperature and distance, and show the result on a screen. To add to an Arduino Uno board.", "Mesurez la lumière, la température et la distance, puis affichez le résultat à l'écran. À ajouter à une carte Arduino Uno.", "kit", "", "mint", "sensors", 2400, 20,
		[]content{{"photoresistor", 2}, {"temperature-sensor", 1}, {"distance-sensor", 1}, {"lcd-screen", 1}, {"resistor", 5}}},
	{"motion-kit", "Motion kit", "Kit Mouvement", "Make things turn, open and switch: a servo motor, a DC motor and a relay. To add to an Arduino Uno board.", "Faites tourner, ouvrir et commuter : un servomoteur, un moteur CC et un relais. À ajouter à une carte Arduino Uno.", "kit", "", "peach", "motors", 1900, 20,
		[]content{{"servo-motor", 1}, {"dc-motor", 1}, {"relay-module", 1}, {"jumper-wires", 1}}},
	{"complete-kit", "Complete kit", "Kit Complet", "Every part of the workshop in one box, to follow all the courses and build your own projects.", "Tous les composants de l'atelier dans une boîte, pour suivre tous les cours et construire vos projets.", "kit", "", "violet", "projects", 7900, 12,
		[]content{{"arduino-uno", 1}, {"usb-cable", 1}, {"breadboard", 1}, {"jumper-wires", 2}, {"led", 10}, {"rgb-led", 2}, {"seven-segment-display", 1}, {"resistor", 20}, {"pushbutton", 4}, {"potentiometer", 2}, {"buzzer", 1}, {"photoresistor", 2}, {"temperature-sensor", 1}, {"distance-sensor", 1}, {"lcd-screen", 1}, {"servo-motor", 1}, {"dc-motor", 1}, {"relay-module", 1}}},

	{"arduino-uno", "Arduino Uno board", "Carte Arduino Uno", "The board of every rOOm course: 14 digital pins and 6 analog inputs.", "La carte de tous les cours rOOm : 14 broches numériques et 6 entrées analogiques.", "component", "arduino-uno", "teal", "prototyping", 2200, 40, nil},
	{"breadboard", "Breadboard, 400 points", "Plaque d'essai, 400 points", "To build a circuit without soldering.", "Pour monter un circuit sans soudure.", "component", "breadboard-400", "slate", "prototyping", 400, 60, nil},
	{"jumper-wires", "Jumper wires, set of 40", "Fils de liaison, lot de 40", "Male to male wires, in several colours.", "Fils mâle-mâle, de plusieurs couleurs.", "component", "jumper-wires", "lime", "prototyping", 350, 80, nil},
	{"usb-cable", "USB cable, A to B", "Câble USB, A vers B", "Connects the Arduino Uno to the computer, for power and programs.", "Relie l'Arduino Uno à l'ordinateur, pour l'alimentation et les programmes.", "component", "usb-cable", "sky", "prototyping", 300, 60, nil},
	{"resistor", "Resistor, 220 ohms", "Résistance, 220 ohms", "Protects an LED by limiting its current.", "Protège une LED en limitant son courant.", "component", "resistor", "yellow", "prototyping", 10, 500, nil},
	{"led", "LED, 5 mm", "LED, 5 mm", "The part of the very first circuit. To use with a resistor.", "Le composant du tout premier montage. À utiliser avec une résistance.", "component", "led", "rose", "led-display", 20, 300, nil},
	{"rgb-led", "RGB LED", "LED RGB", "Three colours in one LED, to mix any other.", "Trois couleurs dans une LED, pour mélanger toutes les autres.", "component", "led-rgb", "violet", "led-display", 50, 150, nil},
	{"seven-segment-display", "7-segment display", "Afficheur 7 segments", "Shows a digit, for a counter or a timer.", "Affiche un chiffre, pour un compteur ou un minuteur.", "component", "seg7", "peach", "led-display", 150, 60, nil},
	{"lcd-screen", "LCD screen 16x2, I2C", "Écran LCD 16x2, I2C", "Two lines of 16 characters, with only two signal wires.", "Deux lignes de 16 caractères, avec seulement deux fils de signal.", "component", "lcd-1602-i2c", "lime", "led-display", 750, 40, nil},
	{"photoresistor", "Photoresistor", "Photorésistance", "Its resistance changes with the light.", "Sa résistance change avec la lumière.", "component", "photoresistor", "yellow", "sensors", 40, 150, nil},
	{"temperature-sensor", "TMP36 temperature sensor", "Capteur de température TMP36", "Gives a voltage that follows the temperature, from -40 to 125 °C.", "Donne une tension qui suit la température, de -40 à 125 °C.", "component", "tmp36", "mint", "sensors", 250, 80, nil},
	{"distance-sensor", "HC-SR04 distance sensor", "Capteur de distance HC-SR04", "Measures from 2 cm to 4 m with ultrasound.", "Mesure de 2 cm à 4 m avec des ultrasons.", "component", "hc-sr04", "sky", "sensors", 390, 70, nil},
	{"pushbutton", "Pushbutton", "Bouton poussoir", "The simplest way to talk to a program.", "Le moyen le plus simple de parler à un programme.", "component", "pushbutton", "pink", "buttons-inputs", 20, 250, nil},
	{"potentiometer", "Potentiometer, 10 kΩ", "Potentiomètre, 10 kΩ", "A knob that gives a value from 0 to 1023.", "Un bouton rotatif qui donne une valeur de 0 à 1023.", "component", "potentiometer", "teal", "buttons-inputs", 90, 120, nil},
	{"buzzer", "Piezo buzzer", "Buzzer piézo", "Plays notes and alarms.", "Joue des notes et des alarmes.", "component", "buzzer", "yellow", "sound", 120, 120, nil},
	{"servo-motor", "SG90 servo motor", "Servomoteur SG90", "Turns to a precise angle, from 0 to 180 degrees.", "Tourne jusqu'à un angle précis, de 0 à 180 degrés.", "component", "servo", "sky", "motors", 450, 60, nil},
	{"dc-motor", "DC motor", "Moteur CC", "For a wheel or a fan. To drive through a relay or a transistor.", "Pour une roue ou un ventilateur. À piloter par un relais ou un transistor.", "component", "dc-motor", "slate", "motors", 250, 60, nil},
	{"relay-module", "Relay module", "Module relais", "Switches a stronger circuit from a pin of the board.", "Commute un circuit plus puissant depuis une broche de la carte.", "component", "relay", "mint", "motors", 300, 60, nil},
}

// seedProducts adds the products that are missing. Those already there keep the
// price and the stock set in the administration.
func seedProducts(pb *client) error {
	added := 0
	for i, product := range sampleProducts {
		id, err := pb.find("products", record{"slug": product.slug})
		if err != nil {
			return err
		}
		if id != "" {
			continue
		}
		theme, err := pb.find("themes", record{"slug": product.theme})
		if err != nil {
			return err
		}
		contents := product.contents
		if contents == nil {
			contents = []content{}
		}
		if _, err := pb.upsert("products", record{"slug": product.slug}, record{
			"slug":           product.slug,
			"name":           product.name,
			"name_fr":        product.nameFR,
			"description":    product.about,
			"description_fr": product.aboutFR,
			"category":       product.category,
			"part":           product.part,
			"color":          product.color,
			"price":          product.price,
			"stock":          product.stock,
			"contents":       contents,
			"themes":         []string{theme},
			"status":         "public",
			"order":          i,
		}); err != nil {
			return err
		}
		added++
	}
	fmt.Printf("Products ready: %d added, %d already there.\n", added, len(sampleProducts)-added)
	return nil
}
