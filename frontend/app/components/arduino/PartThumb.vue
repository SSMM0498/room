<template>
  <span class="grid place-items-center overflow-hidden pointer-events-none [&_.part-label]:hidden" :class="TINTS[type] ?? 'bg-theme-displays'">
    <svg :viewBox="box" class="w-4/5 h-4/5" aria-hidden="true">
      <arduino-part-svg
        :part="part" :selected="false" :is-running="false" :led-l="false" :led-t-x="false" :led-r-x="false"
        :highlighted-pins="NO_PIN" :faulty-pins="NO_PIN" :pin-overload="{}" :has-warning="false"
      />
    </svg>
  </span>
</template>

<script setup lang="ts">
import type { ArduinoPart, ArduinoPartType } from '~/types/arduino';
import { getCatalogItem, getPartWorldBounds } from '~/lib/arduino/parts';

/** A component as the workbench draws it, on the colour of its theme. */
const props = defineProps<{ type: ArduinoPartType }>();

const TINTS: Partial<Record<ArduinoPartType, string>> = {
  'led': 'bg-theme-leds', 'led-rgb': 'bg-theme-leds', 'seg7': 'bg-theme-leds', 'resistor': 'bg-theme-leds',
  'pushbutton': 'bg-theme-lime', 'potentiometer': 'bg-theme-lime',
  'photoresistor': 'bg-theme-sensors', 'tmp36': 'bg-theme-sensors', 'hc-sr04': 'bg-theme-sensors',
  'servo': 'bg-theme-motors', 'dc-motor': 'bg-theme-motors', 'relay': 'bg-theme-motors',
  'buzzer': 'bg-theme-sound',
  'battery': 'bg-theme-lime', 'switch': 'bg-theme-lime', 'multimeter': 'bg-theme-sensors',
  'diode': 'bg-theme-lime', 'zener': 'bg-theme-lime', 'capacitor': 'bg-theme-lime', 'npn': 'bg-theme-lime', 'mosfet': 'bg-theme-lime', 'regulator': 'bg-theme-lime', 'relay-coil': 'bg-theme-motors',
};

const NO_PIN = new Set<string>();

const part = computed<ArduinoPart>(() => ({ id: 'thumb', type: props.type, x: 0, y: 0, rot: 0, props: { ...getCatalogItem(props.type)?.defaultProps } }));
/** Closer than the area the workbench keeps for them, which is the same for all the small ones. */
const CLOSE: Partial<Record<ArduinoPartType, string>> = {
  'led': '-13 -34 42 42', 'led-rgb': '-6 -35 60 42', 'resistor': '-5 -18 74 36', 'potentiometer': '-9 -32 50 40',
  'diode': '-5 -18 74 36', 'zener': '-5 -18 74 36',
  'buzzer': '-5 -35 42 42', 'photoresistor': '-6 -31 44 38', 'tmp36': '-6 -31 44 38',
};
const box = computed(() => {
  const close = CLOSE[props.type];
  if (close) return close;
  const { x, y, w, h } = getPartWorldBounds(part.value);
  return `${x - 2} ${y - 2} ${w + 4} ${h + 4}`;
});
</script>
