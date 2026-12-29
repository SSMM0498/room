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
      <path :d="UNO_OUTLINE" fill="#000" opacity="0.14" transform="translate(0, 4)" />
      <path :d="UNO_OUTLINE" fill="#0a7f89" stroke="#075f67" stroke-width="2" stroke-linejoin="round" />
      <!-- Tracks, under everything -->
      <g fill="none" stroke="#19949e" stroke-width="1.6" stroke-linejoin="round" opacity="0.65">
        <path d="M160 24 V56 L176 72 H262 L290 100 V150 M176 24 V48 L190 62 H276 L306 92 V150 M192 24 V40 L204 52 H290 L322 84 V160 L330 168 V206" />
        <path d="M304 272 V244 L288 228 V220 M320 272 V240 L304 224 V220 M336 272 V236 L318 218 M192 272 V240 L180 228 V220 M208 272 V236 L196 224 V220" />
        <path d="M40 104 H70 L84 118 M40 112 H64 L82 132" />
      </g>
      <g v-for="[x, y] in [[62, 8], [404, 86], [394, 206], [112, 284]]" :key="`${x}-${y}`">
        <circle :cx="x" :cy="y" r="7.5" fill="#d9c27a" />
        <circle :cx="x" :cy="y" r="5" fill="#063f45" />
      </g>
      <!-- USB-B port -->
      <rect x="-24" y="28" width="42" height="58" rx="3" fill="#aab6c5" stroke="#6b7a8d" stroke-width="1.2" />
      <rect x="-21" y="31" width="36" height="7" rx="2" fill="#e9eef4" />
      <rect x="-21" y="77" width="36" height="6" rx="2" fill="#8593a5" />
      <rect x="-24" y="42" width="9" height="30" rx="1.5" fill="#5c6a7c" />
      <!-- DC barrel jack -->
      <rect x="-20" y="210" width="50" height="44" rx="4" fill="#20242d" stroke="#0c0e13" stroke-width="1.2" />
      <rect x="-17" y="213" width="44" height="6" rx="3" fill="#3d4452" />
      <rect x="-20" y="222" width="8" height="22" rx="2" fill="#08090c" />
      <path d="M8 211 V253" stroke="#0c0e13" stroke-width="1.5" />
      <!-- Capacitors and regulator of the power supply -->
      <g v-for="y in [222, 246]" :key="y">
        <circle cx="52" :cy="y" r="10" fill="#c4cdd8" stroke="#7d8a9b" stroke-width="1" />
        <path :d="`M45 ${y - 7} A10 10 0 0 0 45 ${y + 7} Z`" fill="#2b303a" />
      </g>
      <rect x="76" y="222" width="24" height="18" rx="1.5" fill="#20242d" />
      <rect x="80" y="216" width="16" height="6" rx="1" fill="#c4cdd8" />
      <path d="M80 240 v5 M88 240 v5 M96 240 v5" stroke="#c4cdd8" stroke-width="3" />
      <!-- Reset button (clickable during simulation) -->
      <g
        class="cursor-pointer"
        @click.stop="emit('uno-reset')"
      >
        <rect x="8" y="-4" width="24" height="20" rx="3" fill="#dfe5ec" stroke="#7d8a9b" stroke-width="1" />
        <circle cx="20" cy="6" r="6.5" fill="#b91c1c" />
        <circle cx="20" cy="5.2" r="5" fill="#ef4444" />
        <title>RESET</title>
      </g>
      <!-- USB chip and crystal -->
      <rect x="50" y="42" width="26" height="26" rx="2" fill="#20242d" stroke="#c4cdd8" stroke-width="2.5" stroke-dasharray="1.6 2" />
      <circle cx="55" cy="47" r="1.5" fill="#566073" />
      <rect x="80" y="74" width="30" height="13" rx="6.5" fill="#d5dce5" stroke="#7d8a9b" stroke-width="1" />
      <path d="M87 77.5 H103" stroke="#fff" stroke-width="1.5" stroke-linecap="round" />
      <!-- ATmega328P -->
      <path :d="UNO_CHIP_LEGS" stroke="#c4cdd8" stroke-width="4" />
      <rect x="135" y="168" width="175" height="44" rx="3" fill="#20242d" stroke="#0c0e13" stroke-width="1" />
      <rect x="136" y="169" width="173" height="4" rx="2" fill="#3d4452" />
      <path d="M135 183 a7 7 0 0 1 0 14 Z" fill="#0c0e13" />
      <circle cx="150" cy="204" r="2.5" fill="#3d4452" />
      <text x="224" y="194" text-anchor="middle" fill="#a8b3c2" font-size="9" font-family="monospace">ATMEGA328P-PU</text>
      <!-- Programming header -->
      <rect x="356" y="116" width="24" height="36" rx="2" fill="#15181f" />
      <path d="M363 124 h.01 M373 124 h.01 M363 134 h.01 M373 134 h.01 M363 144 h.01 M373 144 h.01" stroke="#e2c565" stroke-width="4.5" stroke-linecap="square" />

      <!-- Board branding -->
      <text x="155" y="116" fill="#ffffff" font-size="21" font-weight="700" font-family="sans-serif">Arduino</text>
      <rect x="240" y="100" width="44" height="19" rx="9.5" fill="#ffffff" />
      <text x="262" y="114" text-anchor="middle" fill="#0a7f89" font-size="13" font-weight="800" font-family="sans-serif">UNO</text>
      <text x="156" y="132" fill="#b5ebef" font-size="8" font-family="monospace">rOOm Simulator</text>

      <!-- Status LEDs: ON, L (pin 13), TX, RX -->
      <g v-for="led in unoLeds" :key="led.name" :transform="`translate(${led.x}, ${led.y})`">
        <circle v-if="led.on" cx="0" cy="0" r="10" :fill="led.lit" opacity="0.4" />
        <rect x="-5" y="-3" width="10" height="6" rx="1.2" fill="#e8edf3" />
        <rect x="-3" y="-3" width="6" height="6" :fill="led.on ? led.lit : led.off" />
        <text :x="led.left ? -9 : 9" y="2.8" :text-anchor="led.left ? 'end' : 'start'" fill="#ffffff" font-size="8" font-family="monospace">{{ led.name }}</text>
      </g>

      <!-- Headers -->
      <g v-for="[x, y, n] in UNO_HEADERS" :key="`${x}-${y}`">
        <rect :x="x * G" :y="y * G" :width="n * G" :height="G" rx="2" fill="#15181f" />
        <rect :x="x * G + 1" :y="y * G + 0.8" :width="n * G - 2" height="2" rx="1" fill="#3d4452" />
      </g>

      <!-- Pin labels -->
      <g font-family="monospace" fill="#ffffff">
        <text
          v-for="pin in unoPins"
          :key="pin.name"
          :x="pin.dx * G"
          :y="pin.dy === 0 ? 17 : 18 * G - 11"
          :font-size="pin.name.length > 4 && !pin.name.includes('GND') ? 4.8 : 6.5"
          text-anchor="middle"
        >{{ pin.name.replace('.1', '').replace('.2', '').replace('.3', '') }}</text>
      </g>
    </template>

    <!-- BREADBOARD 400 -->
    <template v-else-if="part.type === 'breadboard-400'">
      <rect :x="-0.8 * G" :y="-3.8 * G + 3" :width="30.6 * G" :height="17.6 * G" rx="7" fill="#000" opacity="0.14" />
      <rect :x="-0.8 * G" :y="-3.8 * G" :width="30.6 * G" :height="17.6 * G" rx="7" fill="#fbfcfd" stroke="#cfd8e3" stroke-width="1.5" />
      <!-- The rails are strips of their own -->
      <path :d="`M ${-0.8 * G} ${-1.25 * G} h ${30.6 * G} M ${-0.8 * G} ${11.25 * G} h ${30.6 * G}`" stroke="#dfe5ec" stroke-width="1.5" />
      <g stroke-width="1.8" stroke-linecap="round">
        <path :d="`M ${0.8 * G} ${-3.45 * G} H ${29.2 * G} M ${0.8 * G} ${11.55 * G} H ${29.2 * G}`" stroke="#ef4444" />
        <path :d="`M ${0.8 * G} ${-1.55 * G} H ${29.2 * G} M ${0.8 * G} ${13.45 * G} H ${29.2 * G}`" stroke="#3b82f6" />
      </g>
      <g font-size="11" font-weight="700" text-anchor="middle">
        <text v-for="y in [-3, 12]" :key="y" :x="0.1 * G" :y="y * G + 3.5" fill="#ef4444">+</text>
        <text v-for="y in [-2, 13]" :key="y" :x="0.1 * G" :y="y * G + 3.5" fill="#3b82f6">−</text>
      </g>
      <!-- Central ravine -->
      <rect :x="-0.8 * G + 0.75" :y="4.65 * G" :width="30.6 * G - 1.5" :height="0.7 * G" fill="#e3e9f0" />
      <rect :x="-0.8 * G + 0.75" :y="4.65 * G" :width="30.6 * G - 1.5" height="2.5" fill="#cbd4df" />

      <!-- Row letters & column numbers -->
      <g font-size="6.5" font-family="monospace" fill="#64748b" text-anchor="middle">
        <template v-for="x in [-0.45, 29.45]" :key="x">
          <text v-for="(l, i) in 'abcdefghij'" :key="l" :x="x * G" :y="(i < 5 ? i : i + 1) * G + 2.5">{{ l }}</text>
        </template>
        <template v-for="y in [-0.55, 10.85]" :key="y">
          <text v-for="col in [1, 5, 10, 15, 20, 25, 30]" :key="col" :x="(col - 1) * G" :y="y * G">{{ col }}</text>
        </template>
      </g>
    </template>

    <!-- LED -->
    <template v-else-if="part.type === 'led'">
      <template v-if="(visual?.brightness ?? 0) > 0.01">
        <circle :cx="G / 2" cy="-19" :r="16 + (visual?.brightness ?? 0) * 14" :fill="ledBaseColor" :opacity="0.1 + (visual?.brightness ?? 0) * 0.2" />
        <circle :cx="G / 2" cy="-19" :r="12 + (visual?.brightness ?? 0) * 8" :fill="ledBaseColor" :opacity="0.15 + (visual?.brightness ?? 0) * 0.35" />
      </template>
      <path d="M0 0 V-9 M16 0 V-9" class="part-leg" />
      <path d="M0 0 V-9 M16 0 V-9" class="part-leg-shine" />
      <path d="M-2 -10 V-20 A10 10 0 0 1 18 -20 V-10 Z" :fill="ledBaseColor" />
      <path d="M3.5 -10 V-16 H7 L8 -18 M12.5 -10 V-19 L9.5 -16.5" fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round" opacity="0.28" />
      <path d="M12 -29 A10 10 0 0 1 18 -20 V-10 H13.5 V-20 Q13.5 -25 12 -29 Z" fill="#000" opacity="0.14" />
      <path d="M-2 -10 V-20 A10 10 0 0 1 18 -20 V-10 Z" fill="#000" :opacity="isRunning ? 0.22 * (1 - Math.min(1, visual?.brightness ?? 0)) : 0" />
      <circle v-if="(visual?.brightness ?? 0) > 0.01" :cx="G / 2" cy="-19" r="6" fill="#fff" :opacity="Math.min(1, visual?.brightness ?? 0) * 0.75" />
      <path d="M1.5 -14 V-20 A6.5 6.5 0 0 1 4.6 -25.5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.7" />
      <rect x="-4.5" y="-11.5" width="25" height="4.5" rx="1.8" :fill="ledBaseColor" />
      <rect x="-4.5" y="-9.2" width="25" height="2.2" rx="1.1" fill="#000" opacity="0.2" />
      <text x="0" y="11" class="part-label">+</text>
      <text :x="G" y="11" class="part-label">−</text>
    </template>

    <!-- LED RGB -->
    <template v-else-if="part.type === 'led-rgb'">
      <template v-if="rgbIntensity > 0.02">
        <circle :cx="1.5 * G" cy="-20" :r="20 + rgbIntensity * 16" :fill="rgbMixedColor" :opacity="0.1 + rgbIntensity * 0.18" />
        <circle :cx="1.5 * G" cy="-20" :r="16 + rgbIntensity * 8" :fill="rgbMixedColor" :opacity="0.15 + rgbIntensity * 0.3" />
      </template>
      <path d="M0 0 V-3 L14 -9 M16 0 V-3 L20 -9 M32 0 V-3 L28 -9 M48 0 V-3 L34 -9" class="part-leg" />
      <path d="M0 0 V-3 L14 -9 M16 0 V-3 L20 -9 M32 0 V-3 L28 -9 M48 0 V-3 L34 -9" class="part-leg-shine" />
      <path d="M11 -10 V-19 A13 13 0 0 1 37 -19 V-10 Z" fill="#eef2f6" stroke="#b4c0ce" stroke-width="1" />
      <path v-if="rgbIntensity > 0.02" d="M11 -10 V-19 A13 13 0 0 1 37 -19 V-10 Z" :fill="rgbMixedColor" :opacity="0.35 + 0.6 * Math.min(1, rgbIntensity)" />
      <g :opacity="rgbIntensity > 0.02 ? 0.45 : 1">
        <circle cx="19" cy="-17" r="2.4" fill="#ef4444" />
        <circle cx="24" cy="-20.5" r="2.4" fill="#22c55e" />
        <circle cx="29" cy="-17" r="2.4" fill="#3b82f6" />
      </g>
      <path d="M15 -14 V-19 A9 9 0 0 1 19.5 -26.8" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity="0.85" />
      <rect x="8" y="-11.5" width="32" height="4.5" rx="1.8" fill="#d5dce5" stroke="#b4c0ce" stroke-width="0.8" />
      <text x="0" y="11" class="part-label">R</text>
      <text :x="G" y="11" class="part-label">{{ part.props?.common === 'anode' ? '+' : '−' }}</text>
      <text :x="2 * G" y="11" class="part-label">G</text>
      <text :x="3 * G" y="11" class="part-label">B</text>
    </template>

    <!-- RESISTOR -->
    <template v-else-if="part.type === 'resistor'">
      <path d="M0 0 H64" class="part-leg" />
      <path d="M0 -0.4 H64" class="part-leg-shine" />
      <path :d="RESISTOR_BODY" fill="#ecd2a4" stroke="#b98d4f" stroke-width="1" />
      <rect x="17.5" y="-6.5" width="3.4" height="13" :fill="resistorBands[0]" />
      <rect x="26" y="-5" width="3.4" height="10" :fill="resistorBands[1]" />
      <rect x="32.2" y="-5" width="3.4" height="10" :fill="resistorBands[2]" />
      <rect x="43.4" y="-6.5" width="3.4" height="13" :fill="resistorBands[3]" />
      <path d="M16 3.4 H48" stroke="#000" stroke-width="2.6" stroke-linecap="round" opacity="0.12" />
      <path d="M17 -3 H47" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.5" />
      <!-- Too much power in it: it smokes -->
      <g v-if="visual?.hot" pointer-events="none">
        <path :d="RESISTOR_BODY" fill="#ef4444" opacity="0.55" />
        <path d="M24 -12 q-4 -5 0 -10 t0 -10 M34 -12 q4 -5 0 -10 t0 -10 M43 -12 q-4 -5 0 -10" fill="none" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round" opacity="0.8" />
      </g>
      <text :x="2 * G" y="-10" :transform="uprightAt(2 * G, -10)" class="part-label">{{ formattedOhms }}</text>
    </template>

    <!-- PUSHBUTTON -->
    <template v-else-if="part.type === 'pushbutton'">
      <rect x="-4" y="-2" width="40" height="40" rx="5" fill="#000" opacity="0.16" />
      <rect x="-4" y="-4" width="40" height="40" rx="5" fill="#2b303a" />
      <rect x="1" y="1" width="30" height="30" rx="3" fill="#cfd7e1" />
      <path d="M2.5 29 V4 Q2.5 2.5 4 2.5 H29" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" />
      <path d="M16 3.6 h.01 M28.4 16 h.01 M16 28.4 h.01 M3.6 16 h.01" stroke="#8593a5" stroke-width="2.4" stroke-linecap="round" />
      <g
        class="cursor-pointer"
        @pointerdown.stop="handleButtonDown"
        @pointerup.stop="handleButtonUp"
        @pointerleave="handleButtonLeave"
      >
        <circle :cx="G" :cy="G" r="11" :fill="buttonColor" />
        <circle :cx="G" :cy="G" r="11" fill="#000" opacity="0.35" />
        <circle :cx="G" :cy="isPressed || forcePressed ? G : G - 1" :r="isPressed || forcePressed ? 8.4 : 9.8" :fill="buttonColor" />
        <path v-if="!(isPressed || forcePressed)" d="M9.5 13 A7.2 7.2 0 0 1 16 8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.65" />
        <title>{{ latching ? 'Clic = enfoncer, puis relâcher' : 'Clic = appuyer · Maj+Clic = verrouiller' }}</title>
      </g>
      <circle v-if="latched" :cx="G" :cy="G" r="4" fill="#ffffff" pointer-events="none" />
    </template>

    <!-- POTENTIOMETER -->
    <template v-else-if="part.type === 'potentiometer'">
      <path :d="legs(-4)" class="part-leg" />
      <path :d="legs(-4)" class="part-leg-shine" />
      <rect x="-6" y="-29" width="44" height="27" rx="4" fill="#2563d6" />
      <rect x="-6" y="-6" width="44" height="4" rx="2" fill="#1a49a6" />
      <path d="M-3 -27 H35" stroke="#7ba6f5" stroke-width="1.4" stroke-linecap="round" />
      <path d="M7.5 -7 A12 12 0 1 1 24.5 -7" fill="none" stroke="#a9c5fa" stroke-width="1.4" stroke-dasharray="1.2 2.6" />
      <g
        :class="isRunning ? 'cursor-ew-resize' : ''"
        @pointerdown="handlePotDown"
      >
        <circle :cx="G" cy="-14.6" r="9.6" fill="#93a1b3" />
        <circle :cx="G" cy="-15.6" r="9.2" fill="#eef2f6" />
        <line
          :x1="G - Math.cos(potAngleRad) * 3"
          :y1="-15.6 - Math.sin(potAngleRad) * 3"
          :x2="G + Math.cos(potAngleRad) * 7"
          :y2="-15.6 + Math.sin(potAngleRad) * 7"
          stroke="#2b303a"
          stroke-width="2.6"
          stroke-linecap="round"
        />
      </g>
      <text :x="G" y="-33" :transform="uprightAt(G, -33)" class="part-label">{{ Math.round((part.props?.value ?? 0.5) * 100) }}%</text>
    </template>

    <!-- PIEZO BUZZER -->
    <template v-else-if="part.type === 'buzzer'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <circle :cx="G" cy="-15" r="16" fill="#0c0e13" />
      <circle :cx="G" cy="-16.6" r="15.4" fill="#2b303a" />
      <circle :cx="G" cy="-16.6" r="11" fill="none" stroke="#464e5d" stroke-width="1.4" />
      <circle :cx="G" cy="-16.6" r="3.4" fill="#050608" />
      <path d="M4.5 -21 A12.8 12.8 0 0 1 13 -29" fill="none" stroke="#8b96a7" stroke-width="1.8" stroke-linecap="round" />
      <path d="M4.6 -10 h4.4 M6.8 -12.2 v4.4" stroke="#e8edf3" stroke-width="1.4" stroke-linecap="round" />
      <g v-if="(visual?.frequency ?? 0) > 0">
        <circle :cx="G" cy="-16" r="22" fill="none" stroke="#a855f7" stroke-width="1.5" opacity="0.75" class="animate-ping part-turn" />
        <text :x="G" y="-37" :transform="uprightAt(G, -37)" class="part-label">{{ visual?.frequency }} Hz</text>
      </g>
    </template>

    <!-- PHOTORESISTOR (LDR) -->
    <template v-else-if="part.type === 'photoresistor'">
      <path d="M0 0 V-6 L6 -12 M32 0 V-6 L26 -12" class="part-leg" />
      <path d="M0 0 V-6 L6 -12 M32 0 V-6 L26 -12" class="part-leg-shine" />
      <ellipse :cx="G" cy="-14" rx="14" ry="12" fill="#b98d4f" />
      <ellipse :cx="G" cy="-15.2" rx="14" ry="12" fill="#fbe8c6" />
      <path d="M8.5 -21.6 H23 A2.1 2.1 0 0 1 23 -17.4 H9 A2.1 2.1 0 0 0 9 -13.2 H23 A2.1 2.1 0 0 1 23 -9 H9.5" fill="none" stroke="#d9480f" stroke-width="2" stroke-linecap="round" />
      <path d="M5 -20 A12.4 10.4 0 0 1 10 -24.6" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" />
      <text :x="G" y="-31" :transform="uprightAt(G, -31)" class="part-label">☀ {{ Math.round(part.props?.light ?? 50) }}%</text>
    </template>

    <!-- TMP36 -->
    <template v-else-if="part.type === 'tmp36'">
      <path d="M0 0 V-4 L9 -10 M16 0 V-10 M32 0 V-4 L23 -10" class="part-leg" />
      <path d="M0 0 V-4 L9 -10 M16 0 V-10 M32 0 V-4 L23 -10" class="part-leg-shine" />
      <path d="M3 -9 V-23 Q3 -28 8 -28 H24 Q29 -28 29 -23 V-9 Z" fill="#20242d" />
      <path d="M5.5 -11 V-22 Q5.5 -25.5 9 -25.5 H23 Q26.5 -25.5 26.5 -22 V-11 Z" fill="#343a47" />
      <path d="M8 -26.6 H24" stroke="#6b7587" stroke-width="1.2" stroke-linecap="round" />
      <text :x="G" y="-15.5" text-anchor="middle" font-size="6" font-weight="700" fill="#e2e8f0" font-family="monospace">TMP36</text>
      <text :x="G" y="-32" :transform="uprightAt(G, -32)" class="part-label">{{ part.props?.tempC ?? 25 }}°C</text>
    </template>

    <!-- SERVO SG90 -->
    <template v-else-if="part.type === 'servo'">
      <g stroke-width="3" stroke-linecap="round">
        <path d="M0 0 V-9" stroke="#7c3f12" />
        <path :d="`M${G} 0 V-9`" stroke="#dc2626" />
        <path :d="`M${2 * G} 0 V-9`" stroke="#f59e0b" />
      </g>
      <rect x="-10" y="-54" width="52" height="47" rx="5" fill="#1743a0" />
      <rect x="-10" y="-56" width="52" height="46" rx="5" fill="#2f6fe4" />
      <path d="M-6.5 -54 H38.5" stroke="#8bb3fa" stroke-width="1.5" stroke-linecap="round" />
      <path d="M-5.6 -50 h.01 M37.6 -50 h.01 M-5.6 -15.4 h.01 M37.6 -15.4 h.01" stroke="#143a8c" stroke-width="3.6" stroke-linecap="round" />
      <circle :cx="G" cy="-34" r="15" fill="#2459c4" />
      <circle :cx="G" cy="-34" r="11.5" fill="#3f7df0" />
      <text :x="G" y="-12.6" text-anchor="middle" font-size="6" font-weight="700" fill="#dbe8ff" font-family="monospace">SG90</text>
      <!-- Rotating horn -->
      <g :transform="`translate(${G}, -34) rotate(${servoDisplayAngle - 90})`">
        <path d="M-5.4 0 L-3.2 -20 A3.2 3.2 0 0 1 3.2 -20 L5.4 0 A5.4 5.4 0 0 1 -5.4 0 Z" fill="#000" opacity="0.18" transform="translate(1.2, 1.2)" />
        <path d="M-5.4 0 L-3.2 -20 A3.2 3.2 0 0 1 3.2 -20 L5.4 0 A5.4 5.4 0 0 1 -5.4 0 Z" fill="#fbfcfd" stroke="#b4c0ce" stroke-width="0.8" />
        <path d="M0 -10 h.01 M0 -14.5 h.01 M0 -19 h.01" stroke="#94a3b8" stroke-width="2" stroke-linecap="round" />
        <circle cx="0" cy="0" r="3" fill="#aab6c5" />
        <path d="M-1.8 0 H1.8" stroke="#5c6a7c" stroke-width="1" />
      </g>
      <text :x="G" y="-61" :transform="uprightAt(G, -61)" class="part-label">{{ servoDisplayAngle }}°</text>
    </template>

    <!-- HC-SR04 ULTRASONIC -->
    <template v-else-if="part.type === 'hc-sr04'">
      <path :d="legs(-10)" class="part-leg" />
      <path :d="legs(-10)" class="part-leg-shine" />
      <rect x="-12" y="-52" width="72" height="44" rx="4" fill="#122f73" />
      <rect x="-12" y="-54" width="72" height="44" rx="4" fill="#1f56c9" />
      <path d="M-9 -51 h.01 M57 -51 h.01 M-9 -13 h.01 M57 -13 h.01" stroke="#dfe5ec" stroke-width="2.6" stroke-linecap="round" />
      <rect x="18" y="-52" width="12" height="5" rx="2.5" fill="#cfd7e1" />
      <g v-for="x in [8, 40]" :key="x">
        <circle :cx="x" cy="-32.5" r="15" fill="#8593a5" />
        <circle :cx="x" cy="-33.2" r="14" fill="#dfe5ec" />
        <circle :cx="x" cy="-33.2" r="10.4" fill="#343a47" />
        <path :d="`M${x - 7} -37 H${x + 7} M${x - 9} -33.2 H${x + 9} M${x - 7} -29.4 H${x + 7} M${x - 3.8} -42 V-24.4 M${x} -43 V-23.4 M${x + 3.8} -42 V-24.4`" stroke="#6b7587" stroke-width="0.8" />
        <path :d="`M${x - 11.6} -37 A12.2 12.2 0 0 1 ${x - 4} -44.6`" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" />
      </g>
      <rect x="-5" y="-12" width="58" height="5" rx="1" fill="#15181f" />
      <text :x="1.5 * G" y="-13.4" text-anchor="middle" font-size="5" font-weight="700" fill="#dbe8ff" font-family="monospace">HC-SR04</text>
      <text :x="1.5 * G" y="-59" :transform="uprightAt(1.5 * G, -59)" class="part-label">{{ part.props?.distanceCm ?? 100 }} cm</text>
    </template>

    <!-- LCD 16x2 I2C -->
    <template v-else-if="part.type === 'lcd-1602-i2c'">
      <path :d="legs(-10)" class="part-leg" />
      <path :d="legs(-10)" class="part-leg-shine" />
      <rect x="-16" y="-80" width="184" height="72" rx="5" fill="#0e4a29" />
      <rect x="-16" y="-82" width="184" height="72" rx="5" fill="#1b7d45" />
      <g v-for="[x, y] in [[-11.5, -77.5], [163.5, -77.5], [-11.5, -14.5], [163.5, -14.5]]" :key="`${x}${y}`">
        <circle :cx="x" :cy="y" r="3" fill="#e2c565" />
        <circle :cx="x" :cy="y" r="1.6" fill="#0e4a29" />
      </g>
      <rect x="-7" y="-15" width="62" height="5" rx="1" fill="#15181f" />
      <rect x="-10" y="-74" width="172" height="56" rx="4" fill="#15181f" />
      <path d="M-7 -72.4 H159" stroke="#464e5d" stroke-width="1.2" stroke-linecap="round" />
      <rect x="-6" y="-70" width="164" height="48" rx="2" :fill="lcdBacklight ? '#a3d92f' : '#4a6320'" />
      <path :d="LCD_CELLS" fill="#000" opacity="0.06" />
      <text x="1" y="-51" font-family="monospace" font-size="11.5" :fill="lcdInk" xml:space="preserve">{{ lcdLine0 }}</text>
      <text x="1" y="-33" font-family="monospace" font-size="11.5" :fill="lcdInk" xml:space="preserve">{{ lcdLine1 }}</text>
      <!-- Custom characters (createChar), drawn pixel by pixel -->
      <rect
        v-for="(px, i) in lcdCustomPixels"
        :key="`lcd-px-${i}`"
        :x="px.x"
        :y="px.y"
        :width="LCD_PIXEL_W"
        :height="LCD_PIXEL_H"
        :fill="lcdInk"
      />
      <!-- Cursor: an underline, or a blinking block -->
      <template v-if="lcdCursor">
        <rect
          v-if="lcdCursor.blink"
          :x="lcdCursor.x"
          :y="lcdCursor.y - 9.5"
          :width="LCD_CELL_W - 1"
          height="11"
          :fill="lcdInk"
        >
          <animate attributeName="opacity" values="0.75;0.75;0;0" dur="0.8s" repeatCount="indefinite" />
        </rect>
        <rect
          v-if="lcdCursor.underline"
          :x="lcdCursor.x"
          :y="lcdCursor.y + 0.8"
          :width="LCD_CELL_W - 1"
          height="1.2"
          :fill="lcdInk"
        />
      </template>
      <text x="156" y="-76" text-anchor="end" font-size="5.5" font-family="monospace" fill="#dcfce7">{{ part.props?.address ?? '0x27' }}</text>
    </template>

    <!-- 7-SEGMENT DISPLAY, on a board as wide as its pins -->
    <template v-else-if="part.type === 'seg7'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <rect x="-8" y="-56" width="144" height="51" rx="4" fill="#0b2b22" />
      <rect x="-8" y="-58" width="144" height="51" rx="4" fill="#14614a" />
      <path d="M-3.5 -53.5 h.01 M131.5 -53.5 h.01" stroke="#e2c565" stroke-width="4" stroke-linecap="round" />
      <g fill="none" stroke="#1f7f62" stroke-width="1.4">
        <path d="M0 -16 V-30 L8 -38 H46 M16 -16 V-24 L22 -30 H46 M32 -16 V-20 L36 -24 H46 M128 -16 V-30 L120 -38 H84 M112 -16 V-24 L106 -30 H84 M96 -16 V-20 L92 -24 H84" />
      </g>
      <g transform="translate(51, -11) scale(0.82)">
        <rect x="-6" y="-56" width="44" height="50" rx="3" fill="#15181f" />
        <rect x="-3.5" y="-53.5" width="39" height="45" rx="2" fill="#262b35" />
        <line
          v-for="(s, i) in SEG_LINES"
          :key="i"
          :x1="s[0]" :y1="s[1]" :x2="s[2]" :y2="s[3]"
          stroke-width="4"
          stroke-linecap="round"
          :stroke="visual?.segments?.[i] ? '#ff4d4d' : '#474e5b'"
        />
        <circle cx="32.5" cy="-11.5" r="2.4" :fill="visual?.segments?.[7] ? '#ff4d4d' : '#474e5b'" />
      </g>
      <g font-size="5.5" font-family="monospace" fill="#d5f5ea" text-anchor="middle">
        <text v-for="pin in pins" :key="pin.name" :x="pin.dx * G" y="-9.6">{{ pin.name }}</text>
      </g>
    </template>

    <!-- RELAY MODULE -->
    <template v-else-if="part.type === 'relay'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <rect x="-6" y="-38" width="108" height="35" rx="4" fill="#0f2338" />
      <rect x="-6" y="-40" width="108" height="35" rx="4" fill="#1d4263" />
      <!-- The relay itself -->
      <rect x="-1" y="-36" width="38" height="24" rx="2.5" fill="#1743a0" />
      <rect x="-1" y="-37.5" width="38" height="23" rx="2.5" fill="#2f6fe4" />
      <path d="M2 -35.6 H34" stroke="#8bb3fa" stroke-width="1.2" stroke-linecap="round" />
      <text x="18" y="-26.5" text-anchor="middle" font-size="6" font-weight="700" font-family="monospace" fill="#ffffff">RELAY</text>
      <text x="18" y="-19" text-anchor="middle" font-size="5" font-family="monospace" fill="#dbe8ff">5V · 10A</text>
      <!-- Its light -->
      <circle v-if="visual?.relayOn" cx="46" cy="-26" r="7.5" fill="#22c55e" opacity="0.4" />
      <rect x="43" y="-30" width="6" height="8" rx="1.2" fill="#e8edf3" />
      <rect x="43" y="-28" width="6" height="4" :fill="visual?.relayOn ? '#22c55e' : '#1c5a37'" />
      <!-- Screw terminals -->
      <rect x="55" y="-38" width="46" height="24" rx="2" fill="#1f8a5b" />
      <rect x="55" y="-38" width="46" height="4" rx="2" fill="#3fb985" />
      <g v-for="x in [64, 80, 96]" :key="x">
        <circle :cx="Math.min(x, 94)" cy="-25" r="5" fill="#cfd7e1" stroke="#0f5134" stroke-width="0.8" />
        <path :d="`M${Math.min(x, 94) - 3} -27 L${Math.min(x, 94) + 3} -23`" stroke="#5c6a7c" stroke-width="1.6" stroke-linecap="round" />
      </g>
      <g font-size="5.5" font-family="monospace" fill="#dbe8ff" text-anchor="middle">
        <text v-for="pin in pins" :key="pin.name" :x="pin.dx * G" y="-7.4">{{ pin.name }}</text>
      </g>
    </template>

    <!-- DC MOTOR -->
    <template v-else-if="part.type === 'dc-motor'">
      <g fill="none" stroke-width="2.6" stroke-linecap="round">
        <path d="M0 0 V-12" stroke="#dc2626" />
        <path :d="`M${G} 0 V-12`" stroke="#2b303a" />
      </g>
      <circle :cx="G / 2" cy="-25" r="18" fill="#5c6a7c" />
      <circle :cx="G / 2" cy="-26.6" r="17.4" fill="#aab6c5" />
      <circle :cx="G / 2" cy="-26.6" r="13" fill="#c9d2dd" stroke="#8593a5" stroke-width="1" />
      <path d="M-5.6 -32 A14.8 14.8 0 0 1 3 -40.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" />
      <path d="M-1.6 -17 h.01 M17.6 -17 h.01" stroke="#5c6a7c" stroke-width="3" stroke-linecap="round" />
      <!-- A small propeller, to see it turn -->
      <g :transform="`translate(${G / 2}, -26.6)`">
        <g class="part-turn" :class="{ 'arduino-motor-spin': (visual?.motorSpin ?? 0) > 0 }">
          <path d="M0 0 C-7 -4 -6 -16 0 -19 C3 -15 3 -6 0 0 Z M0 0 C7 4 6 16 0 19 C-3 15 -3 6 0 0 Z" fill="#f97316" stroke="#c2410c" stroke-width="0.8" />
        </g>
        <circle r="3.4" fill="#e8edf3" stroke="#6b7a8d" stroke-width="1" />
      </g>
      <text x="0" y="11" class="part-label">+</text>
      <text :x="G" y="11" class="part-label">−</text>
    </template>

    <!-- BATTERY: a 9 V block, or as many round cells as it takes -->
    <template v-else-if="part.type === 'battery'">
      <path d="M0 0 V-10" stroke="#2b303a" stroke-width="2.6" stroke-linecap="round" />
      <path :d="`M${2 * G} 0 V-10`" stroke="#dc2626" stroke-width="2.6" stroke-linecap="round" />
      <template v-if="batteryLevel >= 9">
        <rect x="-10" y="-70" width="52" height="62" rx="5" fill="#000" opacity="0.16" transform="translate(0, 2)" />
        <rect x="-10" y="-70" width="52" height="62" rx="5" fill="#2b303a" />
        <path d="M-10 -52 H42 V-65 Q42 -70 37 -70 H-5 Q-10 -70 -10 -65 Z" fill="#f59e0b" />
        <circle cx="0" cy="-73" r="6" fill="#aab6c5" stroke="#6b7a8d" stroke-width="1" />
        <circle cx="0" cy="-73" r="2.6" fill="#5c6a7c" />
        <circle :cx="2 * G" cy="-73" r="4.6" fill="#c9d2dd" stroke="#6b7a8d" stroke-width="1" />
        <path d="M-6 -48 V-14" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.18" />
      </template>
      <template v-else>
        <rect x="-10" y="-74" width="52" height="66" rx="5" fill="#2b303a" />
        <g v-for="cell in batteryCells" :key="cell.x">
          <rect :x="cell.x" y="-65" :width="cell.w" height="52" rx="3" fill="#3b82f6" />
          <rect :x="cell.x" y="-65" :width="cell.w" height="14" rx="3" fill="#f59e0b" />
          <rect :x="cell.x + cell.w / 2 - 2.5" y="-69" width="5" height="4" rx="1" fill="#c9d2dd" />
        </g>
      </template>
      <text x="0" y="-13" fill="#fff" font-size="12" font-weight="700" text-anchor="middle" class="select-none">−</text>
      <text :x="2 * G" y="-13" fill="#fff" font-size="12" font-weight="700" text-anchor="middle" class="select-none">+</text>
      <text :x="G" y="-32" :transform="uprightAt(G, -34)" fill="#fff" font-size="13" font-weight="700" text-anchor="middle" class="select-none">{{ volts(batteryLevel) }} V</text>
    </template>

    <!-- MULTIMETER: its screen, and the dial that says what it measures -->
    <template v-else-if="part.type === 'multimeter'">
      <rect x="-26" y="-140" width="100" height="136" rx="12" fill="#000" opacity="0.16" transform="translate(0, 3)" />
      <rect x="-26" y="-140" width="100" height="136" rx="12" fill="#f59e0b" />
      <rect x="-20" y="-134" width="88" height="124" rx="8" fill="#2b303a" />
      <rect x="-14" y="-128" width="76" height="32" rx="4" fill="#cfe0b4" />
      <text x="40" y="-105" :fill="visual?.meter ? '#16240a' : '#93a77a'" :font-size="(visual?.meter?.text ?? '').length > 4 ? 16 : 20" font-weight="700" font-family="ui-monospace, monospace" text-anchor="end" class="select-none">{{ visual?.meter?.text ?? '---' }}</text>
      <text x="59" y="-105" fill="#16240a" font-size="10" font-weight="700" text-anchor="end" class="select-none">{{ visual?.meter?.unit ?? METER_DIAL[dial]!.unit }}</text>
      <circle cx="24" cy="-54" r="17" fill="#4a5262" />
      <g v-for="(mode, index) in METER_DIAL" :key="mode.name" class="cursor-pointer" :data-pointer="`dial:${part.id}:${index}`" @pointerdown.stop="emit('set', part.id, { dial: index })">
        <rect :x="mode.x - 13" :y="mode.y - 10" width="26" height="19" rx="6" :fill="index === dial ? '#f59e0b' : 'transparent'" />
        <text :x="mode.x" :y="mode.y + 3.6" :fill="index === dial ? '#1c1f26' : '#c9d2dd'" font-size="10.5" font-weight="700" text-anchor="middle" class="select-none">{{ mode.name }}</text>
        <title>{{ mode.title }}</title>
      </g>
      <g :transform="`translate(24, -54) rotate(${METER_DIAL[dial]!.angle})`" pointer-events="none">
        <circle r="13" fill="#1c1f26" stroke="#6b7a8d" stroke-width="1" />
        <path d="M0 -3 V-11" stroke="#fff" stroke-width="3" stroke-linecap="round" />
      </g>
      <circle cx="0" cy="-19" r="6" fill="#0c0e13" stroke="#6b7a8d" stroke-width="1.4" />
      <circle :cx="3 * G" cy="-19" r="6" fill="#dc2626" stroke="#fca5a5" stroke-width="1.4" />
      <path d="M0 -19 V0" stroke="#0c0e13" stroke-width="4" stroke-linecap="round" />
      <path :d="`M${3 * G} -19 V0`" stroke="#dc2626" stroke-width="4" stroke-linecap="round" />
      <text x="9" y="-20" fill="#c9d2dd" font-size="7" font-weight="700" class="select-none">COM</text>
      <text x="39" y="-13" fill="#c9d2dd" font-size="7" font-weight="700" text-anchor="end" class="select-none">VΩmA</text>
    </template>

    <!-- SLIDE SWITCH -->
    <template v-else-if="part.type === 'switch'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <rect x="-7" y="-22" width="46" height="17" rx="3" fill="#aab6c5" stroke="#6b7a8d" stroke-width="1" />
      <g class="cursor-pointer" :data-pointer="`switch:${part.id}`" @pointerdown.stop="emit('set', part.id, { value: switchOn ? 0 : 1 })">
        <rect x="-3" y="-18.5" width="38" height="10" rx="2" fill="#2b303a" />
        <rect :x="switchOn ? 16 : -2" y="-24" width="18" height="15" rx="2.5" fill="#1c1f26" stroke="#8593a5" stroke-width="1" />
        <path :d="`M${switchOn ? 21 : 3} -20.5 v7 m4 -7 v7 m4 -7 v7`" stroke="#6b7a8d" stroke-width="1.2" />
        <title>{{ part.id }}</title>
      </g>
    </template>

    <!-- DIODES: the band is the cathode -->
    <template v-else-if="part.type === 'diode' || part.type === 'zener'">
      <path d="M0 0 H64" class="part-leg" />
      <path d="M0 -0.4 H64" class="part-leg-shine" />
      <rect x="16" y="-7" width="32" height="14" rx="3" :fill="part.type === 'zener' ? '#c2622d' : '#2b303a'" />
      <rect x="40" y="-7" width="4.5" height="14" :fill="part.type === 'zener' ? '#1c1f26' : '#e8edf3'" />
      <path d="M19 -4 H37" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity="0.35" />
      <!-- Its sign: the way the current goes -->
      <path d="M23 -2.6 L29.5 1 L23 4.6 Z M31 -2.6 V4.6" fill="#fff" stroke="#fff" stroke-width="1.4" stroke-linejoin="round" opacity="0.85" />
      <text v-if="part.type === 'zener'" :x="2 * G" :y="part.rot % 180 ? -24 : -10" :transform="uprightAt(2 * G, part.rot % 180 ? -24 : -10)" class="part-label">{{ volts(zenerVolts(part)) }} V</text>
    </template>

    <!-- CAPACITOR: an aluminium can, or a ceramic disc for the small ones -->
    <template v-else-if="part.type === 'capacitor'">
      <template v-if="isPolarised(part)">
        <path :d="legs(-6)" class="part-leg" />
        <path :d="legs(-6)" class="part-leg-shine" />
        <rect x="0" y="-46" width="32" height="42" rx="4" fill="#1d3f8f" />
        <rect x="0" y="-46" width="32" height="5" rx="2.5" fill="#cfd7e1" />
        <path d="M23 -41 H32 V-8 Q32 -4 28 -4 H23 Z" fill="#dbe4f0" />
        <path d="M27.5 -36 v.01 M25.5 -31 h4 M25.5 -21 h4 M25.5 -11 h4" stroke="#1d3f8f" stroke-width="2" stroke-linecap="round" />
        <path d="M4 -38 V-9" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.35" />
        <!-- How full it is -->
        <rect v-if="visual?.volts !== undefined" x="8" :y="-8 - 28 * chargeLevel" width="11" :height="28 * chargeLevel" rx="2" fill="#38bdf8" opacity="0.85" />
      </template>
      <template v-else>
        <path d="M0 0 L9 -14 M32 0 L23 -14" class="part-leg" />
        <path d="M0 0 L9 -14 M32 0 L23 -14" class="part-leg-shine" />
        <circle cx="16" cy="-20" r="12" fill="#c98a2e" />
        <circle cx="16" cy="-21" r="11.4" fill="#e6a94a" />
        <path d="M8.5 -24 A8.6 8.6 0 0 1 15 -29" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity="0.6" />
      </template>
      <text :x="G" :y="isPolarised(part) ? -50 : -36" :transform="uprightAt(G, isPolarised(part) ? -50 : -36)" class="part-label">{{ formatFarads(capacitorUf(part)) }}</text>
      <template v-if="isPolarised(part)">
        <text x="0" y="11" class="part-label">+</text>
        <text :x="2 * G" y="11" class="part-label">−</text>
      </template>
    </template>

    <!-- NPN TRANSISTOR: its flat side in front -->
    <template v-else-if="part.type === 'npn'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <path d="M-3 -6 V-24 Q-3 -33 16 -33 Q35 -33 35 -24 V-6 Z" fill="#1c1f26" />
      <rect x="-3" y="-25" width="38" height="19" rx="2" fill="#343a46" />
      <path d="M1 -22 V-10" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.25" />
      <text :x="G" y="-13" text-anchor="middle" font-size="7.5" font-weight="700" font-family="monospace" fill="#dbe4f0" class="select-none">2N2222</text>
      <text v-for="pin in pins" :key="pin.name" :x="pin.dx * G" y="11" class="part-label">{{ pin.name }}</text>
      <path v-if="visual?.hot" d="M8 -38 q-4 -5 0 -10 M16 -38 q4 -5 0 -10 M24 -38 q-4 -5 0 -10" fill="none" stroke="#94a3b8" stroke-width="2.4" stroke-linecap="round" />
    </template>

    <!-- MOSFET AND REGULATOR: the same case, with its metal tab -->
    <template v-else-if="part.type === 'mosfet' || part.type === 'regulator'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <rect x="-6" y="-56" width="44" height="26" rx="2.5" fill="#93a1b3" />
      <rect x="-6" y="-56" width="44" height="22" rx="2.5" fill="#c3cdd9" />
      <circle cx="16" cy="-46" r="5" fill="#5c6a7c" />
      <rect x="-6" y="-36" width="44" height="30" rx="2.5" fill="#1c1f26" />
      <rect x="-6" y="-36" width="44" height="27" rx="2.5" fill="#343a46" />
      <text :x="G" y="-23" text-anchor="middle" font-size="7.5" font-weight="700" font-family="monospace" fill="#dbe4f0" class="select-none">{{ part.type === 'mosfet' ? 'IRLZ44N' : regulatorVolts(part) === 5 ? 'L7805' : 'REG' }}</text>
      <text :x="G" y="-14" text-anchor="middle" font-size="7" font-family="monospace" fill="#93a1b3" class="select-none">{{ part.type === 'mosfet' ? 'MOSFET' : `${volts(regulatorVolts(part))} V` }}</text>
      <text v-for="pin in pins" :key="pin.name" :x="pin.dx * G" y="11" class="part-label" :font-size="part.type === 'regulator' ? 6.5 : undefined">{{ pin.name }}</text>
      <path v-if="visual?.hot" d="M6 -60 q-4 -5 0 -10 M16 -60 q4 -5 0 -10 M26 -60 q-4 -5 0 -10" fill="none" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round" />
    </template>

    <!-- RELAY: seen through its case, the coil pulls the contact -->
    <template v-else-if="part.type === 'relay-coil'">
      <path :d="legs(-6)" class="part-leg" />
      <path :d="legs(-6)" class="part-leg-shine" />
      <rect x="-7" y="-54" width="142" height="48" rx="5" fill="#1743a0" />
      <rect x="-7" y="-55.5" width="142" height="46" rx="5" fill="#2f6fe4" />
      <rect x="-3" y="-51" width="134" height="37" rx="3" fill="#dbe8ff" />
      <!-- The coil -->
      <path d="M0 -14 V-22 M32 -14 V-22" stroke="#5c6a7c" stroke-width="2" />
      <rect x="1" y="-41" width="30" height="20" rx="2" fill="#b45309" />
      <path d="M5 -41 V-21 M10 -41 V-21 M15 -41 V-21 M20 -41 V-21 M25 -41 V-21" stroke="#f59e0b" stroke-width="2.6" />
      <rect x="-1" y="-45" width="34" height="4" rx="1" fill="#6b7a8d" />
      <path v-if="visual?.relayOn" d="M38 -40 q6 9 0 18 M43 -44 q9 13 0 26" fill="none" stroke="#f59e0b" stroke-width="2" stroke-linecap="round" />
      <!-- The contact: from COM to NC at rest, to NO when it is pulled -->
      <path :d="`M${4 * G} -14 V-24 M${6 * G} -14 V-24 M${8 * G} -14 V-24`" stroke="#5c6a7c" stroke-width="2.4" stroke-linecap="round" />
      <path v-if="visual?.relayOn" :d="`M${4 * G} -24 L${4 * G} -32 L${6 * G} -26`" fill="none" stroke="#16a34a" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
      <path v-else :d="`M${4 * G} -24 L${4 * G} -38 H${8 * G} V-26`" fill="none" stroke="#475569" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
      <circle v-for="x in [4, 6, 8]" :key="x" :cx="x * G" cy="-24" r="2.8" fill="#334155" />
      <text v-for="pin in pins" :key="pin.name" :x="pin.dx * G" y="11" class="part-label">{{ pin.name }}</text>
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
        v-if="showPinNames && part.type !== 'breadboard-400' && part.type !== 'arduino-uno' && part.type !== 'multimeter'"
        :x="pin.dx * G"
        :y="pin.dy * G + 14"
        :transform="uprightAt(pin.dx * G, pin.dy * G + 14)"
        class="part-label"
      >{{ pin.name }}</text>
    </g>
  </g>
