#include "LiquidCrystal_I2C.h"

#include <Wire.h>

namespace {
// Expander bits.
const uint8_t BIT_RS = 0x01;
const uint8_t BIT_ENABLE = 0x04;
const uint8_t BIT_BACKLIGHT = 0x08;

// HD44780 instructions.
const uint8_t CMD_CLEAR = 0x01;
const uint8_t CMD_HOME = 0x02;
const uint8_t CMD_ENTRY_MODE = 0x04;
const uint8_t CMD_DISPLAY_CONTROL = 0x08;
const uint8_t CMD_SHIFT = 0x10;
const uint8_t CMD_FUNCTION_SET = 0x20;
const uint8_t CMD_SET_CGRAM = 0x40;
const uint8_t CMD_SET_DDRAM = 0x80;

const uint8_t ENTRY_INCREMENT = 0x02;
const uint8_t ENTRY_SHIFT = 0x01;
const uint8_t DISPLAY_ON = 0x04;
const uint8_t CURSOR_ON = 0x02;
const uint8_t BLINK_ON = 0x01;
const uint8_t SHIFT_DISPLAY = 0x08;
const uint8_t SHIFT_RIGHT = 0x04;
const uint8_t FUNCTION_TWO_LINES = 0x08;
}  // namespace

LiquidCrystal_I2C::LiquidCrystal_I2C(uint8_t address, uint8_t cols, uint8_t rows)
    : _address(address),
      _cols(cols),
      _rows(rows),
      _backlight(0),
      _displayControl(DISPLAY_ON),
      _entryMode(ENTRY_INCREMENT) {}

void LiquidCrystal_I2C::init() {
  Wire.begin();

  // The controller needs 40 ms after power-up before it accepts instructions.
  delay(50);
  expanderWrite(0);

  // Reset sequence of the datasheet: whatever state the controller is in,
  // three "8-bit mode" nibbles then one "4-bit mode" nibble leave it in 4-bit mode.
  writeNibble(0x03, 0);
  delayMicroseconds(4500);
  writeNibble(0x03, 0);
  delayMicroseconds(4500);
  writeNibble(0x03, 0);
  delayMicroseconds(150);
  writeNibble(0x02, 0);

  command(CMD_FUNCTION_SET | (_rows > 1 ? FUNCTION_TWO_LINES : 0));
  _displayControl = DISPLAY_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
  clear();
  _entryMode = ENTRY_INCREMENT;
  command(CMD_ENTRY_MODE | _entryMode);
  home();
}

void LiquidCrystal_I2C::begin() { init(); }

void LiquidCrystal_I2C::begin(uint8_t cols, uint8_t rows) {
  _cols = cols;
  _rows = rows;
  init();
}

void LiquidCrystal_I2C::clear() {
  command(CMD_CLEAR);
  delayMicroseconds(2000);
}

void LiquidCrystal_I2C::home() {
  command(CMD_HOME);
  delayMicroseconds(2000);
}

void LiquidCrystal_I2C::setCursor(uint8_t col, uint8_t row) {
  static const uint8_t rowStart[] = {0x00, 0x40, 0x14, 0x54};
  if (row >= _rows) row = _rows - 1;
  if (row > 3) row = 3;
  command(CMD_SET_DDRAM | (col + rowStart[row]));
}

void LiquidCrystal_I2C::display() {
  _displayControl |= DISPLAY_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
}

void LiquidCrystal_I2C::noDisplay() {
  _displayControl &= ~DISPLAY_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
}

void LiquidCrystal_I2C::cursor() {
  _displayControl |= CURSOR_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
}

void LiquidCrystal_I2C::noCursor() {
  _displayControl &= ~CURSOR_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
}

void LiquidCrystal_I2C::blink() {
  _displayControl |= BLINK_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
}

void LiquidCrystal_I2C::noBlink() {
  _displayControl &= ~BLINK_ON;
  command(CMD_DISPLAY_CONTROL | _displayControl);
}

void LiquidCrystal_I2C::backlight() { setBacklight(1); }

void LiquidCrystal_I2C::noBacklight() { setBacklight(0); }

void LiquidCrystal_I2C::setBacklight(uint8_t on) {
  _backlight = on ? BIT_BACKLIGHT : 0;
  expanderWrite(0);
}

void LiquidCrystal_I2C::scrollDisplayLeft() { command(CMD_SHIFT | SHIFT_DISPLAY); }

void LiquidCrystal_I2C::scrollDisplayRight() {
  command(CMD_SHIFT | SHIFT_DISPLAY | SHIFT_RIGHT);
}

void LiquidCrystal_I2C::leftToRight() {
  _entryMode |= ENTRY_INCREMENT;
  command(CMD_ENTRY_MODE | _entryMode);
}

void LiquidCrystal_I2C::rightToLeft() {
  _entryMode &= ~ENTRY_INCREMENT;
  command(CMD_ENTRY_MODE | _entryMode);
}

void LiquidCrystal_I2C::autoscroll() {
  _entryMode |= ENTRY_SHIFT;
  command(CMD_ENTRY_MODE | _entryMode);
}

void LiquidCrystal_I2C::noAutoscroll() {
  _entryMode &= ~ENTRY_SHIFT;
  command(CMD_ENTRY_MODE | _entryMode);
}

void LiquidCrystal_I2C::createChar(uint8_t slot, const uint8_t rows[8]) {
  slot &= 0x07;
  command(CMD_SET_CGRAM | (slot << 3));
  for (uint8_t i = 0; i < 8; i++) {
    write(rows[i]);
  }
  // Back to display memory, so that the next write prints a character.
  command(CMD_SET_DDRAM);
}

void LiquidCrystal_I2C::command(uint8_t value) { send(value, 0); }

size_t LiquidCrystal_I2C::write(uint8_t value) {
  send(value, BIT_RS);
  return 1;
}

void LiquidCrystal_I2C::send(uint8_t value, uint8_t registerSelect) {
  writeNibble(value >> 4, registerSelect);
  writeNibble(value & 0x0F, registerSelect);
}

// The controller reads D4..D7 and RS on the falling edge of E.
void LiquidCrystal_I2C::writeNibble(uint8_t nibble, uint8_t registerSelect) {
  uint8_t bits = (nibble << 4) | registerSelect;
  expanderWrite(bits | BIT_ENABLE);
  delayMicroseconds(1);
  expanderWrite(bits);
  delayMicroseconds(50);
}

void LiquidCrystal_I2C::expanderWrite(uint8_t bits) {
  Wire.beginTransmission(_address);
  Wire.write(bits | _backlight);
  Wire.endTransmission();
}
