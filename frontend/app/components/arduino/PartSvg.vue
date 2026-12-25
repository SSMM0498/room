<template>
  <g
    :transform="partTransform"
    class="select-none"
    @mouseenter="emit('part-hover', part.id)"
    @mouseleave="emit('part-hover', null)"
  >
    <!-- Selection highlight -->
    <rect
      v-if="selected"
      :x="bounds.x - 6"
      :y="bounds.y - 6"
      :width="bounds.w + 12"
      :height="bounds.h + 12"
      rx="6"
      fill="none"
      stroke="#2b7fff"
      stroke-width="2"
      stroke-dasharray="4 3"
    />

    <!-- ARDUINO UNO R3 -->
    <template v-if="part.type === 'arduino-uno'">
      <!-- Main PCB -->
      <rect x="-12" y="-10" :width="27 * G" :height="19.5 * G" rx="8" fill="#006b76" stroke="#004d56" stroke-width="2" />
      <!-- USB-B port -->
      <rect x="-22" y="28" width="38" height="58" rx="3" fill="#cbd5e1" stroke="#64748b" stroke-width="1.5" />
      <rect x="-24" y="34" width="12" height="46" rx="2" fill="#94a3b8" />
      <!-- DC Barrel Jack -->
      <rect x="-18" y="210" width="48" height="44" rx="3" fill="#1e293b" stroke="#0f172a" stroke-width="1.5" />
      <!-- Reset button (clickable during simulation) -->
      <g
        class="cursor-pointer"
        @click.stop="emit('uno-reset')"
      >
        <rect x="8" y="-4" width="22" height="18" rx="3" fill="#e2e8f0" stroke="#64748b" stroke-width="1" />
        <circle cx="19" cy="5" r="5" fill="#ef4444" stroke="#991b1b" stroke-width="1" />
        <title>RESET</title>
      </g>
      <!-- Crystal & ATmega328P MCU -->
      <rect x="76" y="72" width="28" height="12" rx="5" fill="#cbd5e1" stroke="#64748b" stroke-width="1" />
      <rect x="135" y="168" width="175" height="44" rx="3" fill="#1e293b" stroke="#0f172a" stroke-width="1.5" />
      <circle cx="144" cy="190" r="4" fill="#334155" />
      <text x="222" y="194" text-anchor="middle" fill="#94a3b8" font-size="9" font-family="monospace">ATMEGA328P-PU</text>

      <!-- Board branding -->
      <text x="155" y="96" fill="#e2f1f2" font-size="18" font-weight="700" font-family="sans-serif">Arduino</text>
      <text x="234" y="96" fill="#5eead4" font-size="14" font-weight="700" font-family="sans-serif">UNO</text>
      <text x="155" y="112" fill="#99f6e4" font-size="8" font-family="monospace">rOOm Simulator</text>

      <!-- Status LEDs: ON, L (pin 13), TX, RX -->
      <g transform="translate(335, 68)">
        <circle cx="0" cy="0" r="4.5" :fill="isRunning ? '#22c55e' : '#14532d'" />
        <circle v-if="isRunning" cx="0" cy="0" r="8" fill="#22c55e" opacity="0.35" />
        <text x="10" y="3" fill="#e2f1f2" font-size="8" font-family="monospace">ON</text>
      </g>
      <g transform="translate(132, 48)">
        <circle cx="0" cy="0" r="4.5" :fill="ledL ? '#facc15' : '#422006'" />
        <circle v-if="ledL" cx="0" cy="0" r="9" fill="#facc15" opacity="0.45" />
        <text x="-12" y="3" fill="#e2f1f2" font-size="8" font-family="monospace">L</text>
      </g>
      <g transform="translate(92, 118)">
        <circle cx="0" cy="0" r="3.5" :fill="ledTX ? '#f97316' : '#431407'" />
        <text x="8" y="3" fill="#e2f1f2" font-size="7" font-family="monospace">TX</text>
        <circle cx="0" cy="14" r="3.5" :fill="ledRX ? '#f97316' : '#431407'" />
        <text x="8" y="17" fill="#e2f1f2" font-size="7" font-family="monospace">RX</text>
      </g>

      <!-- Header black strips -->
      <rect :x="5.5 * G" :y="-0.5 * G" :width="20 * G" :height="G" rx="2" fill="#0f172a" />
      <rect :x="8.5 * G" :y="17.5 * G" :width="16.5 * G" :height="G" rx="2" fill="#0f172a" />

      <!-- Pin labels -->
      <g font-size="6.5" font-family="monospace" fill="#e2f1f2">
        <text
          v-for="pin in unoPins"
          :key="pin.name"
          :x="pin.dx * G"
          :y="pin.dy === 0 ? 15 : 18 * G - 10"
          text-anchor="middle"
        >{{ pin.name.replace('.1', '').replace('.2', '').replace('.3', '') }}</text>
      </g>
    </template>

    <!-- BREADBOARD 400 -->
    <template v-else-if="part.type === 'breadboard-400'">
      <rect :x="-0.8 * G" :y="-3.8 * G" :width="30.6 * G" :height="17.6 * G" rx="6" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.5" />
      <!-- Top power rails -->
      <line :x1="0.8 * G" :y1="-3.4 * G" :x2="29.2 * G" :y2="-3.4 * G" stroke="#ef4444" stroke-width="1.5" />
      <line :x1="0.8 * G" :y1="-1.6 * G" :x2="29.2 * G" :y2="-1.6 * G" stroke="#3b82f6" stroke-width="1.5" />
      <text :x="0.7 * G" :y="-2.8 * G" fill="#ef4444" font-size="10" font-weight="700">+</text>
      <text :x="0.7 * G" :y="-1.8 * G" fill="#3b82f6" font-size="10" font-weight="700">−</text>

      <!-- Bottom power rails -->
      <line :x1="0.8 * G" :y1="11.6 * G" :x2="29.2 * G" :y2="11.6 * G" stroke="#ef4444" stroke-width="1.5" />
      <line :x1="0.8 * G" :y1="13.4 * G" :x2="29.2 * G" :y2="13.4 * G" stroke="#3b82f6" stroke-width="1.5" />
      <text :x="0.7 * G" :y="12.2 * G" fill="#ef4444" font-size="10" font-weight="700">+</text>
      <text :x="0.7 * G" :y="13.2 * G" fill="#3b82f6" font-size="10" font-weight="700">−</text>

      <!-- Central ravine -->
      <rect :x="-0.5 * G" :y="4.7 * G" :width="30 * G" :height="0.6 * G" rx="2" fill="#e2e8f0" />

      <!-- Row letters & column numbers -->
      <g font-size="6.5" font-family="monospace" fill="#64748b">
        <text v-for="(l, i) in ['a', 'b', 'c', 'd', 'e']" :key="l" :x="-0.45 * G" :y="i * G + 2.5" text-anchor="middle">{{ l }}</text>
        <text v-for="(l, i) in ['f', 'g', 'h', 'i', 'j']" :key="l" :x="-0.45 * G" :y="(6 + i) * G + 2.5" text-anchor="middle">{{ l }}</text>
        <text
          v-for="col in [1, 5, 10, 15, 20, 25, 30]"
          :key="col"
          :x="(col - 1) * G"
          :y="-0.75 * G"
          text-anchor="middle"
        >{{ col }}</text>
      </g>
    </template>

    <!-- LED -->
    <template v-else-if="part.type === 'led'">
      <line x1="0" y1="0" x2="0" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <line :x1="G" y1="0" :x2="G" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <ellipse :cx="G / 2" cy="-16" rx="11" ry="12" :fill="ledBaseColor" stroke="#1e293b" stroke-width="1" opacity="0.88" />
      <circle
        v-if="(visual?.brightness ?? 0) > 0.01"
        :cx="G / 2"
        cy="-16"
        :r="10 + (visual?.brightness ?? 0) * 14"
        :fill="ledGlowColor"
        :opacity="Math.min(0.85, (visual?.brightness ?? 0) * 0.85)"
      />
      <rect :x="G / 2 - 12" y="-10" width="24" height="4" rx="1.5" :fill="ledBaseColor" />
      <text x="0" y="10" font-size="6" fill="#64748b" text-anchor="middle">+</text>
      <text :x="G" y="10" font-size="6" fill="#64748b" text-anchor="middle">−</text>
    </template>

    <!-- LED RGB -->
    <template v-else-if="part.type === 'led-rgb'">
      <line v-for="i in 4" :key="i" :x1="(i - 1) * G" y1="0" :x2="(i - 1) * G" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <ellipse :cx="1.5 * G" cy="-18" rx="16" ry="15" :fill="rgbMixedColor" stroke="#334155" stroke-width="1.2" />
      <circle
        v-if="rgbIntensity > 0.02"
        :cx="1.5 * G"
        cy="-18"
        :r="15 + rgbIntensity * 16"
        :fill="rgbMixedColor"
        :opacity="Math.min(0.8, rgbIntensity * 0.75)"
      />
      <g font-size="6" font-family="monospace" fill="#64748b" text-anchor="middle">
        <text x="0" y="10">R</text>
        <text :x="G" y="10">{{ part.props?.common === 'anode' ? '+' : '−' }}</text>
        <text :x="2 * G" y="10">G</text>
        <text :x="3 * G" y="10">B</text>
      </g>
    </template>

    <!-- RESISTOR -->
    <template v-else-if="part.type === 'resistor'">
      <line x1="0" y1="0" :x2="4 * G" y2="0" stroke="#94a3b8" stroke-width="2" />
      <rect :x="0.9 * G" y="-6" :width="2.2 * G" height="12" rx="4" fill="#e6cfa3" stroke="#a16207" stroke-width="1" />
      <rect :x="1.15 * G" y="-6" width="3" height="12" :fill="resistorBands[0]" />
      <rect :x="1.55 * G" y="-6" width="3" height="12" :fill="resistorBands[1]" />
      <rect :x="1.95 * G" y="-6" width="3" height="12" :fill="resistorBands[2]" />
      <rect :x="2.55 * G" y="-6" width="3" height="12" :fill="resistorBands[3]" />
      <text
        :x="2 * G"
        y="-9"
        :transform="uprightAt(2 * G, -9)"
        text-anchor="middle"
        font-size="7"
        font-family="monospace"
        fill="#475569"
      >
        {{ formattedOhms }}
      </text>
    </template>

    <!-- PUSHBUTTON -->
    <template v-else-if="part.type === 'pushbutton'">
      <rect :x="-4" :y="-4" :width="2 * G + 8" :height="2 * G + 8" rx="4" fill="#334155" stroke="#0f172a" stroke-width="1.5" />
      <rect :x="3" :y="3" :width="2 * G - 6" :height="2 * G - 6" rx="3" fill="#e2e8f0" />
      <circle
        :cx="G"
        :cy="G"
        :r="isPressed || forcePressed ? 9 : 11"
        :fill="buttonColor"
        stroke="#1e293b"
        stroke-width="1.5"
        class="cursor-pointer"
        @pointerdown.stop="handleButtonDown"
        @pointerup.stop="handleButtonUp"
        @pointerleave="handleButtonLeave"
      >
        <title>Clic = appuyer · Maj+Clic = verrouiller</title>
      </circle>
      <circle v-if="latched" :cx="G" :cy="G" r="4" fill="#ffffff" pointer-events="none" />
    </template>

    <!-- POTENTIOMETER -->
    <template v-else-if="part.type === 'potentiometer'">
      <rect :x="-6" y="-28" :width="2 * G + 12" height="26" rx="4" fill="#1e40af" stroke="#1e3a8a" stroke-width="1.2" />
      <g
        :class="isRunning ? 'cursor-ew-resize' : ''"
        @pointerdown="handlePotDown"
      >
        <circle :cx="G" cy="-15" r="10" fill="#cbd5e1" stroke="#475569" stroke-width="1.5" />
        <line
          :x1="G"
          y1="-15"
          :x2="G + Math.cos(potAngleRad) * 8"
          :y2="-15 + Math.sin(potAngleRad) * 8"
          stroke="#0f172a"
          stroke-width="2.5"
          stroke-linecap="round"
        />
      </g>
      <text
        :x="G"
        y="-32"
        :transform="uprightAt(G, -32)"
        text-anchor="middle"
        font-size="7"
        font-family="monospace"
        fill="#475569"
      >
        {{ Math.round((part.props?.value ?? 0.5) * 100) }}%
      </text>
    </template>

    <!-- PIEZO BUZZER -->
    <template v-else-if="part.type === 'buzzer'">
      <circle :cx="G" cy="-16" r="16" fill="#1e293b" stroke="#0f172a" stroke-width="1.5" />
      <circle :cx="G" cy="-16" r="5" fill="#94a3b8" />
      <line x1="0" y1="0" x2="0" y2="-6" stroke="#94a3b8" stroke-width="2" />
      <line :x1="2 * G" y1="0" :x2="2 * G" y2="-6" stroke="#94a3b8" stroke-width="2" />
      <g v-if="(visual?.frequency ?? 0) > 0">
        <circle :cx="G" cy="-16" r="22" fill="none" stroke="#a855f7" stroke-width="1.5" opacity="0.75" class="animate-ping" />
        <text
          :x="G"
          y="-37"
          :transform="uprightAt(G, -37)"
          text-anchor="middle"
          font-size="7.5"
          font-weight="600"
          fill="#9333ea"
          font-family="monospace"
        >
          {{ visual?.frequency }} Hz
        </text>
      </g>
    </template>

    <!-- PHOTORESISTOR (LDR) -->
    <template v-else-if="part.type === 'photoresistor'">
      <line x1="0" y1="0" x2="0" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <line :x1="2 * G" y1="0" :x2="2 * G" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <ellipse :cx="G" cy="-14" rx="15" ry="9" fill="#fed7aa" stroke="#c2410c" stroke-width="1.2" />
      <path :d="`M ${G - 9} -14 Q ${G - 4} -19 ${G} -14 T ${G + 9} -14`" fill="none" stroke="#9a3412" stroke-width="1.8" />
      <text
        :x="G"
        y="-26"
        :transform="uprightAt(G, -26)"
        text-anchor="middle"
        font-size="7"
        font-family="monospace"
        fill="#ea580c"
      >
        ☀ {{ Math.round(part.props?.light ?? 50) }}%
      </text>
    </template>

    <!-- TMP36 -->
    <template v-else-if="part.type === 'tmp36'">
      <line v-for="i in 3" :key="i" :x1="(i - 1) * G" y1="0" :x2="(i - 1) * G" y2="-8" stroke="#94a3b8" stroke-width="2" />
      <path :d="`M -4 -8 L ${2 * G + 4} -8 L ${2 * G + 4} -20 A ${G + 4} 8 0 0 0 -4 -20 Z`" fill="#1e293b" stroke="#0f172a" stroke-width="1.2" />
      <text :x="G" y="-12" text-anchor="middle" font-size="6.5" fill="#e2e8f0" font-family="monospace">TMP36</text>
      <text
        :x="G"
        y="-28"
        :transform="uprightAt(G, -28)"
        text-anchor="middle"
        font-size="7"
        font-family="monospace"
        fill="#dc2626"
      >
        {{ part.props?.tempC ?? 25 }}°C
      </text>
    </template>

    <!-- SERVO SG90 -->
    <template v-else-if="part.type === 'servo'">
      <rect x="-10" y="-56" :width="2 * G + 20" height="48" rx="4" fill="#2563eb" stroke="#1e40af" stroke-width="1.5" />
      <line x1="0" y1="0" x2="0" y2="-8" stroke="#78350f" stroke-width="2.5" />
      <line :x1="G" y1="0" :x2="G" y2="-8" stroke="#dc2626" stroke-width="2.5" />
      <line :x1="2 * G" y1="0" :x2="2 * G" y2="-8" stroke="#f97316" stroke-width="2.5" />
      <!-- Rotating horn -->
      <g :transform="`translate(${G}, -34) rotate(${servoDisplayAngle - 90})`">
        <rect x="-4" y="-24" width="8" height="28" rx="4" fill="#f8fafc" stroke="#94a3b8" stroke-width="1" />
        <circle cx="0" cy="0" r="6" fill="#e2e8f0" stroke="#64748b" stroke-width="1" />
      </g>
      <text
        :x="G"
        y="-62"
        :transform="uprightAt(G, -62)"
        text-anchor="middle"
        font-size="7.5"
        font-family="monospace"
        fill="#1d4ed8"
      >
        {{ servoDisplayAngle }}°
      </text>
    </template>

    <!-- HC-SR04 ULTRASONIC -->
    <template v-else-if="part.type === 'hc-sr04'">
      <rect x="-12" y="-54" :width="3 * G + 24" height="44" rx="4" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.5" />
      <circle cx="8" cy="-32" r="14" fill="#cbd5e1" stroke="#475569" stroke-width="2" />
      <circle cx="8" cy="-32" r="9" fill="#334155" />
      <circle :cx="3 * G - 8" cy="-32" r="14" fill="#cbd5e1" stroke="#475569" stroke-width="2" />
      <circle :cx="3 * G - 8" cy="-32" r="9" fill="#334155" />
      <line v-for="i in 4" :key="i" :x1="(i - 1) * G" y1="0" :x2="(i - 1) * G" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <text
        :x="1.5 * G"
        y="-60"
        :transform="uprightAt(1.5 * G, -60)"
        text-anchor="middle"
        font-size="7.5"
        font-family="monospace"
        fill="#1e40af"
      >
        {{ part.props?.distanceCm ?? 100 }} cm
      </text>
    </template>

    <!-- LCD 16x2 I2C -->
    <template v-else-if="part.type === 'lcd-1602-i2c'">
      <rect x="-16" y="-82" width="184" height="72" rx="5" fill="#15803d" stroke="#14532d" stroke-width="1.5" />
      <rect
        x="-6"
        y="-70"
        width="164"
        height="48"
        rx="3"
        :fill="lcdBacklight ? '#84cc16' : '#365314'"
        stroke="#0f172a"
        stroke-width="1.5"
      />
      <text x="1" y="-51" font-family="monospace" font-size="11.5" :fill="lcdBacklight ? '#0f172a' : '#4d7c0f'" xml:space="preserve">{{ lcdLine0 }}</text>
      <text x="1" y="-33" font-family="monospace" font-size="11.5" :fill="lcdBacklight ? '#0f172a' : '#4d7c0f'" xml:space="preserve">{{ lcdLine1 }}</text>
      <!-- Custom characters (createChar), drawn pixel by pixel -->
      <rect
        v-for="(px, i) in lcdCustomPixels"
        :key="`lcd-px-${i}`"
        :x="px.x"
        :y="px.y"
        :width="LCD_PIXEL_W"
        :height="LCD_PIXEL_H"
        :fill="lcdBacklight ? '#0f172a' : '#4d7c0f'"
      />
      <!-- Cursor: an underline, or a blinking block -->
      <template v-if="lcdCursor">
        <rect
          v-if="lcdCursor.blink"
          :x="lcdCursor.x"
          :y="lcdCursor.y - 9.5"
          :width="LCD_CELL_W - 1"
          height="11"
          :fill="lcdBacklight ? '#0f172a' : '#4d7c0f'"
        >
          <animate attributeName="opacity" values="0.75;0.75;0;0" dur="0.8s" repeatCount="indefinite" />
        </rect>
        <rect
          v-if="lcdCursor.underline"
          :x="lcdCursor.x"
          :y="lcdCursor.y + 0.8"
          :width="LCD_CELL_W - 1"
          height="1.2"
          :fill="lcdBacklight ? '#0f172a' : '#4d7c0f'"
        />
      </template>
      <line v-for="i in 4" :key="i" :x1="(i - 1) * G" y1="0" :x2="(i - 1) * G" y2="-10" stroke="#94a3b8" stroke-width="2" />
      <text x="135" y="-73" font-size="6.5" font-family="monospace" fill="#dcfce7">{{ part.props?.address ?? '0x27' }}</text>
    </template>

    <!-- 7-SEGMENT DISPLAY -->
    <template v-else-if="part.type === 'seg7'">
      <rect x="-4" y="-56" width="40" height="50" rx="3" fill="#1f1b1b" stroke="#0f172a" stroke-width="1.5" />
      <line
        v-for="(s, i) in SEG_LINES"
        :key="i"
        :x1="s[0]" :y1="s[1]" :x2="s[2]" :y2="s[3]"
        stroke-width="3.5"
        stroke-linecap="round"
        :stroke="visual?.segments?.[i] ? '#ef4444' : '#3a0d0d'"
      />
      <circle cx="30" cy="-12" r="2.4" :fill="visual?.segments?.[7] ? '#ef4444' : '#3a0d0d'" />
      <line v-for="pin in pins" :key="pin.name" :x1="pin.dx * G" y1="0" :x2="pin.dx * G" y2="-6" stroke="#94a3b8" stroke-width="2" />
    </template>

    <!-- RELAY MODULE -->
    <template v-else-if="part.type === 'relay'">
      <rect x="-6" y="-38" :width="6 * G + 12" height="34" rx="4" fill="#1d4ed8" stroke="#1e3a8a" stroke-width="1.5" />
      <rect x="2" y="-32" width="26" height="22" rx="2" fill="#0f172a" />
      <circle
        cx="42" cy="-21" r="4"
        :fill="visual?.relayOn ? '#22c55e' : '#14532d'"
      />
      <circle v-if="visual?.relayOn" cx="42" cy="-21" r="7" fill="#22c55e" opacity="0.35" />
      <text :x="3 * G" y="-6" text-anchor="middle" font-size="6.5" font-family="monospace" fill="#dbeafe">RELAY</text>
      <line v-for="pin in pins" :key="pin.name" :x1="pin.dx * G" y1="0" :x2="pin.dx * G" y2="-6" stroke="#94a3b8" stroke-width="2" />
    </template>

    <!-- DC MOTOR -->
    <template v-else-if="part.type === 'dc-motor'">
      <circle :cx="G / 2" cy="-26" r="18" fill="#64748b" stroke="#334155" stroke-width="1.5" />
      <g :class="(visual?.motorSpin ?? 0) > 0 ? 'arduino-motor-spin' : ''" :style="{ transformOrigin: `${G / 2}px -26px`, transformBox: 'fill-box' }">
        <line :x1="G / 2" y1="-26" :x2="G / 2" y2="-42" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" />
        <line :x1="G / 2 - 12" y1="-26" :x2="G / 2 + 12" y2="-26" stroke="#94a3b8" stroke-width="2" opacity="0.5" />
      </g>
      <circle :cx="G / 2" cy="-26" r="4" fill="#cbd5e1" />
      <line x1="0" y1="0" x2="0" y2="-8" stroke="#dc2626" stroke-width="2" />
      <line :x1="G" y1="0" :x2="G" y2="-8" stroke="#1e293b" stroke-width="2" />
      <text x="0" y="10" font-size="6" fill="#64748b" text-anchor="middle">+</text>
      <text :x="G" y="10" font-size="6" fill="#64748b" text-anchor="middle">−</text>
    </template>

    <!-- Lock indicator -->
    <g v-if="part.props?.locked" :transform="`translate(${bounds.x + bounds.w + 4}, ${bounds.y - 4})`" pointer-events="none">
      <rect x="-4" y="0" width="8" height="6" rx="1" fill="#64748b" />
      <path d="M -2 0 A 2 2 0 0 1 2 0" fill="none" stroke="#64748b" stroke-width="1.2" />
    </g>

    <!-- Warning badge on component if any runtime/prelaunch problem targets it -->
    <g v-if="hasWarning" transform="translate(-8, -14)">
      <circle cx="0" cy="0" r="7" fill="#f59e0b" stroke="#fff" stroke-width="1" />
      <text x="0" y="3" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">!</text>
    </g>

    <!-- Connection Pins / Holes -->
    <g v-for="pin in pins" :key="pin.name">
      <circle
        :cx="pin.dx * G"
        :cy="pin.dy * G"
        :r="part.type === 'breadboard-400' ? 3.2 : 4.2"
        :fill="pinFill(pin.name)"
        :stroke="pinStroke(pin.name)"
        :stroke-width="isPinHighlighted(pin.name) ? 2 : 1"
        class="cursor-crosshair"
        :data-pin="`${part.id}:${pin.name}`"
        @mouseenter.stop="emit('pin-hover', `${part.id}:${pin.name}`)"
        @mouseleave.stop="emit('pin-hover', null)"
        @pointerdown.stop="emit('pin-down', `${part.id}:${pin.name}`, $event)"
        @click.stop="emit('pin-click', `${part.id}:${pin.name}`, $event)"
      >
        <title>{{ part.id }}:{{ pin.name }} ({{ pin.label }})</title>
      </circle>
      <text
        v-if="showPinNames && part.type !== 'breadboard-400' && part.type !== 'arduino-uno'"
        :x="pin.dx * G"
        :y="pin.dy * G + 14"
        :transform="uprightAt(pin.dx * G, pin.dy * G + 14)"
        text-anchor="middle"
        font-size="6.5"
        font-family="monospace"
        fill="#475569"
        pointer-events="none"
      >{{ pin.name }}</text>
    </g>
  </g>