</template>

<script setup lang="ts">
import type { ArduinoPart, ComponentRuntimeVisual, LedColor } from '~/types/arduino';
import { capacitorUf, formatFarads, isPolarised, regulatorVolts, zenerVolts } from '~/lib/arduino/analog';
import { batteryVolts } from '~/lib/arduino/bench';
import {
  formatOhms,
  getPartLocalBounds,
  getPartPins,
  getResistorBands,
  GRID_PX,
  UNO_PINS,
} from '~/lib/arduino/parts';

const G = GRID_PX;

/** The board, with its cut corners. */
const UNO_OUTLINE = 'M-4 -10 H400 L420 8 V212 L408 226 V294 Q408 302 400 302 H-4 Q-12 302 -12 294 V-2 Q-12 -10 -4 -10 Z';
/** Its headers: [first column, row, number of pins], in grid steps. */
const UNO_HEADERS: Array<[number, number, number]> = [[5.5, -0.5, 10], [16.5, -0.5, 8], [8.5, 17.5, 7], [18.5, 17.5, 6]];
const UNO_CHIP_LEGS = Array.from({ length: 14 }, (_, i) => `M${143 + i * 12.2} 163 V217`).join(' ');
const RESISTOR_BODY = 'M19 -6.5 Q23.5 -6.5 25 -5 H39 Q40.5 -6.5 45 -6.5 Q50.5 -6.5 50.5 0 Q50.5 6.5 45 6.5 Q40.5 6.5 39 5 H25 Q23.5 6.5 19 6.5 Q13.5 6.5 13.5 0 Q13.5 -6.5 19 -6.5 Z';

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
  /** The program is stopped at a line: a click presses the button until the next click, as the mouse is needed to go on. */
  latching?: boolean;
}>();

