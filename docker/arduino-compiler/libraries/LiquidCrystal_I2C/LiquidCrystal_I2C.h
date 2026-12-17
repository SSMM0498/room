// HD44780 character display driven through a PCF8574 I2C expander.
// Written for rOOm from the HD44780 and PCF8574 datasheets. The method names
// are the ones LCD I2C tutorials use, so their sketches compile unchanged.
//
// Expander wiring (the usual "I2C backpack"):
//   P0 = RS, P1 = RW, P2 = E, P3 = backlight, P4..P7 = D4..D7
#ifndef ROOM_LIQUIDCRYSTAL_I2C_H
#define ROOM_LIQUIDCRYSTAL_I2C_H

#include <Arduino.h>
#include <Print.h>

class LiquidCrystal_I2C : public Print {
 public:
  LiquidCrystal_I2C(uint8_t address, uint8_t cols = 16, uint8_t rows = 2);

  void init();
  void begin();
  void begin(uint8_t cols, uint8_t rows);

  void clear();
  void home();
  void setCursor(uint8_t col, uint8_t row);

  void display();
  void noDisplay();
  void cursor();
  void noCursor();
  void blink();
  void noBlink();

  void backlight();
  void noBacklight();
  void setBacklight(uint8_t on);

  void scrollDisplayLeft();
  void scrollDisplayRight();
  void leftToRight();
  void rightToLeft();
  void autoscroll();
  void noAutoscroll();

  void createChar(uint8_t slot, const uint8_t rows[8]);

  void command(uint8_t value);
  virtual size_t write(uint8_t value);
  using Print::write;

 private:
  void send(uint8_t value, uint8_t registerSelect);
  void writeNibble(uint8_t nibble, uint8_t registerSelect);
  void expanderWrite(uint8_t bits);

  uint8_t _address;
  uint8_t _cols;
  uint8_t _rows;
  uint8_t _backlight;
  uint8_t _displayControl;
  uint8_t _entryMode;
};

#endif