</template>

<script setup lang="ts">
import type { ArduinoPart, ComponentRuntimeVisual, LedColor } from '~/types/arduino';
import {
  formatOhms,
  getPartLocalBounds,
  getPartPins,
  getResistorBands,
  GRID_PX,
  UNO_PINS,
} from '~/lib/arduino/parts';

const G = GRID_PX;

// 7-segment segment line geometry [x1,y1,x2,y2] in order a,b,c,d,e,f,g
const SEG_LINES: number[][] = [
  [6, -50, 26, -50], // a top
  [27, -48, 27, -32], // b top-right
  [27, -30, 27, -14], // c bottom-right
  [6, -12, 26, -12], // d bottom
  [5, -30, 5, -14], // e bottom-left
  [5, -48, 5, -32], // f top-left
  [6, -31, 26, -31], // g middle
];

const props = defineProps<{
  part: ArduinoPart;
  selected: boolean;
  isRunning: boolean;
  ledL: boolean;
  ledTX: boolean;
  ledRX: boolean;
  visual?: ComponentRuntimeVisual;
  highlightedPins: Set<string>;
  faultyPins: Set<string>;
  pinOverload: Record<string, boolean>;
  hasWarning: boolean;
  showPinNames?: boolean;
  /** Replay of a course: shows a push button held down (or released), whatever the pointer does. */
  forcePressed?: boolean;
}>();