const emit = defineEmits<{
  'pin-click': [pinRef: string, event: MouseEvent];
  'pin-down': [pinRef: string, event: PointerEvent];
  'pin-hover': [pinRef: string | null];
  'part-hover': [partId: string | null];
  'button-state': [partId: string, pressed: boolean];
  'pot-change': [partId: string, value: number];
  'uno-reset': [];
  /** The dial of a multimeter was turned, or a switch moved. */
  'set': [partId: string, patch: Record<string, number>];
}>();

/** What the dial of the multimeter offers, in the order of METER_MODES (lib/arduino/bench.ts). */
const METER_DIAL = [
  { name: 'V', unit: 'V', title: 'Tension · Voltage', x: -4, y: -80, angle: -47 },
  { name: 'mA', unit: 'mA', title: 'Courant · Current', x: 52, y: -80, angle: 47 },
  { name: 'Ω', unit: 'Ω', title: 'Résistance · Resistance', x: 52, y: -34, angle: 126 },
  { name: '•))', unit: 'Ω', title: 'Continuité · Continuity', x: -4, y: -34, angle: 234 },
];
const dial = computed(() => Math.min(3, Math.max(0, Math.round(Number(props.part.props?.dial ?? 0)) || 0)));
const switchOn = computed(() => Number(props.part.props?.value ?? 0) >= 0.5);
const batteryLevel = computed(() => batteryVolts(props.part));
/** How full a capacitor is, against 9 V. */
const chargeLevel = computed(() => Math.min(1, Math.abs(props.visual?.volts ?? 0) / 9));
const volts = (value: number) => String(value).replace('.', ',');
/** The round cells side by side in their holder. */
const batteryCells = computed(() => {
  const count = Math.min(4, Math.max(1, Math.round(batteryLevel.value / 1.5)));
  const w = Math.min(16, 44 / count - 2);
  return Array.from({ length: count }, (_, i) => ({ x: G + (i - count / 2) * (w + 2) + 1, w }));
});

