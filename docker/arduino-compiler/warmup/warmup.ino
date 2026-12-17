// Compiled once while the image is built, so that the Arduino core and the
// bundled libraries are already in the build cache when requests arrive.
#include <Servo.h>
#include <Wire.h>
#include <EEPROM.h>
#include <LiquidCrystal_I2C.h>

Servo servo;
LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  Serial.begin(9600);
  servo.attach(9);
  lcd.init();
  EEPROM.read(0);
}

void loop() {}