const emit = defineEmits<{
  'pin-click': [pinRef: string, event: MouseEvent];
  'pin-down': [pinRef: string, event: PointerEvent];
  'pin-hover': [pinRef: string | null];
  'part-hover': [partId: string | null];
  'button-state': [partId: string, pressed: boolean];
  'pot-change': [partId: string, value: number];
  'uno-reset': [];
}>();

const pins = computed(() => getPartPins(props.part.type));
const unoPins = UNO_PINS;

const partTransform = computed(() => {
  const px = props.part.x * G;
  const py = props.part.y * G;
  return `translate(${px}, ${py}) rotate(${props.part.rot})`;
});

const bounds = computed(() => getPartLocalBounds(props.part.type));

function uprightAt(cx: number, cy: number): string {
  if (props.part.rot === 0) return '';
  return `rotate(${-props.part.rot}, ${cx}, ${cy})`;
}

const LED_HEX: Record<LedColor, string> = {
  red: '#ef4444',
  green: '#22c55e',
  yellow: '#eab308',
  blue: '#3b82f6',
};

const ledBaseColor = computed(() => LED_HEX[(props.part.props?.color as LedColor) || 'red'] ?? '#ef4444');
const ledGlowColor = computed(() => ledBaseColor.value);

const rgbIntensity = computed(() => {
  const [r, g, b] = props.visual?.rgb ?? [0, 0, 0];
  return Math.max(r, g, b);
});

