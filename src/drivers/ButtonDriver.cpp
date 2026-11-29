#include "drivers/ButtonDriver.h"
#include "config/Pins.h"
#include <Arduino.h>

namespace {
struct Input {
    int pin;
    volatile uint32_t releasedAt;
    volatile uint8_t pending;
};
Input inputs[3]{};
portMUX_TYPE lock = portMUX_INITIALIZER_UNLOCKED;
constexpr uint32_t debounceUs = 20000;

void IRAM_ATTR onEdge(void* arg) {
    auto& input = *static_cast<Input*>(arg);
    const uint32_t now = micros();
    portENTER_CRITICAL_ISR(&lock);
    if (digitalRead(input.pin) == HIGH) {
        input.releasedAt = now;
    } else if (now - input.releasedAt >= debounceUs && input.pending < 255) {
        ++input.pending;
    }
    portEXIT_CRITICAL_ISR(&lock);
}
}

void ButtonDriver::begin() {
    for (uint8_t i = 0; i < 3; ++i) {
        auto& input = inputs[i];
        input.pin = Pins::SLOT_BUTTONS[i];
        pinMode(input.pin, INPUT_PULLUP);
        input.releasedAt = micros() - debounceUs;
        attachInterruptArg(input.pin, onEdge, &input, CHANGE);
    }
}

bool ButtonDriver::wasPressed(uint8_t slot) {
    if (slot < 1 || slot > 3) return false;
    portENTER_CRITICAL(&lock);
    auto& count = inputs[slot - 1].pending;
    const bool pressed = count > 0;
    if (pressed) --count;
    portEXIT_CRITICAL(&lock);
    return pressed;
}