const pins = computed(() => getPartPins(props.part.type));
const unoPins = UNO_PINS;
const unoLeds = computed(() => [
  { name: 'ON', x: 335, y: 68, on: props.isRunning, lit: '#4ade80', off: '#7fa58c' },
  { name: 'L', x: 134, y: 48, on: props.ledL, lit: '#fde047', off: '#a59d74', left: true },
  { name: 'TX', x: 100, y: 118, on: props.ledTX, lit: '#fb923c', off: '#a88f7c' },
  { name: 'RX', x: 100, y: 132, on: props.ledRX, lit: '#fb923c', off: '#a88f7c' },
]);
/** The metal legs, from each pin up to the body. */
const legs = (top: number) => pins.value.map(pin => `M${pin.dx * G} 0 V${top}`).join(' ');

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
  if (ev.shiftKey || props.latching || latched.value) {
    latched.value = !latched.value;
    isPressed.value = latched.value;
    emit('button-state', props.part.id, latched.value);
    return;
  }
  isPressed.value = true;
  // Let go wherever the pointer is by then: something may have come over the button.
  window.addEventListener('pointerup', handleButtonUp, { once: true });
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
const lcdInk = computed(() => (lcdBacklight.value ? '#16240a' : '#6f8f3a'));
const lcdLine0 = computed(() => props.visual?.lcd?.lines[0] ?? '                ');
const lcdLine1 = computed(() => props.visual?.lcd?.lines[1] ?? '                ');