const rgbMixedColor = computed(() => {
  const [r, g, b] = props.visual?.rgb ?? [0, 0, 0];
  if (r + g + b < 0.02) return '#cbd5e1';
  const rr = Math.round(Math.min(1, r) * 255);
  const gg = Math.round(Math.min(1, g) * 255);
  const bb = Math.round(Math.min(1, b) * 255);
  return `rgb(${rr}, ${gg}, ${bb})`;
});

const resistorBands = computed(() => getResistorBands(props.part.props?.ohms ?? 220));
const formattedOhms = computed(() => formatOhms(props.part.props?.ohms ?? 220));

const buttonColor = computed(() => {
  const map: Record<string, string> = {
    blue: '#3b82f6',
    red: '#ef4444',
    green: '#22c55e',
    yellow: '#eab308',
  };
  return map[props.part.props?.color ?? 'blue'] ?? '#3b82f6';
});

const isPressed = ref(false);
const latched = ref(false);

watch(() => props.isRunning, (running) => {
  if (!running) {
    isPressed.value = false;
    latched.value = false;
  }
});

function handleButtonDown(ev: MouseEvent) {
  if (!props.isRunning) return;
  if (ev.shiftKey) {
    latched.value = !latched.value;
    isPressed.value = latched.value;
    emit('button-state', props.part.id, latched.value);
    return;
  }
  isPressed.value = true;
  emit('button-state', props.part.id, true);
}

