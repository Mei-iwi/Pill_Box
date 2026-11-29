#pragma once

#include <stdint.h>

class ButtonDriver {
public:
    void begin();
    bool wasPressed(uint8_t slot);
};