// Geometry of a character cell of the display, matching the monospace text above.
const LCD_CELL_W = 6.9;
const LCD_TEXT_X = 1;
const LCD_BASELINES = [-51, -33];
const LCD_PIXEL_W = (LCD_CELL_W - 1) / 5;
const LCD_PIXEL_H = 10 / 8;
const LCD_CELLS = LCD_BASELINES.flatMap(y => Array.from({ length: 16 }, (_, col) => `M${LCD_TEXT_X + col * LCD_CELL_W} ${y - 9.5} h${LCD_CELL_W - 1} v11 h${1 - LCD_CELL_W} Z`)).join(' ');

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
  if (props.part.type === 'breadboard-400') return '#3f4a5a';
  if (props.part.type === 'arduino-uno') return '#05070a';
  return '#e2e8f0';
}

function pinStroke(pinName: string): string {
  const ref = `${props.part.id}:${pinName}`;
  if (props.faultyPins.has(ref)) return '#ffffff';
  if (props.highlightedPins.has(ref)) return '#8ec5ff';
  if (props.part.type === 'breadboard-400') return '#cfd8e3';
  return '#64748b';
}
</script>

<style scoped>
.part-leg { fill: none; stroke: #97a4b5; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
.part-leg-shine { fill: none; stroke: #eef2f6; stroke-width: 0.9; stroke-linecap: round; stroke-linejoin: round; }
/* Outlined, to be read on a white board as on a dark workbench. */
.part-label { font: 600 7px monospace; text-anchor: middle; fill: #334155; stroke: #fff; stroke-width: 2px; stroke-linejoin: round; paint-order: stroke; pointer-events: none; }
.part-turn { transform-box: fill-box; transform-origin: center; }
.arduino-motor-spin {
  animation: arduino-motor 0.25s linear infinite;
}
@keyframes arduino-motor {
  to { transform: rotate(360deg); }
}
</style>