function handleButtonUp() {
  if (!props.isRunning || latched.value) return;
  if (isPressed.value) {
    isPressed.value = false;
    emit('button-state', props.part.id, false);
  }
}

function handleButtonLeave() {
  if (!props.isRunning || latched.value) return;
  if (isPressed.value) {
    isPressed.value = false;
    emit('button-state', props.part.id, false);
  }
}

const potAngleRad = computed(() => {
  const v = props.part.props?.value ?? 0.5;
  const deg = -225 + v * 270;
  return (deg * Math.PI) / 180;
});

function handlePotDown(ev: PointerEvent) {
  if (!props.isRunning) return;
  ev.stopPropagation();
  const startX = ev.clientX;
  const startY = ev.clientY;
  const startVal = props.part.props?.value ?? 0.5;

  const onMove = (me: PointerEvent) => {
    const delta = (me.clientX - startX - (me.clientY - startY)) / 120;
    const next = Math.min(1, Math.max(0, Math.round((startVal + delta) * 100) / 100));
    emit('pot-change', props.part.id, next);
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

const servoDisplayAngle = computed(() => {
  return props.visual?.servoAngle ?? props.part.props?.angle ?? 0;
});

const lcdBacklight = computed(() => props.visual?.lcd?.backlight ?? false);
const lcdLine0 = computed(() => props.visual?.lcd?.lines[0] ?? '                ');
const lcdLine1 = computed(() => props.visual?.lcd?.lines[1] ?? '                ');

// Geometry of a character cell of the display, matching the monospace text above.
const LCD_CELL_W = 6.9;
const LCD_TEXT_X = 1;
const LCD_BASELINES = [-51, -33];
const LCD_PIXEL_W = (LCD_CELL_W - 1) / 5;
const LCD_PIXEL_H = 10 / 8;

const lcdCustomPixels = computed(() => {
  const lcd = props.visual?.lcd;
  const pixels: Array<{ x: number; y: number }> = [];
  if (!lcd?.customCells || !lcd.customChars) return pixels;
  lcd.customCells.forEach((cells, row) => {
    cells.forEach((slot, col) => {
      const glyph = slot >= 0 ? lcd.customChars![slot] : undefined;
      if (!glyph) return;
      glyph.forEach((bits, glyphRow) => {
        for (let bit = 0; bit < 5; bit++) {
          if (bits & (0x10 >> bit)) {
            pixels.push({
              x: LCD_TEXT_X + col * LCD_CELL_W + bit * LCD_PIXEL_W,
              y: LCD_BASELINES[row]! - 8.5 + glyphRow * LCD_PIXEL_H,
            });
          }
        }
      });
    });
  });
  return pixels;
});

const lcdCursor = computed(() => {
  const lcd = props.visual?.lcd;
  if (!lcd || (!lcd.cursorVisible && !lcd.blink)) return null;
  return {
    x: LCD_TEXT_X + lcd.cursorCol * LCD_CELL_W,
    y: LCD_BASELINES[lcd.cursorRow] ?? LCD_BASELINES[0]!,
    underline: lcd.cursorVisible,
    blink: lcd.blink,
  };
});

function isPinHighlighted(pinName: string): boolean {
  return props.highlightedPins.has(`${props.part.id}:${pinName}`);
}

function pinFill(pinName: string): string {
  const ref = `${props.part.id}:${pinName}`;
  if (props.faultyPins.has(ref)) return '#ef4444';
  if (props.part.type === 'arduino-uno' && props.pinOverload[pinName]) return '#f59e0b';
  if (props.highlightedPins.has(ref)) return '#2b7fff';
  if (props.part.type === 'breadboard-400') return '#334155';
  if (props.part.type === 'arduino-uno') return '#1e293b';
  return '#cbd5e1';
}

function pinStroke(pinName: string): string {
  const ref = `${props.part.id}:${pinName}`;
  if (props.faultyPins.has(ref)) return '#ffffff';
  if (props.highlightedPins.has(ref)) return '#8ec5ff';
  return '#64748b';
}
</script>

<style scoped>
.arduino-motor-spin {
  animation: arduino-motor 0.25s linear infinite;
}
@keyframes arduino-motor {
  to { transform: rotate(360deg); }
}
</style>
