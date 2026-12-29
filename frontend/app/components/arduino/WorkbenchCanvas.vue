<template>
  <div class="relative w-full h-full overflow-hidden bg-page select-none">
    <!-- Main SVG Canvas -->
    <svg
      ref="svgRef"
      class="w-full h-full touch-none"
      :class="canvasCursorClass"
      @wheel.prevent="handleWheel"
      @pointerdown.capture="onPointerDownCapture"
      @pointerdown="handleCanvasPointerDown"
      @pointermove.passive="reportPointer"
      @pointerleave="emit('pointer-world', null)"
      @contextmenu.prevent="handleCanvasRightClick"
      @dragover.prevent="handleDragOverFromPalette"
      @dragleave="handleDragLeave"
      @drop.prevent="handleDropFromPalette"
    >
      <defs>
        <pattern
          id="arduino-grid-pattern"
          :width="GRID_PX"
          :height="GRID_PX"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="0" cy="0" r="0.9" class="fill-slate-400/50 dark:fill-slate-600/60" />
        </pattern>
      </defs>

      <g :transform="`translate(${pan.x}, ${pan.y}) scale(${zoom})`">
        <!-- Infinite background grid -->
        <rect x="-5000" y="-5000" width="10000" height="10000" fill="url(#arduino-grid-pattern)" />

        <!-- Parts (boards first, then components) -->
        <g
          v-for="part in orderedParts"
          :key="part.id"
          @pointerdown.stop="handlePartMouseDown(part, $event)"
          @contextmenu.prevent.stop="openPartContextMenu(part, $event)"
        >
          <arduino-part-svg
            :part="part"
            :selected="selectedPartIds.has(part.id)"
            :is-running="isRunning"
            :led-l="ledL"
            :led-t-x="ledTX"
            :led-r-x="ledRX"
            :visual="componentVisuals[part.id]"
            :highlighted-pins="highlightedPins"
            :faulty-pins="faultyPins"
            :pin-overload="pinOverload"
            :has-warning="warningPartIds.has(part.id)"
            :show-pin-names="showPinNames"
            :force-pressed="pressedParts ? pressedParts.has(part.id) : undefined"
            :latching="latching"
            @pin-click="handlePinClick"
            @pin-down="onPinPointerDown"
            @pin-hover="hoveredPin = $event"
            @part-hover="hoveredPartId = $event"
            @button-state="onButtonState"
            @pot-change="(id, val) => emit('sensor-change', id, { value: val })"
            @uno-reset="emit('uno-reset')"
            @set="setOnPart"
          />
        </g>

        <!-- Palette Drag Ghost Preview -->
        <g v-if="paletteGhostPart || replayedPart" opacity="0.7" pointer-events="none">
          <arduino-part-svg
            :part="(paletteGhostPart ?? replayedPart)!"
            :selected="false"
            :is-running="false"
            :led-l="false"
            :led-t-x="false"
            :led-r-x="false"
            :highlighted-pins="emptySet"
            :faulty-pins="emptySet"
            :pin-overload="{}"
            :has-warning="false"
          />
        </g>

        <!-- Live Breadboard Snap Preview Circles (during part drag or palette drag) -->
        <g v-if="placementPreviews.length > 0" pointer-events="none">
          <circle
            v-for="pv in placementPreviews"
            :key="pv.ref"
            :cx="pv.wx * GRID_PX"
            :cy="pv.wy * GRID_PX"
            r="6.5"
            fill="none"
            :stroke="pv.status === 'occupied' ? '#ef4444' : pv.status === 'free-hole' ? '#22c55e' : '#94a3b8'"
            stroke-width="2"
          />
        </g>

        <!-- Wires -->
        <g v-for="wire in wires" :key="wire.id">
          <!-- Duplicate / overlapping wire warning -->
          <path
            v-if="!isRunning && overlappingWireIds.has(wire.id)"
            :d="wireDisplayPath(wire)"
            fill="none"
            stroke="#f59e0b"
            stroke-width="8"
            stroke-dasharray="2 4"
            stroke-linecap="round"
            opacity="0.7"
            pointer-events="none"
          />
          <!-- Edit-mode electrical overlay halo -->
          <path
            v-if="showNetOverlay && !isRunning"
            :d="wireDisplayPath(wire)"
            fill="none"
            :stroke="NET_ROLE_COLOR[wireRole(wire)]"
            stroke-width="9"
            :stroke-dasharray="wireRole(wire) === 'floating' ? '3 4' : undefined"
            stroke-linecap="round"
            opacity="0.45"
            pointer-events="none"
          />
          <!-- Wider invisible hit area -->
          <path
            :d="wireDisplayPath(wire)"
            fill="none"
            stroke="transparent"
            stroke-width="14"
            :class="isRunning || isPanMode ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'"
            @pointerdown.stop="handleWireMouseDown(wire, $event)"
            @dblclick.stop="handleWireDoubleClick(wire, $event)"
            @contextmenu.prevent.stop="openWireContextMenu(wire, $event)"
            @mouseenter="hoveredWireId = wire.id"
            @mouseleave="hoveredWireId = null"
          />
          <!-- A black wire on the dark workbench -->
          <path v-if="wire.color === '#111827'" :d="wireDisplayPath(wire)" fill="none" stroke-width="5" class="stroke-transparent dark:stroke-slate-500" pointer-events="none" />
          <path
            :d="wireDisplayPath(wire)"
            fill="none"
            :stroke="wire.color"
            :stroke-width="selectedWireIds.has(wire.id) ? 4.5 : 3"
            stroke-linecap="round"
            stroke-linejoin="round"
            pointer-events="none"
          />
          <!-- Current-flow animation (simulation) -->
          <path
            v-if="isRunning && (energizedWireIds.has(wire.id) || wireCurrents.has(wire.id))"
            :d="wireDisplayPath(wire)"
            fill="none"
            stroke="#fde68a"
            stroke-width="2"
            stroke-dasharray="2 8"
            stroke-linecap="round"
            class="arduino-current-flow" :class="{ 'is-back': (wireCurrents.get(wire.id) ?? 0) < 0 }"
            pointer-events="none"
          />
          <!-- Net label -->
          <g v-if="wire.label && wireLabelPos(wire)" pointer-events="none">
            <rect
              :x="wireLabelPos(wire)!.x - wire.label.length * 3.2 - 3"
              :y="wireLabelPos(wire)!.y - 8"
              :width="wire.label.length * 6.4 + 6"
              height="14"
              rx="3"
              fill="rgba(15,23,42,0.85)"
            />
            <text
              :x="wireLabelPos(wire)!.x"
              :y="wireLabelPos(wire)!.y + 2.5"
              text-anchor="middle"
              font-size="8.5"
              font-family="monospace"
              fill="#e2e8f0"
            >{{ wire.label }}</text>
          </g>
          <!-- Endpoint, bend, and mid-segment handles for selected wire(s) -->
          <template v-if="selectedWireIds.has(wire.id) && !isRunning">
            <circle
              v-for="(mid, mIdx) in wireMidpoints(wire)"
              :key="`mid-${mIdx}`"
              :cx="mid[0]"
              :cy="mid[1]"
              r="4"
              fill="#ffffff"
              stroke="#2b7fff"
              stroke-width="1.5"
              stroke-dasharray="2 1"
              class="cursor-copy opacity-80 hover:opacity-100"
              @pointerdown.stop="startDragNewBend(wire, mIdx, $event)"
            />
            <circle
              v-for="(bend, idx) in wire.bends"
              :key="`bend-${idx}`"
              :cx="bend[0] * GRID_PX"
              :cy="bend[1] * GRID_PX"
              r="5.5"
              fill="#2b7fff"
              stroke="#ffffff"
              stroke-width="1.5"
              class="cursor-move"
              @pointerdown.stop="startDragBend(wire, idx, $event)"
              @dblclick.stop="removeBend(wire, idx)"
              @contextmenu.prevent.stop="removeBend(wire, idx)"
            />
            <circle
              v-for="endPt in wireEndpoints(wire)"
              :key="endPt.end"
              :cx="endPt.x"
              :cy="endPt.y"
              r="6.5"
              fill="#ffffff"
              :stroke="wire.color === '#ffffff' ? '#2b7fff' : wire.color"
              stroke-width="2.5"
              class="cursor-grab active:cursor-grabbing"
              @pointerdown.stop="startDragEndpoint(wire, endPt.end, $event)"
            />
          </template>
        </g>

        <!-- T-junction solder dots -->
        <circle
          v-for="(jp, ji) in junctionPoints"
          :key="`jct-${ji}`"
          :cx="jp.x"
          :cy="jp.y"
          r="3.2"
          fill="#334155"
          pointer-events="none"
        />

        <!-- Pending wire preview + pin snap ring -->
        <path
          v-if="pendingWire && pendingWirePath"
          :d="pendingWirePath"
          fill="none"
          :stroke="pendingWire.color"
          stroke-width="3"
          stroke-dasharray="6 4"
          stroke-linecap="round"
          stroke-linejoin="round"
          pointer-events="none"
        />
        <!-- The wire the instructor is drawing while a course is replayed -->
        <path
          v-if="ghostDraft?.kind === 'wire'"
          :d="pathThrough(ghostDraft.pts)"
          fill="none"
          :stroke="ghostDraft.color"
          stroke-width="3"
          stroke-dasharray="6 4"
          stroke-linecap="round"
          stroke-linejoin="round"
          pointer-events="none"
          data-testid="course-ghost-wire"
        />
        <circle
          v-if="pendingPinSnap"
          :cx="pendingPinSnap.x * GRID_PX"
          :cy="pendingPinSnap.y * GRID_PX"
          r="9"
          fill="none"
          :stroke="pendingPinSnap.valid ? '#22c55e' : '#ef4444'"
          stroke-width="2.5"
          pointer-events="none"
        />

        <!-- Endpoint snap indicator while dragging a wire end -->
        <circle
          v-if="draggingEndpoint?.snapCandidate"
          :cx="draggingEndpoint.snapCandidate.x * GRID_PX"
          :cy="draggingEndpoint.snapCandidate.y * GRID_PX"
          r="9"
          fill="none"
          :stroke="draggingEndpoint.snapCandidate.valid ? '#22c55e' : '#ef4444'"
          stroke-width="2.5"
          pointer-events="none"
        />

        <!-- Smart alignment guides -->
        <line
          v-for="(gd, gi) in alignGuides"
          :key="`align-${gi}`"
          :x1="gd.type === 'v' ? gd.pos : gd.a"
          :y1="gd.type === 'v' ? gd.a : gd.pos"
          :x2="gd.type === 'v' ? gd.pos : gd.b"
          :y2="gd.type === 'v' ? gd.b : gd.pos"
          stroke="#2b7fff"
          stroke-width="1"
          stroke-dasharray="4 3"
          opacity="0.9"
          pointer-events="none"
        />

        <!-- Marquee selection rectangle -->
        <rect
          v-if="marquee"
          :x="Math.min(marquee.x1, marquee.x2)"
          :y="Math.min(marquee.y1, marquee.y2)"
          :width="Math.abs(marquee.x2 - marquee.x1)"
          :height="Math.abs(marquee.y2 - marquee.y1)"
          fill="rgba(139, 92, 246, 0.12)"
          stroke="#2b7fff"
          stroke-width="1.5"
          stroke-dasharray="4 2"
        />

        <!-- The instructor's pointer while a course is replayed (workbench coordinates) -->
        <g
          v-if="ghostPointer"
          :style="{ transform: `translate(${ghostPointer.x}px, ${ghostPointer.y}px) scale(${1 / zoom})` }"
          pointer-events="none"
          class="arduino-ghost-pointer"
        >
          <circle r="14" fill="rgba(43, 127, 255, 0.18)" />
          <arduino-ghost-click v-if="ghostClick" :click="ghostClick" />
          <path d="M0 0 L0 17 L4.6 12.8 L7.6 19.6 L10.4 18.4 L7.4 11.6 L13.2 11.4 Z" fill="#155dfc" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" />
        </g>
        <!-- Live: the pointers of those who take part, each in their colour -->
        <g
          v-for="peer in peersHere"
          :key="peer.id"
          :style="{ transform: `translate(${peer.pointer!.x}px, ${peer.pointer!.y}px) scale(${1 / zoom})` }"
          pointer-events="none"
          class="arduino-ghost-pointer"
          data-testid="peer-pointer"
        >
          <path d="M0 0 L0 17 L4.6 12.8 L7.6 19.6 L10.4 18.4 L7.4 11.6 L13.2 11.4 Z" :fill="peerColour(peer.n)" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" />
          <arduino-pointer-name :name="peer.name" :colour="peerColour(peer.n)" />
        </g>
      </g>
    </svg>

    <!-- The tools of the workbench, in a row under what is shown -->
    <div
      v-if="!bare" :inert="locked" class="@container absolute bottom-4 z-10 flex justify-center pointer-events-none"
      :style="{ left: `${room.left}px`, right: `${room.right}px` }"
    >
      <div :class="WORKSHOP_TOOLS" data-pointer="bench-tools">
        <DsButton
          size="sm"
          :variant="panToolActive ? 'solid' : 'ghost'"
          :color="panToolActive ? 'primary' : 'neutral'"
          icon="i-heroicons-hand-raised"
          :title="locale === 'fr' ? 'Main / Déplacer la vue (Espace)' : 'Hand / Pan view (Space)'"
          @click="panToolActive = !panToolActive"
        />
        <span class="@max-[420px]:hidden w-px h-5 shrink-0 bg-elevated mx-0.5" />
        <DsButton size="sm" :title="locale === 'fr' ? 'Dézoomer (−)' : 'Zoom out (−)'" variant="ghost" color="neutral" icon="i-heroicons-magnifying-glass-minus" @click="zoomBy(0.85)" />
        <span class="@max-[420px]:hidden text-xs font-semibold tabular-nums text-muted">{{ Math.round(zoom * 100) }}%</span>
        <DsButton size="sm" :title="locale === 'fr' ? 'Zoomer (+)' : 'Zoom in (+)'" variant="ghost" color="neutral" icon="i-heroicons-magnifying-glass-plus" @click="zoomBy(1.15)" />
        <DsButton size="sm" :title="locale === 'fr' ? 'Ajuster (0)' : 'Fit (0)'" variant="ghost" color="neutral" icon="i-heroicons-arrows-pointing-out" @click="fitToScreen" />
        <DsButton
          v-if="hasAnySelection"
          size="sm"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-viewfinder-circle"
          :title="locale === 'fr' ? 'Zoomer sur la sélection (F)' : 'Zoom to selection (F)'"
          @click="zoomToSelection"
        />
        <DsButton
          v-if="!isRunning"
          size="sm"
          :variant="showNetOverlay ? 'solid' : 'ghost'"
          :color="showNetOverlay ? 'primary' : 'neutral'"
          icon="i-heroicons-bolt"
          :title="locale === 'fr' ? 'Afficher l\'état électrique des pistes (édition)' : 'Show net electrical state (edit)'"
          @click="showNetOverlay = !showNetOverlay"
        />
        <DsButton
          size="sm"
          :variant="showPinNames ? 'solid' : 'ghost'"
          :color="showPinNames ? 'primary' : 'neutral'"
          icon="i-heroicons-tag"
          :title="locale === 'fr' ? 'Afficher les noms de broches' : 'Show pin names'"
          @click="showPinNames = !showPinNames"
        />
        <DsButton
          size="sm"
          :variant="continuityMode ? 'solid' : 'ghost'"
          :color="continuityMode ? 'primary' : 'neutral'"
          icon="i-heroicons-magnifying-glass-circle"
          :title="locale === 'fr' ? 'Testeur de continuité : cliquez 2 broches' : 'Continuity tester: click 2 pins'"
          @click="toggleContinuityMode"
        />
        <DsButton
          v-if="!isRunning && wires.length > 1"
          size="sm"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-sparkles"
          :title="locale === 'fr' ? 'Ranger les fils (auto-routage)' : 'Tidy wires (auto-route)'"
          @click="autoRouteWires"
        />
        <DsButton
          v-if="!isRunning"
          size="sm"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-arrow-path-rounded-square"
          :title="locale === 'fr' ? 'Réinitialiser le circuit (Uno + plaque vierge)' : 'Reset workbench (Uno + blank breadboard)'"
          @click="emit('reset-workbench')"
        />
      </div>
    </div>

    <!-- What is shown over the workbench, in the part the panels leave free -->
    <div
      class="absolute z-10 pointer-events-none"
      :style="{ top: `${room.top}px`, right: `${room.right}px`, bottom: `${room.bottom}px`, left: `${room.left}px` }"
    >
      <!-- Editing / Simulation mode status pill -->
      <div v-if="!bare" class="absolute top-0 left-1/2 -translate-x-1/2 min-h-7 flex items-center gap-1.5 px-3 rounded-pill border border-default bg-default shadow-card pointer-events-auto text-xs whitespace-nowrap">
        <template v-if="pendingWire">
          <span class="inline-block w-2 h-2 rounded-full bg-primary/100 animate-pulse" />
          <span>
            {{ locale === 'fr'
              ? 'Clic = coude · Maj = orthogonal · Retour = -1 coude · Échap = annuler'
              : 'Click = bend · Shift = ortho · Backspace = undo bend · Esc = cancel' }}
          </span>
          <DsButton size="xs" variant="ghost" color="neutral" @click="cancelWire">
            {{ locale === 'fr' ? 'Annuler' : 'Cancel' }}
          </DsButton>
        </template>
        <template v-else-if="isRunning">
          <span class="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span class="font-mono">{{ (simTimeMs / 1000).toFixed(2) }}s</span>
          <span v-if="slowSpeedWarning" class="text-amber-600 dark:text-amber-400 font-semibold">
            ({{ speedPercent }}%)
          </span>
        </template>
        <template v-else>
          <span class="text-gray-500 dark:text-gray-400">
            {{ parts.length }}/60 · {{ wires.length }}/120 {{ locale === 'fr' ? 'fils' : 'wires' }}
          </span>
          <span
            v-if="overlappingWireIds.size > 0"
            class="ml-1 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-amber-500 text-white"
            :title="locale === 'fr' ? 'Fils en double (même trajet)' : 'Duplicate wires (same route)'"
          >⚠ {{ overlappingWireIds.size / 2 }}</span>
        </template>
      </div>

    <!-- Continuity tester banner -->
    <div
      v-if="continuityMode"
      class="absolute top-10 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-pill shadow-card whitespace-nowrap pointer-events-auto text-xs font-medium flex items-center gap-2"
      :class="continuityResult
        ? (continuityResult.connected ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white')
        : 'bg-primary text-white'"
    >
      <Icon name="i-heroicons-magnifying-glass-circle" class="size-4" />
      <template v-if="continuityResult">
        <span class="font-mono">{{ continuityResult.a }} ↔ {{ continuityResult.b }}</span>
        <span>·</span>
        <span>{{ continuityResult.connected
          ? (locale === 'fr' ? `Reliées (net de ${continuityResult.netSize} points)` : `Connected (net of ${continuityResult.netSize})`)
          : (locale === 'fr' ? 'Non reliées' : 'Not connected') }}</span>
      </template>
      <template v-else-if="continuityFirstPin">
        {{ locale === 'fr' ? `1re broche : ${continuityFirstPin} — choisissez la 2e` : `First pin: ${continuityFirstPin} — pick the 2nd` }}
      </template>
      <template v-else>
        {{ locale === 'fr' ? 'Testeur de continuité : cliquez deux broches' : 'Continuity tester: click two pins' }}
      </template>
      <button class="ml-1 underline opacity-80 hover:opacity-100" @click="toggleContinuityMode">
        {{ locale === 'fr' ? 'Quitter' : 'Exit' }}
      </button>
    </div>

    <!-- Net overlay legend -->
    <div
      v-if="showNetOverlay && !isRunning && !bare"
      class="absolute top-0 left-0 flex flex-col gap-1 bg-default px-3 py-2 rounded-2xl border border-default shadow-card text-xs"
    >
      <span class="flex items-center gap-1"><span class="w-3 h-1.5 rounded-full" style="background:#ef4444" />{{ locale === 'fr' ? 'Alim.' : 'Power' }}</span>
      <span class="flex items-center gap-1"><span class="w-3 h-1.5 rounded-full" style="background:#1e293b" />GND</span>
      <span class="flex items-center gap-1"><span class="w-3 h-1.5 rounded-full" style="background:#22c55e" />{{ locale === 'fr' ? 'Signal' : 'Signal' }}</span>
      <span class="flex items-center gap-1"><span class="w-3 h-1.5 rounded-full" style="background:#f59e0b" />{{ locale === 'fr' ? 'Flottant' : 'Floating' }}</span>
    </div>

    <!-- Minimap -->
    <div
      v-if="minimap && !bare"
      class="absolute top-0 right-0 bg-default border border-default rounded-2xl p-2 shadow-card pointer-events-auto"
    >
      <svg
        :width="minimap.width"
        :height="minimap.height"
        class="cursor-pointer block"
        @pointerdown.stop="onMinimapClick"
      >
        <rect
          v-for="mp in minimap.parts"
          :key="mp.id"
          :x="mp.x" :y="mp.y" :width="mp.w" :height="mp.h"
          rx="1"
          :fill="selectedPartIds.has(mp.id) ? '#2b7fff' : '#94a3b8'"
          opacity="0.8"
        />
        <rect
          :x="minimap.view.x" :y="minimap.view.y" :width="minimap.view.w" :height="minimap.view.h"
          fill="rgba(43,127,255,0.12)" stroke="#2b7fff" stroke-width="1.5" pointer-events="none"
        />
      </svg>
    </div>

    <!-- Bottom-left Simulation Gesture Sliders (for Potentiometer, LDR, TMP36, HC-SR04) -->
    <div
      v-if="interactiveControls.length > 0" data-pointer="bench-sensors"
      class="absolute bottom-0 left-0 flex flex-wrap gap-2 max-w-full pointer-events-auto"
    >
      <div
        v-for="ctrl in interactiveControls"
        :key="ctrl.id"
        class="bg-default border border-default rounded-pill h-9 px-3.5 shadow-card flex items-center gap-2 text-xs"
      >
        <span class="font-medium">{{ ctrl.label }}</span>
        <input
          type="range"
          :min="ctrl.min"
          :max="ctrl.max"
          :step="ctrl.step"
          :value="ctrl.value"
          class="w-24 accent-primary"
          @input="onInteractiveSlider(ctrl, $event)"
        >
        <span class="font-mono w-14 text-right">{{ ctrl.display }}</span>
      </div>
    </div>

    <!-- Bottom-right Inspector Panel (what can be set on the selected part or wire) -->
    <div
      v-if="!isRunning && hasSettings && !bare" data-pointer="bench-settings"
      class="absolute bottom-0 right-0 w-64 bg-default border border-default rounded-card p-4 shadow-card pointer-events-auto text-xs space-y-2.5"
    >
      <!-- Single selected part -->
      <template v-if="selectedSinglePart">
        <div class="flex items-center justify-between font-semibold">
          <span>{{ selectedSinglePart.id }} ({{ selectedSinglePart.type }})</span>
        </div>

        <div v-if="selectedSinglePart.type === 'led'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Couleur' : 'Color' }}</span>
          <select
            :value="selectedSinglePart.props?.color ?? 'red'"
            class="h-8 px-2.5 rounded-pill border border-field bg-default"
            @change="updatePartProp(selectedSinglePart.id, 'color', ($event.target as HTMLSelectElement).value)"
          >
            <option value="red">{{ locale === 'fr' ? 'Rouge' : 'Red' }}</option>
            <option value="green">{{ locale === 'fr' ? 'Vert' : 'Green' }}</option>
            <option value="yellow">{{ locale === 'fr' ? 'Jaune' : 'Yellow' }}</option>
            <option value="blue">{{ locale === 'fr' ? 'Bleu' : 'Blue' }}</option>
          </select>
        </div>

        <div v-if="selectedSinglePart.type === 'led-rgb'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Type' : 'Common' }}</span>
          <select
            :value="selectedSinglePart.props?.common ?? 'cathode'"
            class="h-8 px-2.5 rounded-pill border border-field bg-default"
            @change="updatePartProp(selectedSinglePart.id, 'common', ($event.target as HTMLSelectElement).value)"
          >
            <option value="cathode">{{ locale === 'fr' ? 'Cathode commune' : 'Common Cathode' }}</option>
            <option value="anode">{{ locale === 'fr' ? 'Anode commune' : 'Common Anode' }}</option>
          </select>
        </div>

        <div
          v-if="selectedSinglePart.type === 'resistor' || selectedSinglePart.type === 'potentiometer'"
          class="flex items-center justify-between gap-2"
        >
          <span>{{ locale === 'fr' ? 'Résistance (Ω)' : 'Resistance (Ω)' }}</span>
          <input
            type="number"
            min="1"
            max="10000000"
            :value="selectedSinglePart.props?.ohms ?? 220"
            class="w-24 h-8 px-2.5 rounded-pill border border-field bg-default font-mono"
            @change="updatePartProp(selectedSinglePart.id, 'ohms', Math.max(1, Math.min(10000000, Number(($event.target as HTMLInputElement).value) || 220)))"
          >
        </div>

        <template v-if="selectedSinglePart.type === 'pushbutton'">
          <div class="flex items-center justify-between gap-2">
            <span>{{ locale === 'fr' ? 'Couleur' : 'Color' }}</span>
            <select
              :value="selectedSinglePart.props?.color ?? 'blue'"
              class="h-8 px-2.5 rounded-pill border border-field bg-default"
              @change="updatePartProp(selectedSinglePart.id, 'color', ($event.target as HTMLSelectElement).value)"
            >
              <option value="blue">{{ locale === 'fr' ? 'Bleu' : 'Blue' }}</option>
              <option value="red">{{ locale === 'fr' ? 'Rouge' : 'Red' }}</option>
              <option value="green">{{ locale === 'fr' ? 'Vert' : 'Green' }}</option>
              <option value="yellow">{{ locale === 'fr' ? 'Jaune' : 'Yellow' }}</option>
            </select>
          </div>
          <label class="flex items-center justify-between gap-2 cursor-pointer">
            <span>{{ locale === 'fr' ? 'Simuler rebonds' : 'Simulate bounce' }}</span>
            <input
              type="checkbox"
              :checked="Boolean(selectedSinglePart.props?.bounce)"
              @change="updatePartProp(selectedSinglePart.id, 'bounce', ($event.target as HTMLInputElement).checked)"
            >
          </label>
        </template>

        <div v-if="selectedSinglePart.type === 'servo'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Angle initial (°)' : 'Initial angle (°)' }}</span>
          <input
            type="number"
            min="0"
            max="180"
            :value="selectedSinglePart.props?.angle ?? 0"
            class="w-20 h-8 px-2.5 rounded-pill border border-field bg-default font-mono"
            @change="updatePartProp(selectedSinglePart.id, 'angle', Math.max(0, Math.min(180, Number(($event.target as HTMLInputElement).value) || 0)))"
          >
        </div>

        <div v-if="selectedSinglePart.type === 'lcd-1602-i2c'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Adresse I2C' : 'I2C Address' }}</span>
          <select
            :value="selectedSinglePart.props?.address ?? '0x27'"
            class="h-8 px-2.5 rounded-pill border border-field bg-default font-mono"
            @change="updatePartProp(selectedSinglePart.id, 'address', ($event.target as HTMLSelectElement).value)"
          >
            <option value="0x27">0x27</option>
            <option value="0x3f">0x3F</option>
            <option value="0x20">0x20</option>
          </select>
        </div>

        <div v-if="selectedSinglePart.type === 'battery'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Tension' : 'Voltage' }}</span>
          <select
            :value="selectedSinglePart.props?.volts ?? 9"
            class="h-8 px-2.5 rounded-pill border border-field bg-default"
            @change="updatePartProp(selectedSinglePart.id, 'volts', Number(($event.target as HTMLSelectElement).value))"
          >
            <option v-for="level in BATTERY_VOLTS" :key="level" :value="level">{{ String(level).replace('.', locale === 'fr' ? ',' : '.') }} V</option>
          </select>
        </div>

        <div v-if="VALUES[selectedSinglePart.type]" class="flex items-center justify-between gap-2">
          <span>{{ VALUES[selectedSinglePart.type]![locale === 'fr' ? 'fr' : 'en'] }}</span>
          <select
            :value="valueOf(selectedSinglePart)"
            class="h-8 px-2.5 rounded-pill border border-field bg-default"
            @change="updatePartProp(selectedSinglePart.id, VALUES[selectedSinglePart.type]!.prop, Number(($event.target as HTMLSelectElement).value))"
          >
            <option v-for="level in VALUES[selectedSinglePart.type]!.levels" :key="level" :value="level">{{ VALUES[selectedSinglePart.type]!.prop === 'uf' ? formatFarads(level) : `${String(level).replace('.', locale === 'fr' ? ',' : '.')} V` }}</option>
          </select>
        </div>

        <div v-if="selectedSinglePart.type === 'multimeter'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Mesure' : 'Measures' }}</span>
          <select
            :value="selectedSinglePart.props?.dial ?? 0"
            class="h-8 px-2.5 rounded-pill border border-field bg-default"
            @change="updatePartProp(selectedSinglePart.id, 'dial', Number(($event.target as HTMLSelectElement).value))"
          >
            <option :value="0">{{ locale === 'fr' ? 'Tension (V)' : 'Voltage (V)' }}</option>
            <option :value="1">{{ locale === 'fr' ? 'Courant (mA)' : 'Current (mA)' }}</option>
            <option :value="2">{{ locale === 'fr' ? 'Résistance (Ω)' : 'Resistance (Ω)' }}</option>
            <option :value="3">{{ locale === 'fr' ? 'Continuité' : 'Continuity' }}</option>
          </select>
        </div>

        <div v-if="selectedSinglePart.type === 'switch'" class="flex items-center justify-between gap-2">
          <span>{{ locale === 'fr' ? 'Position' : 'Position' }}</span>
          <select
            :value="selectedSinglePart.props?.value ?? 0"
            class="h-8 px-2.5 rounded-pill border border-field bg-default"
            @change="updatePartProp(selectedSinglePart.id, 'value', Number(($event.target as HTMLSelectElement).value))"
          >
            <option :value="0">C – 1</option>
            <option :value="1">C – 2</option>
          </select>
        </div>
      </template>

      <!-- Single selected wire -->
      <template v-else-if="selectedSingleWire">
        <div class="flex items-center justify-between font-semibold">
          <span>{{ locale === 'fr' ? 'Fil sélectionné' : 'Selected Wire' }}</span>
          <div class="flex items-center gap-1">
            <DsButton
              v-if="selectedSingleWire.bends.length > 0"
              size="xs"
              variant="ghost"
              color="neutral"
              icon="i-heroicons-minus"
              :title="locale === 'fr' ? 'Supprimer les coudes' : 'Clear bends'"
              @click="emit('update-wire-bends', selectedSingleWire.id, [], true)"
            />
            <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="emit('delete-selected')" />
          </div>
        </div>
        <div class="text-[11px] text-gray-500 font-mono">
          {{ selectedSingleWire.from }} → {{ selectedSingleWire.to }}
        </div>
        <input
          type="text"
          maxlength="24"
          :value="selectedSingleWire.label ?? ''"
          :placeholder="locale === 'fr' ? 'Nom du fil (ex. SIG bouton)' : 'Wire name (e.g. SIG button)'"
          class="w-full h-8 px-3 rounded-pill border border-field bg-default"
          @change="emit('update-wire-label', selectedSingleWire.id, ($event.target as HTMLInputElement).value)"
        >
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            v-for="c in ['#ef4444', '#111827', ...WIRE_PALETTE]"
            :key="c"
            class="w-4 h-4 rounded-full border border-gray-400 cursor-pointer"
            :style="{ backgroundColor: c }"
            @click="emit('update-wire-color', selectedSingleWire.id, c)"
          />
        </div>
        <p class="text-[11px] text-muted leading-snug">
          {{ locale === 'fr'
            ? 'Glissez une extrémité, un coude ou le fil · Double-clic sur coude = supprimer.'
            : 'Drag endpoints, bends or the wire · Double-click bend = remove.' }}
        </p>
      </template>
    </div>
    </div>

    <!-- What can be done to the selection, above it -->
    <div
      v-if="bubble" :inert="locked" data-pointer="bench-actions"
      class="absolute z-10 -translate-x-1/2 -translate-y-full flex items-center gap-0.5 p-1 rounded-pill border border-default bg-default shadow-pop"
      :style="{ left: `${bubble.x}px`, top: `${bubble.y}px` }" data-testid="workbench-actions"
    >
      <span v-if="isMultiSelection" class="pl-2.5 pr-1 text-xs font-semibold whitespace-nowrap">{{ selectedPartIds.size + selectedWireIds.size }}</span>
      <DsButton
        v-if="selectedSinglePart" size="sm" variant="ghost" :color="selectedSinglePart.props?.locked ? 'primary' : 'neutral'"
        :icon="selectedSinglePart.props?.locked ? 'i-heroicons-lock-closed' : 'i-heroicons-lock-open'"
        :title="locale === 'fr' ? 'Verrouiller la position' : 'Lock position'"
        @click="updatePartProp(selectedSinglePart.id, 'locked', !selectedSinglePart.props?.locked)"
      />
      <template v-if="selectedPartIds.size > 0">
      <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-anticlockwise-line" :title="locale === 'fr' ? 'Pivoter à gauche (Maj+R)' : 'Rotate left (Shift+R)'" @click="emit('rotate-selected-ccw')" />
      <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-clockwise-line" :title="locale === 'fr' ? 'Pivoter à droite (R)' : 'Rotate right (R)'" @click="emit('rotate-selected')" />
      </template>
      <template v-if="selectedPartIds.size + selectedWireIds.size > 0">
        <DsButton v-if="selectedSinglePart?.type !== 'arduino-uno'" size="sm" variant="ghost" color="neutral" icon="i-ri-file-copy-line" :title="locale === 'fr' ? 'Dupliquer (Ctrl/Cmd+D)' : 'Duplicate (Ctrl/Cmd+D)'" @click="emit('duplicate-selected')" />
        <DsButton size="sm" variant="ghost" color="error" icon="i-ri-delete-bin-line" :title="locale === 'fr' ? 'Supprimer (Suppr)' : 'Delete (Del)'" @click="emit('delete-selected')" />
      </template>
    </div>

    <!-- Right-click context menu -->
    <template v-if="contextMenu">
      <div v-if="!locked" class="fixed inset-0 z-30" @pointerdown="contextMenu = null" @contextmenu.prevent="contextMenu = null" />
      <div
        :inert="locked" data-pointer="bench-menu" data-testid="workbench-menu" class="absolute z-40 min-w-[176px] bg-default border border-default rounded-2xl shadow-pop overflow-hidden py-1.5 text-xs"
        :style="{ left: `${Math.min(contextMenu.x * zoom + pan.x, (svgRef?.clientWidth ?? 800) - room.right - 180)}px`, top: `${contextMenu.y * zoom + pan.y}px` }"
      >
        <template v-if="contextMenu.kind === 'part'">
          <button class="w-full text-left px-3 py-1.5 hover:bg-primary/10 flex items-center gap-2" @click="ctxRotate(false)">
            <Icon name="i-heroicons-arrow-path" class="size-3.5" />{{ locale === 'fr' ? 'Pivoter 90°' : 'Rotate 90°' }}
          </button>
          <button class="w-full text-left px-3 py-1.5 hover:bg-primary/10 flex items-center gap-2" @click="ctxRotate(true)">
            <Icon name="i-heroicons-arrow-uturn-left" class="size-3.5" />{{ locale === 'fr' ? 'Pivoter -90°' : 'Rotate -90°' }}
          </button>
          <button class="w-full text-left px-3 py-1.5 hover:bg-primary/10 flex items-center gap-2" @click="ctxDuplicate">
            <Icon name="i-heroicons-document-duplicate" class="size-3.5" />{{ locale === 'fr' ? 'Dupliquer' : 'Duplicate' }}
          </button>
          <button class="w-full text-left px-3 py-1.5 hover:bg-primary/10 flex items-center gap-2" @click="ctxToggleLock">
            <Icon name="i-heroicons-lock-closed" class="size-3.5" />{{ ctxPartLocked ? (locale === 'fr' ? 'Déverrouiller' : 'Unlock') : (locale === 'fr' ? 'Verrouiller' : 'Lock') }}
          </button>
          <div class="my-1 border-t border-gray-200 dark:border-gray-700" />
          <button class="w-full text-left px-3 py-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2" @click="ctxDelete">
            <Icon name="i-heroicons-trash" class="size-3.5" />{{ locale === 'fr' ? 'Supprimer' : 'Delete' }}
          </button>
        </template>
        <template v-else>
          <div class="px-3 py-1 flex items-center gap-1.5 flex-wrap">
            <button
              v-for="c in ['#ef4444', '#111827', ...WIRE_PALETTE]"
              :key="c"
              class="w-4 h-4 rounded-full border border-gray-400 cursor-pointer"
              :style="{ backgroundColor: c }"
              @click="ctxWireColor(c)"
            />
          </div>
          <div class="my-1 border-t border-gray-200 dark:border-gray-700" />
          <button class="w-full text-left px-3 py-1.5 hover:bg-primary/10 flex items-center gap-2" @click="ctxClearBends">
            <Icon name="i-heroicons-minus" class="size-3.5" />{{ locale === 'fr' ? 'Supprimer les coudes' : 'Clear bends' }}
          </button>
          <button class="w-full text-left px-3 py-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2" @click="ctxDelete">
            <Icon name="i-heroicons-trash" class="size-3.5" />{{ locale === 'fr' ? 'Supprimer le fil' : 'Delete wire' }}
          </button>
        </template>
      </div>
    </template>

    <!-- Instant Hover Tooltip (Pin coordinate, electrical state, voltage, component warnings) -->
    <div
      v-if="hoverTooltip"
      class="absolute z-20 pointer-events-none px-2.5 py-1.5 rounded-lg bg-gray-900/95 text-white text-[11px] shadow-lg border border-gray-700 max-w-xs space-y-0.5"
      :style="{ left: `${hoverTooltip.x}px`, top: `${hoverTooltip.y}px` }"
    >
      <div class="font-mono font-semibold flex items-center gap-1.5">
        <span>{{ hoverTooltip.title }}</span>
        <span
          v-if="hoverTooltip.badge"
          class="px-1 py-0.2 rounded text-[10px]"
          :class="hoverTooltip.badgeClass"
        >{{ hoverTooltip.badge }}</span>
      </div>
      <div v-if="hoverTooltip.detail" class="text-gray-300 text-[10px]">
        {{ hoverTooltip.detail }}
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import type {
  ArduinoPart,
  ArduinoPartType,
  ArduinoWire,
  ComponentRuntimeVisual,
  ProblemItem,
} from '~/types/arduino';
import {
  getCatalogItem,
  getPartPinWorldPositions,
  getPartWorldBounds,
  getPinWorldPosition,
  GRID_PX,
  WIRE_PALETTE,
} from '~/lib/arduino/parts';
import type { CourseDesk, CourseDraft, CoursePeer } from '~/lib/arduino/course/types';
import type { WorkshopInset } from '~/utils/workshop-ui';
import { peerColour } from '~/lib/arduino/live/colours';
import {
  buildCircuitTopology,
  getPartPinPlacementPreview,
} from '~/lib/arduino/circuit';
import { ANALOG_PARTS, CAPACITOR_UF, capacitorUf, formatFarads, REGULATOR_VOLTS, regulatorVolts, ZENER_VOLTS, zenerVolts } from '~/lib/arduino/analog';
import { BATTERY_VOLTS } from '~/lib/arduino/bench';

const props = defineProps<{
  parts: ArduinoPart[];
  wires: ArduinoWire[];
  selectedPartIds: Set<string>;
  selectedWireIds: Set<string>;
  draggingPaletteType?: Exclude<ArduinoPartType, 'arduino-uno'> | null;
  isRunning: boolean;
  simTimeMs: number;
  speedPercent: number;
  slowSpeedWarning: boolean;
  ledL: boolean;
  ledTX: boolean;
  ledRX: boolean;
  componentVisuals: Record<string, ComponentRuntimeVisual>;
  pinVoltages: Record<string, number>;
  pinOverload: Record<string, boolean>;
  problems: ProblemItem[];
  locale: 'fr' | 'en';
  /** What the panels floating over the workbench hide of it, on each side. */
  inset?: WorkshopInset;
  /** How the tools of the workbench are set: a course records it. */
  desk: CourseDesk;
  /** Replay of a course: nothing can be changed, the tools are there to be seen. */
  locked?: boolean;
  /** Replay of a course: where the instructor's pointer is on the workbench, in its coordinates. */
  ghostPointer?: { x: number; y: number } | null;
  /** Replay of a course: changes at each click of the instructor's, 0 for none. */
  ghostClick?: number;
  /** Live and its replay: the other people taking part, by id. */
  peers?: Record<string, CoursePeer>;
  /** Replay of a course: what the instructor is placing. */
  ghostDraft?: CourseDraft | null;
  /** Replay of a course: the push buttons shown held down. */
  pressedParts?: Set<string> | null;
  /** The program is run line by line: a click presses a push button until the next one. */
  latching?: boolean;
  /** The circuit alone, without the tools around it: a course watched on a small screen. */
  bare?: boolean;
}>();

const emit = defineEmits<{
  /** The visible area changed (pan, zoom): its centre and size in workbench coordinates. */
  'view-change': [view: { cx: number; cy: number; w: number; h: number }];
  /** The pointer moved over the workbench (workbench coordinates), or left it (null). */
  'pointer-world': [point: { x: number; y: number } | null];
  /** A button of the mouse was pressed over the workbench. */
  'pointer-press': [point: { x: number; y: number }];
  /** A wire being drawn or a component being dragged in changed; null when there is none. */
  'draft-change': [draft: CourseDraft | null];
  'select-selection': [partIds: string[], wireIds: string[]];
  'add-part': [type: Exclude<ArduinoPartType, 'arduino-uno'>, x: number, y: number];
  'move-parts': [deltas: Array<{ id: string; x: number; y: number }>, commit: boolean];
  'update-part-prop': [partId: string, key: string, value: unknown];
  'add-wire': [from: string, to: string, color: string, bends: [number, number][]];
  'update-wire-bends': [wireId: string, bends: [number, number][], commit: boolean];
  'update-wire-endpoint': [wireId: string, end: 'from' | 'to', pinRef: string];
  'update-wire-color': [wireId: string, color: string];
  'update-wire-label': [wireId: string, label: string];
  'rotate-selected': [];
  'rotate-selected-ccw': [];
  'duplicate-selected': [];
  'delete-selected': [];
  'reset-workbench': [];
  'button-state': [partId: string, pressed: boolean];
  'sensor-change': [partId: string, patch: Record<string, number>];
  'uno-reset': [];
  /** Tools of the workbench that were set another way. */
  'desk': [changes: Partial<CourseDesk>];
}>();

const toast = useToast();
const peersHere = computed(() => Object.entries(props.peers ?? {}).map(([id, peer]) => ({ id, ...peer })).filter(peer => peer.pointer && !peer.pointer.on));
const svgRef = ref<SVGSVGElement | null>(null);
const zoom = ref(1);
const pan = ref({ x: 180, y: 490 });

const NO_INSET: WorkshopInset = { top: 0, right: 0, bottom: 0, left: 0 };
const room = computed(() => props.inset ?? NO_INSET);
/** The part of the workbench that can be seen, in pixels from its corner: what is fitted, centred and recorded. */
function freeArea(inset = room.value): { x: number; y: number; width: number; height: number } | null {
  const rect = svgRef.value?.getBoundingClientRect();
  if (!rect || rect.width === 0 || rect.height === 0) return null;
  return {
    x: inset.left, y: inset.top,
    width: Math.max(80, rect.width - inset.left - inset.right), height: Math.max(80, rect.height - inset.top - inset.bottom),
  };
}
/** What the view was asked to show, until someone moves it: shown again when the panels move. */
let held: 'all' | { cx: number; cy: number; w: number; h: number } | null = 'all';

const emptySet = new Set<string>();

/** A setting of the desk, shared with the page so that a course records it. During a replay only the course changes it. */
function onDesk<K extends keyof CourseDesk>(key: K) {
  return computed<CourseDesk[K]>({
    get: () => props.desk[key],
    set: (value) => { if (!props.locked) emit('desk', { [key]: value }); },
  });
}
const panToolActive = onDesk('hand');
const showNetOverlay = onDesk('nets');
const showPinNames = onDesk('names');
const contextMenu = onDesk('menu');
const probe = onDesk('probe');
const continuityMode = computed(() => probe.value !== null);
const continuityFirstPin = computed(() => (probe.value && probe.value.b === null ? probe.value.a : null));
const continuityResult = computed(() => {
  const { a, b } = probe.value ?? {};
  if (!a || !b) return null;
  const na = topology.value.pinToNode.get(a);
  return { a, b, connected: na !== undefined && na === topology.value.pinToNode.get(b), netSize: na !== undefined ? (topology.value.nodeToPins.get(na)?.length ?? 1) : 1 };
});
const spaceHeld = ref(false);
const isPanMode = computed(() => panToolActive.value || spaceHeld.value);
const isPanning = ref(false);
const panStart = ref({ x: 0, y: 0 });

const hoveredPin = ref<string | null>(null);
const hoveredPartId = ref<string | null>(null);
const hoveredWireId = ref<string | null>(null);
/** What the mouse is over, in one word: a course records it, and lights the same thing in its replay. */
const hover = computed(() => (hoveredPin.value ? `pin:${hoveredPin.value}` : hoveredWireId.value ? `wire:${hoveredWireId.value}` : hoveredPartId.value ? `part:${hoveredPartId.value}` : null));
watch(hover, (over) => { if (!props.locked) emit('desk', { hover: over }); });
watch(() => (props.locked ? props.desk.hover ?? '' : null), (over) => {
  const [, kind, id] = over?.match(/^(pin|wire|part):(.+)$/) ?? [];
  hoveredPin.value = kind === 'pin' ? id! : null;
  hoveredWireId.value = kind === 'wire' ? id! : null;
  hoveredPartId.value = kind === 'part' ? id! : null;
}, { immediate: true });
const pointerLocal = ref<{ x: number; y: number }>({ x: 0, y: 0 });
const wireColorCursor = ref(0);

const pendingWire = ref<{ from: string; color: string; bends: [number, number][] } | null>(null);
const mouseWorld = ref<{ x: number; y: number }>({ x: 0, y: 0 });
const shiftHeld = ref(false);

const paletteGhost = ref<{ type: Exclude<ArduinoPartType, 'arduino-uno'>; x: number; y: number } | null>(null);

const draggingPart = ref<{
  partIds: string[];
  startWorldGrid: { x: number; y: number };
  initialPositions: Map<string, { x: number; y: number }>;
  moved: boolean;
} | null>(null);
const draggingBend = ref<{ wireId: string; index: number; moved: boolean } | null>(null);
const draggingWireBody = ref<{
  wireId: string;
  startGrid: { x: number; y: number };
  initialBends: [number, number][];
  insertedBendIdx: number | null;
  moved: boolean;
} | null>(null);
const draggingEndpoint = ref<{
  wireId: string;
  end: 'from' | 'to';
  worldX: number;
  worldY: number;
  snapCandidate: { ref: string; x: number; y: number; valid: boolean } | null;
} | null>(null);
const suppressNextPinClick = ref(false);
const boxOnDesk = onDesk('box');
const marquee = computed<{ x1: number; y1: number; x2: number; y2: number } | null>({
  get: () => {
    if (!boxOnDesk.value) return null;
    const [x1, y1, x2, y2] = boxOnDesk.value;
    return { x1, y1, x2, y2 };
  },
  set: (box) => { boxOnDesk.value = box && [Math.round(box.x1), Math.round(box.y1), Math.round(box.x2), Math.round(box.y2)]; },
});

// Multi-touch pinch-zoom + drag-to-wire state
const activePointers = new Map<number, { x: number; y: number }>();
const isPinching = ref(false);
let pinchStartDist = 0;
let pinchStartZoom = 1;
let pinchCenterLocal = { x: 0, y: 0 };
const wireDragFrom = ref<string | null>(null);
let wireDragStartClient = { x: 0, y: 0 };

const canvasCursorClass = computed(() => {
  if (isPanning.value) return 'cursor-grabbing';
  if (isPanMode.value) return 'cursor-grab';
  if (pendingWire.value) return 'cursor-crosshair';
  return '';
});

const orderedParts = computed(() => {
  const rank = (p: ArduinoPart) => (p.type === 'arduino-uno' ? 0 : p.type === 'breadboard-400' ? 1 : 2);
  return [...props.parts].sort((a, b) => rank(a) - rank(b));
});

const topology = computed(() => buildCircuitTopology(props.parts, props.wires));

/** A regular breadboard tie-point (rows a–j) physically holds a single wire. */
function isRegularBreadboardHole(pinRef: string): boolean {
  const [pid, name] = pinRef.split(':');
  const part = props.parts.find(p => p.id === pid);
  return part?.type === 'breadboard-400' && /^[a-j]\d+$/.test(name ?? '');
}

/**
 * Occupancy check reusing the cached topology. T-junctions (#17): multiple wires may
 * share an Arduino pin, a component pin or a power rail (fan-out), but a regular
 * breadboard hole and any hole where a component is inserted still take a single wire.
 */
function isPinOccupied(pinRef: string, ignoreWireId?: string): boolean {
  const t = topology.value;
  if (t.holeToPartPin.has(pinRef) || t.partPinToHole.has(pinRef)) return true;
  if (isRegularBreadboardHole(pinRef)) {
    for (const w of props.wires) {
      if (ignoreWireId && w.id === ignoreWireId) continue;
      if (w.from === pinRef || w.to === pinRef) return true;
    }
  }
  return false;
}

/** Wires whose net is energized (live) during simulation, for the current-flow animation (#26). */
const energizedWireIds = computed(() => {
  const set = new Set<string>();
  if (!props.isRunning) return set;
  const unoId = props.parts.find(p => p.type === 'arduino-uno')?.id;
  for (const wire of props.wires) {
    for (const ref of netPinsOf(wire.from)) {
      const [pid, name] = ref.split(':');
      if (pid !== unoId || !name) continue;
      if (name === '5V' || name === '3.3V') { set.add(wire.id); break; }
      const v = props.pinVoltages[name];
      if (v !== undefined && v >= 3.0) { set.add(wire.id); break; }
    }
  }
  return set;
});

/** The buttons held down here: the current goes through them. */
const heldButtons = ref(new Set<string>());
watch(() => props.isRunning, () => { heldButtons.value = new Set(); });
function onButtonState(id: string, pressed: boolean) {
  const next = new Set(heldButtons.value);
  if (pressed) next.add(id);
  else next.delete(id);
  heldButtons.value = next;
  emit('button-state', id, pressed);
}

const hasBattery = computed(() => props.parts.some(part => part.type === 'battery'));

/** For each wire, the pins of the parts on both of its sides once it is cut; null when they are also joined by another way. */
const wireSides = computed(() => {
  const sides = new Map<string, { from: string[]; to: string[] } | null>();
  if (!props.isRunning || !hasBattery.value) return sides;
  const held = props.pressedParts ?? heldButtons.value;
  for (const wire of props.wires) {
    const cut = buildCircuitTopology(props.parts, props.wires.filter(other => other !== wire), held);
    const from = cut.pinToNode.get(wire.from);
    const to = cut.pinToNode.get(wire.to);
    sides.set(wire.id, from === undefined || to === undefined || from === to ? null : { from: cut.nodeToPins.get(from) ?? [], to: cut.nodeToPins.get(to) ?? [] });
  }
  return sides;
});

/**
 * With a battery, the current in each wire (mA), counted from its first end to
 * the other: what the pins on one side give has to go through it.
 */
const wireCurrents = computed(() => {
  const currents = new Map<string, number>();
  if (!props.isRunning) return currents;
  const given = (pins: string[]) => pins.reduce((sum, ref) => {
    const [id, pin] = ref.split(':') as [string, string];
    return sum + (props.componentVisuals[id]?.flow?.[pin] ?? 0);
  }, 0);
  for (const [id, sides] of wireSides.value) {
    if (!sides) continue;
    const current = (given(sides.from) - given(sides.to)) / 2;
    if (Math.abs(current) >= 0.05) currents.set(id, current);
  }
  return currents;
});

/** Points where 2+ wire endpoints meet (drawn as solder-junction dots). */
const junctionPoints = computed(() => {
  const count = new Map<string, number>();
  for (const w of props.wires) {
    count.set(w.from, (count.get(w.from) ?? 0) + 1);
    count.set(w.to, (count.get(w.to) ?? 0) + 1);
  }
  const pts: Array<{ x: number; y: number }> = [];
  for (const [ref, n] of count) {
    if (n < 2) continue;
    const p = getPinWorldPosition(props.parts, ref);
    if (p) pts.push({ x: p.x * GRID_PX, y: p.y * GRID_PX });
  }
  return pts;
});

/** All pin refs sharing the electrical node of `pinRef`. */
function netPinsOf(pinRef: string): string[] {
  const node = topology.value.pinToNode.get(pinRef);
  if (node === undefined) return [];
  return topology.value.nodeToPins.get(node) ?? [];
}

type NetRole = 'power' | 'ground' | 'signal' | 'floating';

/** Classifies each electrical node by its role, for the edit-mode overlay. */
const netRoleByNode = computed(() => {
  const map = new Map<number, NetRole>();
  const t = topology.value;
  const unoId = props.parts.find(p => p.type === 'arduino-uno')?.id;
  const batteryIds = new Set(props.parts.filter(p => p.type === 'battery').map(p => p.id));
  for (const [node, pins] of t.nodeToPins) {
    let has5 = false, hasG = false, hasSig = false;
    for (const ref of pins) {
      const [pid, pin] = ref.split(':');
      if (pid && batteryIds.has(pid)) {
        if (pin === '+') has5 = true;
        else hasG = true;
      }
      if (pid !== unoId || !pin) continue;
      if (pin === '5V' || pin === '3.3V') has5 = true;
      else if (pin.startsWith('GND')) hasG = true;
      else if (!['IOREF', 'AREF', 'VIN', 'RESET'].includes(pin)) hasSig = true;
    }
    map.set(node, has5 ? 'power' : hasG ? 'ground' : hasSig ? 'signal' : 'floating');
  }
  return map;
});

function wireRole(wire: ArduinoWire): NetRole {
  const node = topology.value.pinToNode.get(wire.from);
  return (node !== undefined && netRoleByNode.value.get(node)) || 'floating';
}

const NET_ROLE_COLOR: Record<NetRole, string> = {
  power: '#ef4444',
  ground: '#1e293b',
  signal: '#22c55e',
  floating: '#f59e0b',
};

const highlightedPins = computed(() => {
  const set = new Set<string>();
  // Continuity tester: light up the two picked pins' net
  if (continuityMode.value) {
    if (continuityFirstPin.value) for (const ref of netPinsOf(continuityFirstPin.value)) set.add(ref);
    if (continuityResult.value?.connected) {
      for (const ref of netPinsOf(continuityResult.value.a)) set.add(ref);
    } else if (continuityResult.value) {
      set.add(continuityResult.value.a);
      set.add(continuityResult.value.b);
    }
    return set;
  }
  const seed = hoveredPin.value
    ?? (hoveredWireId.value ? props.wires.find(w => w.id === hoveredWireId.value)?.from : null)
    ?? null;
  if (!seed) return set;
  for (const ref of netPinsOf(seed)) set.add(ref);
  return set;
});

// ---- Minimap (#23) ----
const MINIMAP_W = 150;
const MINIMAP_H = 100;
const minimap = computed(() => {
  if (props.parts.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of props.parts) {
    const b = getPartWorldBounds(p);
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  }
  const pad = 40;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const scale = Math.min(MINIMAP_W / bw, MINIMAP_H / bh);
  const area = freeArea() ?? { x: 0, y: 0, width: 800, height: 600 };
  const viewLeft = (area.x - pan.value.x) / zoom.value;
  const viewTop = (area.y - pan.value.y) / zoom.value;
  // Everything is in view and there is little room: it would only cover the circuit.
  const allSeen = viewLeft <= minX + pad && viewTop <= minY + pad && viewLeft + area.width / zoom.value >= maxX - pad && viewTop + area.height / zoom.value >= maxY - pad;
  if (allSeen && area.width < 640) return null;
  return {
    minX, minY, scale,
    width: bw * scale,
    height: bh * scale,
    parts: props.parts.map((p) => {
      const b = getPartWorldBounds(p);
      return { id: p.id, x: (b.x - minX) * scale, y: (b.y - minY) * scale, w: b.w * scale, h: b.h * scale };
    }),
    view: {
      x: (viewLeft - minX) * scale,
      y: (viewTop - minY) * scale,
      w: (area.width / zoom.value) * scale,
      h: (area.height / zoom.value) * scale,
    },
  };
});

/** What the minimap takes in the top right corner of the free part, for what is shown there too. */
const minimapWidth = computed(() => (minimap.value && !props.bare ? Math.ceil(minimap.value.width) + 18 : 0));

function onMinimapClick(ev: MouseEvent) {
  const mm = minimap.value;
  if (!mm) return;
  const box = (ev.currentTarget as SVGElement).getBoundingClientRect();
  const mx = ev.clientX - box.left;
  const my = ev.clientY - box.top;
  const worldX = mx / mm.scale + mm.minX;
  const worldY = my / mm.scale + mm.minY;
  const area = freeArea();
  if (!area) return;
  held = null;
  centreOn(area, worldX, worldY);
}

/** Wires connecting the same two points (duplicates / overlapping traces). */
const overlappingWireIds = computed(() => {
  const seen = new Map<string, string>();
  const dup = new Set<string>();
  for (const w of props.wires) {
    const key = [w.from, w.to].sort().join('~');
    const first = seen.get(key);
    if (first) { dup.add(w.id); dup.add(first); }
    else seen.set(key, w.id);
  }
  return dup;
});

const faultyPins = computed(() => {
  const set = new Set<string>();
  for (const p of props.problems) {
    if (p.pinRef) set.add(p.pinRef);
  }
  return set;
});

const warningPartIds = computed(() => {
  const set = new Set<string>();
  for (const p of props.problems) {
    if (p.partId) set.add(p.partId);
  }
  return set;
});

const hasAnySelection = computed(() => props.selectedPartIds.size > 0 || props.selectedWireIds.size > 0);
const isMultiSelection = computed(() => props.selectedPartIds.size + props.selectedWireIds.size > 1);

const selectedSinglePart = computed(() => {
  if (props.selectedPartIds.size !== 1 || props.selectedWireIds.size > 0) return null;
  const id = Array.from(props.selectedPartIds)[0];
  return props.parts.find(p => p.id === id) ?? null;
});

const selectedSingleWire = computed(() => {
  if (props.selectedWireIds.size !== 1 || props.selectedPartIds.size > 0) return null;
  const id = Array.from(props.selectedWireIds)[0];
  return props.wires.find(w => w.id === id) ?? null;
});

const WITH_SETTINGS: ArduinoPartType[] = ['led', 'led-rgb', 'resistor', 'potentiometer', 'pushbutton', 'servo', 'lcd-1602-i2c', 'battery', 'multimeter', 'switch', 'zener', 'capacitor', 'regulator'];
/** The components set by choosing one of the values they are sold in. */
const VALUES: Partial<Record<ArduinoPartType, { prop: 'volts' | 'uf'; levels: number[]; fr: string; en: string }>> = {
  zener: { prop: 'volts', levels: ZENER_VOLTS, fr: 'Seuil', en: 'Threshold' },
  capacitor: { prop: 'uf', levels: CAPACITOR_UF, fr: 'Capacité', en: 'Capacitance' },
  regulator: { prop: 'volts', levels: REGULATOR_VOLTS, fr: 'Sortie', en: 'Output' },
};
const valueOf = (part: ArduinoPart) => (part.type === 'zener' ? zenerVolts(part) : part.type === 'regulator' ? regulatorVolts(part) : capacitorUf(part));
const hasSettings = computed(() => !!selectedSingleWire.value || (!!selectedSinglePart.value && WITH_SETTINGS.includes(selectedSinglePart.value.type)));

/** The corners of what is selected, in workbench coordinates. */
const selectionBounds = computed(() => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of props.parts) {
    if (!props.selectedPartIds.has(p.id)) continue;
    const b = getPartWorldBounds(p);
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  }
  for (const wire of props.wires) {
    if (!props.selectedWireIds.has(wire.id)) continue;
    for (const [px, py] of wirePoints(wire)) {
      minX = Math.min(minX, px); minY = Math.min(minY, py);
      maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
    }
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY };
});

/** Where the actions on the selection stand: above it, inside the free part. Away while something moves. */
const bubble = computed(() => {
  const bounds = selectionBounds.value;
  if (!bounds || props.bare || props.isRunning || (props.selectedPartIds.size === 0 && !isMultiSelection.value)) return null;
  if (draggingPart.value?.moved || draggingBend.value || draggingWireBody.value || draggingEndpoint.value || pendingWire.value || marquee.value || continuityMode.value || props.ghostDraft) return null;
  const area = freeArea();
  if (!area) return null;
  const within = (value: number, from: number, to: number) => Math.min(Math.max(value, from), Math.max(from, to));
  // Its foot: above the selection, or under it when there is no room above.
  const above = bounds.minY * zoom.value + pan.value.y - 12;
  const y = above >= area.y + 72 ? above : bounds.maxY * zoom.value + pan.value.y + 54;
  return {
    x: within(((bounds.minX + bounds.maxX) / 2) * zoom.value + pan.value.x, area.x + 110, area.x + area.width - 110),
    y: within(y, area.y + 72, area.y + area.height),
  };
});

const paletteGhostPart = computed(() => (paletteGhost.value ? ghostPart(paletteGhost.value) : null));
const replayedPart = computed(() => (props.ghostDraft?.kind === 'part' ? ghostPart(props.ghostDraft) : null));

function ghostPart(ghost: { type: ArduinoPartType; x: number; y: number }): ArduinoPart {
  const cat = getCatalogItem(ghost.type);
  return {
    id: '__ghost__',
    type: ghost.type,
    x: ghost.x,
    y: ghost.y,
    rot: 0,
    props: cat ? { ...cat.defaultProps } : {},
  };
}

const placementPreviews = computed(() => {
  if (paletteGhostPart.value) {
    return getPartPinPlacementPreview(paletteGhostPart.value, props.parts, props.wires);
  }
  if (draggingPart.value && draggingPart.value.moved) {
    const out: ReturnType<typeof getPartPinPlacementPreview> = [];
    for (const id of draggingPart.value.partIds) {
      const p = props.parts.find(x => x.id === id);
      if (p && p.type !== 'arduino-uno' && p.type !== 'breadboard-400') {
        out.push(...getPartPinPlacementPreview(p, props.parts, props.wires));
      }
    }
    return out;
  }
  return [];
});

/** Smart alignment guides shown while dragging parts (left/center/right & top/center/bottom matches). */
const alignGuides = computed<Array<{ type: 'v' | 'h'; pos: number; a: number; b: number }>>(() => {
  const d = draggingPart.value;
  if (!d || !d.moved) return [];
  const draggedIds = new Set(d.partIds);
  let dminX = Infinity, dminY = Infinity, dmaxX = -Infinity, dmaxY = -Infinity;
  for (const id of d.partIds) {
    const p = props.parts.find(x => x.id === id);
    if (!p) continue;
    const b = getPartWorldBounds(p);
    dminX = Math.min(dminX, b.x); dminY = Math.min(dminY, b.y);
    dmaxX = Math.max(dmaxX, b.x + b.w); dmaxY = Math.max(dmaxY, b.y + b.h);
  }
  if (dminX === Infinity) return [];
  const dX = [dminX, (dminX + dmaxX) / 2, dmaxX];
  const dY = [dminY, (dminY + dmaxY) / 2, dmaxY];
  const tol = 3;
  const guides: Array<{ type: 'v' | 'h'; pos: number; a: number; b: number }> = [];
  const seen = new Set<string>();
  for (const other of props.parts) {
    if (draggedIds.has(other.id)) continue;
    const b = getPartWorldBounds(other);
    const oX = [b.x, b.x + b.w / 2, b.x + b.w];
    const oY = [b.y, b.y + b.h / 2, b.y + b.h];
    for (const dx of dX) for (const ox of oX) {
      if (Math.abs(dx - ox) <= tol) {
        const key = `v${Math.round(ox)}`;
        if (!seen.has(key)) { seen.add(key); guides.push({ type: 'v', pos: ox, a: Math.min(dminY, b.y) - 10, b: Math.max(dmaxY, b.y + b.h) + 10 }); }
      }
    }
    for (const dy of dY) for (const oy of oY) {
      if (Math.abs(dy - oy) <= tol) {
        const key = `h${Math.round(oy)}`;
        if (!seen.has(key)) { seen.add(key); guides.push({ type: 'h', pos: oy, a: Math.min(dminX, b.x) - 10, b: Math.max(dmaxX, b.x + b.w) + 10 }); }
      }
    }
  }
  return guides.slice(0, 12);
});

const pendingPinSnap = computed(() => {
  if (!pendingWire.value || !hoveredPin.value) return null;
  const pos = getPinWorldPosition(props.parts, hoveredPin.value);
  if (!pos) return null;
  const valid =
    hoveredPin.value !== pendingWire.value.from &&
    !isPinOccupied(hoveredPin.value);
  return { x: pos.x, y: pos.y, valid };
});

const hoverTooltip = computed(() => {
  if (draggingPart.value || draggingEndpoint.value || draggingBend.value || marquee.value) return null;
  const { ghostPointer, locked } = props;
  if (locked && !ghostPointer) return null;
  const at = locked && ghostPointer ? { x: ghostPointer.x * zoom.value + pan.value.x, y: ghostPointer.y * zoom.value + pan.value.y } : pointerLocal.value;
  const x = Math.min(at.x + 14, (svgRef.value?.clientWidth ?? 800) - room.value.right - 240);
  const y = Math.max(room.value.top + 36, at.y + 14);

  if (hoveredPin.value) {
    const pinRef = hoveredPin.value;
    const [partId, pinName] = pinRef.split(':');
    const occupied = isPinOccupied(pinRef);
    const details: string[] = [];

    if (props.isRunning && partId === 'uno' && pinName && props.pinVoltages[pinName] !== undefined) {
      const v = props.pinVoltages[pinName]!;
      details.push(`${v.toFixed(2)} V (${v >= 3.0 ? 'HIGH' : v <= 1.5 ? 'LOW' : 'MID'})`);
    } else if (!props.isRunning) {
      if (topoHoleHint(pinRef)) {
        details.push(topoHoleHint(pinRef)!);
      } else if (pendingWire.value) {
        details.push(
          occupied
            ? (props.locale === 'fr' ? 'Point occupé (1 fil/point)' : 'Occupied (1 wire/point)')
            : (props.locale === 'fr' ? 'Cliquer pour relier' : 'Click to connect'),
        );
      }
    }
    return {
      x,
      y,
      title: pinRef,
      badge: occupied ? (props.locale === 'fr' ? 'Occupé' : 'Busy') : (props.locale === 'fr' ? 'Libre' : 'Free'),
      badgeClass: occupied ? 'bg-amber-600/80 text-white' : 'bg-emerald-600/80 text-white',
      detail: details.join(' · '),
    };
  }

  if (hoveredPartId.value) {
    const part = props.parts.find(p => p.id === hoveredPartId.value);
    if (!part) return null;
    const partProblems = props.problems.filter(p => p.partId === part.id);
    if (partProblems.length > 0) {
      return {
        x,
        y,
        title: `${part.id} (${part.type})`,
        badge: '!',
        badgeClass: 'bg-amber-500 text-white',
        detail: partProblems.map(p => p.message).join(' · '),
      };
    }
    if (props.isRunning) {
      if (part.type === 'pushbutton') {
        return {
          x,
          y,
          title: part.id,
          badge: null,
          badgeClass: '',
          detail: props.locale === 'fr' ? 'Clic = appuyer · Maj+Clic = verrouiller' : 'Click = press · Shift+Click = latch',
        };
      }
      if (part.type === 'potentiometer') {
        return {
          x,
          y,
          title: part.id,
          badge: `${Math.round((part.props?.value ?? 0.5) * 100)}%`,
          badgeClass: 'bg-primary text-white',
          detail: props.locale === 'fr' ? 'Glisser le bouton pour tourner' : 'Drag knob to rotate',
        };
      }
      if (part.type === 'capacitor' && props.componentVisuals[part.id]?.volts !== undefined) {
        const held = props.componentVisuals[part.id]!.volts!.toFixed(2).replace(/^-0\.00$/, '0.00');
        return { x, y, title: part.id, badge: `${props.locale === 'fr' ? held.replace('.', ',') : held} V`, badgeClass: 'bg-emerald-600 text-white', detail: '' };
      }
      if (['led', 'resistor', 'battery', ...ANALOG_PARTS].includes(part.type) && props.componentVisuals[part.id]?.currentMa !== undefined) {
        const mA = props.componentVisuals[part.id]!.currentMa!;
        return {
          x,
          y,
          title: part.id,
          badge: `${mA.toFixed(1)} mA`,
          badgeClass: part.type === 'led' && mA > 20 ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white',
          detail: '',
        };
      }
    }
  }
  return null;
});

function topoHoleHint(pinRef: string): string | null {
  const insertedPin = topology.value.holeToPartPin.get(pinRef);
  if (insertedPin) {
    return props.locale === 'fr'
      ? `Occupé par ${insertedPin} (utilisez un autre trou de la rangée)`
      : `Occupied by ${insertedPin} (use another hole in same row)`;
  }
  const hole = topology.value.partPinToHole.get(pinRef);
  if (hole) {
    return props.locale === 'fr'
      ? `Enfiché en ${hole} (câblez sur la plaque)`
      : `Inserted in ${hole} (wire via breadboard)`;
  }
  return null;
}

interface InteractiveControl {
  id: string;
  partId: string;
  propKey: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  display: string;
}

const interactiveControls = computed<InteractiveControl[]>(() => {
  const list: InteractiveControl[] = [];
  for (const p of props.parts) {
    if (p.type === 'potentiometer') {
      const v = p.props?.value ?? 0.5;
      list.push({
        id: p.id,
        partId: p.id,
        propKey: 'value',
        label: `${p.id} (Pot)`,
        min: 0,
        max: 1,
        step: 0.01,
        value: v,
        display: `${Math.round(v * 100)}%`,
      });
    } else if (p.type === 'photoresistor') {
      const v = p.props?.light ?? 50;
      list.push({
        id: p.id,
        partId: p.id,
        propKey: 'light',
        label: `${p.id} (LDR)`,
        min: 0,
        max: 100,
        step: 1,
        value: v,
        display: `${Math.round(v)}%`,
      });
    } else if (p.type === 'tmp36') {
      const v = p.props?.tempC ?? 25;
      list.push({
        id: p.id,
        partId: p.id,
        propKey: 'tempC',
        label: `${p.id} (TMP36)`,
        min: -40,
        max: 125,
        step: 1,
        value: v,
        display: `${v}°C`,
      });
    } else if (p.type === 'hc-sr04') {
      const v = p.props?.distanceCm ?? 100;
      list.push({
        id: p.id,
        partId: p.id,
        propKey: 'distanceCm',
        label: `${p.id} (Ultrasons)`,
        min: 2,
        max: 400,
        step: 1,
        value: v,
        display: `${v} cm`,
      });
    }
  }
  return list;
});

/** The dial of a multimeter, or a switch: they can be moved at any time. */
function setOnPart(partId: string, patch: Record<string, number>) {
  if (props.locked) return;
  if (props.isRunning) emit('sensor-change', partId, patch);
  else for (const [key, value] of Object.entries(patch)) emit('update-part-prop', partId, key, value);
}

function onInteractiveSlider(ctrl: InteractiveControl, ev: Event) {
  const num = Number((ev.target as HTMLInputElement).value);
  if (props.isRunning) {
    emit('sensor-change', ctrl.partId, { [ctrl.propKey]: num });
  } else {
    emit('update-part-prop', ctrl.partId, ctrl.propKey, num);
  }
}

function updatePartProp(partId: string, key: string, value: unknown) {
  emit('update-part-prop', partId, key, value);
}

/** A dial or a switch: the page names what is pointed at, a second report would count one press twice. */
const hasOwnName = (ev: PointerEvent) => !!(ev.target as Element | null)?.closest?.('[data-pointer^="dial:"], [data-pointer^="switch:"]');

function reportPointer(ev: PointerEvent) {
  if (!hasOwnName(ev)) emit('pointer-world', clientToWorld(ev.clientX, ev.clientY));
}

/** The visible area, in workbench coordinates: what a course records instead of pixels. */
function getView(): { cx: number; cy: number; w: number; h: number } | null {
  const area = freeArea();
  if (!area) return null;
  const w = area.width / zoom.value;
  const h = area.height / zoom.value;
  return { cx: (area.x - pan.value.x) / zoom.value + w / 2, cy: (area.y - pan.value.y) / zoom.value + h / 2, w, h };
}

/** Puts a point of the workbench in the middle of an area of the screen, at the zoom in use. */
function centreOn(area: { x: number; y: number; width: number; height: number }, worldX: number, worldY: number) {
  pan.value = { x: area.x + area.width / 2 - worldX * zoom.value, y: area.y + area.height / 2 - worldY * zoom.value };
}

/** Shows an area of the workbench whatever the size of this window: centred, and entirely visible. */
function setView(view: { cx: number; cy: number; w: number; h: number }) {
  const area = freeArea();
  if (!area || view.w <= 0 || view.h <= 0) return;
  held = view;
  zoom.value = Math.min(4, Math.max(0.25, Math.min(area.width / view.w, area.height / view.h)));
  centreOn(area, view.cx, view.cy);
}

// A panel is folded, or the dock leaves: what was in the middle stays there.
watch(room, (_, before) => {
  if (held === 'all') return fitToScreen();
  if (held) return setView(held);
  const [from, to] = [freeArea(before), freeArea()];
  if (!from || !to) return;
  centreOn(to, (from.x + from.width / 2 - pan.value.x) / zoom.value, (from.y + from.height / 2 - pan.value.y) / zoom.value);
}, { flush: 'post' });

watch([zoom, pan], () => {
  const view = getView();
  if (view) emit('view-change', view);
});

function clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
  const rect = svgRef.value?.getBoundingClientRect();
  if (!rect) return { x: 0, y: 0 };
  return {
    x: (clientX - rect.left - pan.value.x) / zoom.value,
    y: (clientY - rect.top - pan.value.y) / zoom.value,
  };
}

function worldToGrid(wx: number, wy: number): { x: number; y: number } {
  return {
    x: Math.round(wx / GRID_PX),
    y: Math.round(wy / GRID_PX),
  };
}

function snapOrthogonal(anchor: [number, number], pt: [number, number]): [number, number] {
  const dx = Math.abs(pt[0] - anchor[0]);
  const dy = Math.abs(pt[1] - anchor[1]);
  return dx >= dy ? [pt[0], anchor[1]] : [anchor[0], pt[1]];
}

function zoomBy(factor: number) {
  const view = getView();
  held = null;
  zoom.value = Math.min(4, Math.max(0.25, zoom.value * factor));
  const area = freeArea();
  if (view && area) centreOn(area, view.cx, view.cy);
}

function fitToScreen() {
  const area = freeArea();
  if (!area || props.parts.length === 0) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of props.parts) {
    const b = getPartWorldBounds(p);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  const w = Math.max(200, maxX - minX);
  const h = Math.max(200, maxY - minY);
  const newZoom = Math.min(2.5, Math.max(0.25, Math.min((area.width - 24) / w, (area.height - 76) / h)));
  held = 'all';
  zoom.value = newZoom;
  centreOn(area, minX + w / 2, minY + h / 2);
}

function zoomToBounds(minX: number, minY: number, maxX: number, maxY: number) {
  const area = freeArea();
  if (!area) return;
  const w = Math.max(80, maxX - minX);
  const h = Math.max(80, maxY - minY);
  const newZoom = Math.min(3, Math.max(0.25, Math.min((area.width - 80) / w, (area.height - 100) / h)));
  held = null;
  zoom.value = newZoom;
  centreOn(area, minX + w / 2, minY + h / 2);
}

function zoomToSelection() {
  if (props.selectedPartIds.size === 0 && props.selectedWireIds.size === 0) {
    fitToScreen();
    return;
  }
  const bounds = selectionBounds.value;
  if (bounds) zoomToBounds(bounds.minX - 20, bounds.minY - 20, bounds.maxX + 20, bounds.maxY + 20);
}

function getViewportCenterGrid(): { x: number; y: number } {
  const view = getView();
  return view ? worldToGrid(view.cx, view.cy) : { x: 10, y: -22 };
}

function handleWheel(ev: WheelEvent) {
  held = null;
  if (ev.ctrlKey || ev.metaKey) {
    const factor = ev.deltaY < 0 ? 1.1 : 0.9;
    const rect = svgRef.value?.getBoundingClientRect();
    if (!rect) return;
    const oldZoom = zoom.value;
    const newZoom = Math.min(4, Math.max(0.25, oldZoom * factor));
    const cx = ev.clientX - rect.left;
    const cy = ev.clientY - rect.top;
    pan.value = {
      x: cx - ((cx - pan.value.x) / oldZoom) * newZoom,
      y: cy - ((cy - pan.value.y) / oldZoom) * newZoom,
    };
    zoom.value = newZoom;
  } else {
    pan.value = {
      x: pan.value.x - ev.deltaX,
      y: pan.value.y - ev.deltaY,
    };
  }
}

function autoWireColor(fromRef: string): string {
  const pin = fromRef.split(':')[1] ?? '';
  if (pin === '5V' || pin === '3.3V' || pin.startsWith('tp') || pin.startsWith('bp')) {
    return '#ef4444';
  }
  if (pin.startsWith('GND') || pin.startsWith('tn') || pin.startsWith('bn')) {
    return '#111827';
  }
  const c = WIRE_PALETTE[wireColorCursor.value % WIRE_PALETTE.length]!;
  wireColorCursor.value++;
  return c;
}

function handlePinClick(pinRef: string, _ev: MouseEvent) {
  if (props.isRunning || suppressNextPinClick.value || isPanMode.value) return;
  if (draggingEndpoint.value) return;
  if (continuityMode.value) { pickContinuityPin(pinRef); return; }

  if (!pendingWire.value) {
    if (isPinOccupied(pinRef)) {
      toast.add({
        title: props.locale === 'fr' ? 'Point déjà occupé' : 'Point occupied',
        description: props.locale === 'fr'
          ? 'Règle « un fil par point » : utilisez un autre trou de la même rangée ou un rail.'
          : 'One wire per point rule: use another hole in the same row or a rail.',
        color: 'warning',
      });
      return;
    }
    pendingWire.value = {
      from: pinRef,
      color: autoWireColor(pinRef),
      bends: [],
    };
    return;
  }

  if (pendingWire.value.from === pinRef) {
    pendingWire.value = null;
    return;
  }

  if (isPinOccupied(pinRef)) {
    toast.add({
      title: props.locale === 'fr' ? 'Point de destination occupé' : 'Target point occupied',
      color: 'warning',
    });
    return;
  }

  emit('add-wire', pendingWire.value.from, pinRef, pendingWire.value.color, pendingWire.value.bends);
  pendingWire.value = null;
}

function cancelWire() {
  pendingWire.value = null;
}

function handleCanvasRightClick() {
  if (pendingWire.value) {
    if (pendingWire.value.bends.length > 0) {
      pendingWire.value.bends.pop();
    } else {
      pendingWire.value = null;
    }
    return;
  }
  contextMenu.value = null;
}

function menuPos(ev: MouseEvent): { x: number; y: number } {
  const { x, y } = clientToWorld(ev.clientX, ev.clientY);
  return { x: Math.round(x), y: Math.round(y) };
}

function openPartContextMenu(part: ArduinoPart, ev: MouseEvent) {
  if (props.isRunning || pendingWire.value || continuityMode.value) return;
  if (!props.selectedPartIds.has(part.id)) emit('select-selection', [part.id], []);
  const p = menuPos(ev);
  contextMenu.value = { x: p.x, y: p.y, kind: 'part', id: part.id };
}

function openWireContextMenu(wire: ArduinoWire, ev: MouseEvent) {
  if (props.isRunning || pendingWire.value || continuityMode.value) return;
  if (!props.selectedWireIds.has(wire.id)) emit('select-selection', [], [wire.id]);
  const p = menuPos(ev);
  contextMenu.value = { x: p.x, y: p.y, kind: 'wire', id: wire.id };
}

function ctxRotate(ccw = false) {
  if (ccw) emit('rotate-selected-ccw');
  else emit('rotate-selected');
  contextMenu.value = null;
}
const ctxPartLocked = computed(() => props.parts.find(p => p.id === contextMenu.value?.id)?.props?.locked ?? false);
function ctxDuplicate() { emit('duplicate-selected'); contextMenu.value = null; }
function ctxDelete() { emit('delete-selected'); contextMenu.value = null; }
function ctxToggleLock() {
  const part = props.parts.find(p => p.id === contextMenu.value?.id);
  if (part) emit('update-part-prop', part.id, 'locked', !part.props?.locked);
  contextMenu.value = null;
}
function ctxClearBends() {
  if (contextMenu.value) emit('update-wire-bends', contextMenu.value.id, [], true);
  contextMenu.value = null;
}
function ctxWireColor(color: string) {
  if (contextMenu.value) emit('update-wire-color', contextMenu.value.id, color);
  contextMenu.value = null;
}

function pointerDist(): number {
  const pts = Array.from(activePointers.values());
  if (pts.length < 2) return 0;
  return Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y);
}

/** Capture-phase: tracks every pointer (even those starting on a part) for pinch-zoom. */
function onPointerDownCapture(ev: PointerEvent) {
  activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (activePointers.size === 1 && !hasOwnName(ev)) emit('pointer-press', clientToWorld(ev.clientX, ev.clientY));
  if (activePointers.size === 2) {
    // Second finger: abandon any single-pointer interaction and begin pinch
    draggingPart.value = null;
    draggingBend.value = null;
    draggingWireBody.value = null;
    draggingEndpoint.value = null;
    marquee.value = null;
    isPanning.value = false;
    wireDragFrom.value = null;
    isPinching.value = true;
    pinchStartDist = pointerDist();
    pinchStartZoom = zoom.value;
    const rect = svgRef.value?.getBoundingClientRect();
    const pts = Array.from(activePointers.values());
    pinchCenterLocal = {
      x: (pts[0]!.x + pts[1]!.x) / 2 - (rect?.left ?? 0),
      y: (pts[0]!.y + pts[1]!.y) / 2 - (rect?.top ?? 0),
    };
  }
}

function onPinPointerDown(pinRef: string, ev: PointerEvent) {
  if (props.isRunning || isPanMode.value || pendingWire.value || continuityMode.value) return;
  wireDragFrom.value = pinRef;
  wireDragStartClient = { x: ev.clientX, y: ev.clientY };
}

/** Finds the pin ref under a screen point (used to resolve the wire target on touch release). */
function pinAtClient(clientX: number, clientY: number): string | null {
  const el = document.elementFromPoint(clientX, clientY) as Element | null;
  return el?.closest('[data-pin]')?.getAttribute('data-pin') ?? null;
}

function handleCanvasPointerDown(ev: PointerEvent) {
  if (isPinching.value) return;
  const world = clientToWorld(ev.clientX, ev.clientY);

  if (pendingWire.value && ev.button === 0) {
    const g = worldToGrid(world.x, world.y);
    let nextBend: [number, number] = [g.x, g.y];
    if (ev.shiftKey) {
      const last = pendingWire.value.bends[pendingWire.value.bends.length - 1]
        ?? (() => {
          const fp = getPinWorldPosition(props.parts, pendingWire.value!.from);
          return fp ? [fp.x, fp.y] as [number, number] : nextBend;
        })();
      nextBend = snapOrthogonal(last, nextBend);
    }
    pendingWire.value.bends.push(nextBend);
    return;
  }

  if (ev.button === 1 || (ev.button === 0 && (ev.altKey || isPanMode.value))) {
    isPanning.value = true;
    panStart.value = { x: ev.clientX - pan.value.x, y: ev.clientY - pan.value.y };
    return;
  }

  if (ev.button === 0) {
    if (!ev.shiftKey) emit('select-selection', [], []);
    if (!props.isRunning) {
      marquee.value = { x1: world.x, y1: world.y, x2: world.x, y2: world.y };
    } else {
      isPanning.value = true;
      panStart.value = { x: ev.clientX - pan.value.x, y: ev.clientY - pan.value.y };
    }
  }
}

function handlePartMouseDown(part: ArduinoPart, ev: MouseEvent) {
  if (props.isRunning || pendingWire.value || isPanMode.value) return;

  if (ev.shiftKey) {
    const nextParts = new Set(props.selectedPartIds);
    if (nextParts.has(part.id)) nextParts.delete(part.id);
    else nextParts.add(part.id);
    emit('select-selection', Array.from(nextParts), Array.from(props.selectedWireIds));
  } else if (!props.selectedPartIds.has(part.id)) {
    emit('select-selection', [part.id], []);
  }

  // Locked parts can be selected but not dragged.
  if (part.props?.locked) return;

  const world = clientToWorld(ev.clientX, ev.clientY);
  const startGrid = worldToGrid(world.x, world.y);

  // Determine moved group (if breadboard moved, carry snapped-in components)
  const activeSelection = props.selectedPartIds.has(part.id) ? props.selectedPartIds : new Set([part.id]);
  const moveIds = new Set(activeSelection);
  for (const id of Array.from(moveIds)) {
    const p = props.parts.find(x => x.id === id);
    if (p?.type === 'breadboard-400') {
      for (const [holeRef, pinRef] of topology.value.holeToPartPin.entries()) {
        if (holeRef.startsWith(`${p.id}:`)) {
          moveIds.add(pinRef.split(':')[0]!);
        }
      }
    }
  }

  const initialPositions = new Map<string, { x: number; y: number }>();
  for (const id of moveIds) {
    const p = props.parts.find(x => x.id === id);
    if (p) initialPositions.set(id, { x: p.x, y: p.y });
  }

  draggingPart.value = {
    partIds: Array.from(moveIds),
    startWorldGrid: startGrid,
    initialPositions,
    moved: false,
  };
}

function handleWireMouseDown(wire: ArduinoWire, ev: MouseEvent) {
  if (props.isRunning || pendingWire.value || isPanMode.value || ev.button !== 0) return;
  if (ev.shiftKey) {
    const nextWires = new Set(props.selectedWireIds);
    if (nextWires.has(wire.id)) nextWires.delete(wire.id);
    else nextWires.add(wire.id);
    emit('select-selection', Array.from(props.selectedPartIds), Array.from(nextWires));
    return;
  }
  if (!props.selectedWireIds.has(wire.id)) {
    emit('select-selection', [], [wire.id]);
  }
  const world = clientToWorld(ev.clientX, ev.clientY);
  const startGrid = worldToGrid(world.x, world.y);
  draggingWireBody.value = {
    wireId: wire.id,
    startGrid,
    initialBends: wire.bends.map(b => [b[0], b[1]] as [number, number]),
    insertedBendIdx: null,
    moved: false,
  };
}

function handleWireDoubleClick(wire: ArduinoWire, ev: MouseEvent) {
  if (props.isRunning || pendingWire.value) return;
  emit('select-selection', [], [wire.id]);
  const world = clientToWorld(ev.clientX, ev.clientY);
  const g = worldToGrid(world.x, world.y);
  const insertAt = findClosestSegmentIndex(wire, world.x, world.y);
  const next = wire.bends.map(b => [b[0], b[1]] as [number, number]);
  next.splice(insertAt, 0, [g.x, g.y]);
  emit('update-wire-bends', wire.id, next, true);
}

function startDragBend(wire: ArduinoWire, index: number, ev: MouseEvent) {
  if (props.isRunning || ev.button !== 0) return;
  draggingBend.value = { wireId: wire.id, index, moved: false };
}

function startDragNewBend(wire: ArduinoWire, segmentIdx: number, ev: MouseEvent) {
  if (props.isRunning || ev.button !== 0) return;
  const world = clientToWorld(ev.clientX, ev.clientY);
  const g = worldToGrid(world.x, world.y);
  const next = wire.bends.map(b => [b[0], b[1]] as [number, number]);
  next.splice(segmentIdx, 0, [g.x, g.y]);
  emit('update-wire-bends', wire.id, next, false);
  draggingBend.value = { wireId: wire.id, index: segmentIdx, moved: true };
}

function removeBend(wire: ArduinoWire, index: number) {
  if (props.isRunning) return;
  const next = wire.bends.filter((_, i) => i !== index).map(b => [b[0], b[1]] as [number, number]);
  emit('update-wire-bends', wire.id, next, true);
}

function startDragEndpoint(wire: ArduinoWire, end: 'from' | 'to', ev: MouseEvent) {
  if (props.isRunning || ev.button !== 0) return;
  const world = clientToWorld(ev.clientX, ev.clientY);
  draggingEndpoint.value = {
    wireId: wire.id,
    end,
    worldX: world.x,
    worldY: world.y,
    snapCandidate: null,
  };
}

function findNearestPin(wx: number, wy: number, wire: ArduinoWire, end: 'from' | 'to') {
  const otherEnd = end === 'from' ? wire.to : wire.from;
  const maxDist = 0.85 * GRID_PX;
  let bestFree: { ref: string; x: number; y: number; valid: boolean; dist: number } | null = null;
  let bestAny: { ref: string; x: number; y: number; valid: boolean; dist: number } | null = null;

  for (const part of props.parts) {
    for (const wp of getPartPinWorldPositions(part)) {
      const dist = Math.hypot(wp.wx * GRID_PX - wx, wp.wy * GRID_PX - wy);
      if (dist > maxDist || wp.ref === otherEnd) continue;
      const valid = !isPinOccupied(wp.ref, wire.id);
      if (valid && (!bestFree || dist < bestFree.dist)) {
        bestFree = { ref: wp.ref, x: wp.wx, y: wp.wy, valid: true, dist };
      }
      if (!bestAny || dist < bestAny.dist) {
        bestAny = { ref: wp.ref, x: wp.wx, y: wp.wy, valid, dist };
      }
    }
  }
  const chosen = bestFree ?? bestAny;
  return chosen ? { ref: chosen.ref, x: chosen.x, y: chosen.y, valid: chosen.valid } : null;
}

function handleCanvasPointerMove(ev: PointerEvent) {
  if (activePointers.has(ev.pointerId)) {
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  }

  // Pinch-zoom + two-finger pan
  if (isPinching.value && activePointers.size >= 2) {
    const dist = pointerDist();
    const rect = svgRef.value?.getBoundingClientRect();
    const pts = Array.from(activePointers.values());
    const midX = (pts[0]!.x + pts[1]!.x) / 2 - (rect?.left ?? 0);
    const midY = (pts[0]!.y + pts[1]!.y) / 2 - (rect?.top ?? 0);
    if (pinchStartDist > 0 && dist > 0) {
      const oldZoom = zoom.value;
      const newZoom = Math.min(4, Math.max(0.25, pinchStartZoom * (dist / pinchStartDist)));
      const prev = pinchCenterLocal;
      // Zoom around the previous midpoint, then translate by the midpoint movement.
      pan.value = {
        x: prev.x - ((prev.x - pan.value.x) / oldZoom) * newZoom + (midX - prev.x),
        y: prev.y - ((prev.y - pan.value.y) / oldZoom) * newZoom + (midY - prev.y),
      };
      zoom.value = newZoom;
    }
    pinchCenterLocal = { x: midX, y: midY };
    return;
  }

  const rect = svgRef.value?.getBoundingClientRect();
  if (rect) {
    pointerLocal.value = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }
  shiftHeld.value = ev.shiftKey;
  const world = clientToWorld(ev.clientX, ev.clientY);
  mouseWorld.value = world;

  // Drag-to-wire: once the pointer leaves the source pin, start the pending wire
  if (wireDragFrom.value && !pendingWire.value) {
    const moved = Math.hypot(ev.clientX - wireDragStartClient.x, ev.clientY - wireDragStartClient.y);
    if (moved > 5) {
      if (isPinOccupied(wireDragFrom.value)) {
        wireDragFrom.value = null;
      } else {
        pendingWire.value = { from: wireDragFrom.value, color: autoWireColor(wireDragFrom.value), bends: [] };
      }
    }
  }

  if (isPanning.value) {
    held = null;
    pan.value = { x: ev.clientX - panStart.value.x, y: ev.clientY - panStart.value.y };
    return;
  }

  if (draggingEndpoint.value) {
    const w = props.wires.find(x => x.id === draggingEndpoint.value!.wireId);
    if (w) {
      const snap = findNearestPin(world.x, world.y, w, draggingEndpoint.value.end);
      draggingEndpoint.value.worldX = snap ? snap.x * GRID_PX : world.x;
      draggingEndpoint.value.worldY = snap ? snap.y * GRID_PX : world.y;
      draggingEndpoint.value.snapCandidate = snap;
    }
    return;
  }

  if (draggingBend.value) {
    const g = worldToGrid(world.x, world.y);
    const w = props.wires.find(x => x.id === draggingBend.value!.wireId);
    if (w) {
      let nextPt: [number, number] = [g.x, g.y];
      if (ev.shiftKey) {
        const pts = wirePoints(w);
        const prevPt = pts[draggingBend.value.index];
        if (prevPt) {
          nextPt = snapOrthogonal([Math.round(prevPt[0] / GRID_PX), Math.round(prevPt[1] / GRID_PX)], nextPt);
        }
      }
      const cur = w.bends[draggingBend.value.index];
      if (!cur || cur[0] !== nextPt[0] || cur[1] !== nextPt[1]) {
        draggingBend.value.moved = true;
        const next = w.bends.map(b => [b[0], b[1]] as [number, number]);
        next[draggingBend.value.index] = nextPt;
        emit('update-wire-bends', w.id, next, false);
      }
    }
    return;
  }

  if (draggingWireBody.value) {
    const curGrid = worldToGrid(world.x, world.y);
    const dx = curGrid.x - draggingWireBody.value.startGrid.x;
    const dy = curGrid.y - draggingWireBody.value.startGrid.y;
    if (dx !== 0 || dy !== 0) {
      const w = props.wires.find(x => x.id === draggingWireBody.value!.wireId);
      if (w) {
        draggingWireBody.value.moved = true;
        if (draggingWireBody.value.initialBends.length > 0) {
          const next = draggingWireBody.value.initialBends.map(
            ([bx, by]) => [bx + dx, by + dy] as [number, number],
          );
          emit('update-wire-bends', w.id, next, false);
        } else {
          const insertIdx = draggingWireBody.value.insertedBendIdx ?? findClosestSegmentIndex(w, world.x, world.y);
          draggingWireBody.value.insertedBendIdx = insertIdx;
          emit('update-wire-bends', w.id, [[curGrid.x, curGrid.y]], false);
        }
      }
    }
    return;
  }

  if (draggingPart.value) {
    const curGrid = worldToGrid(world.x, world.y);
    const dx = curGrid.x - draggingPart.value.startWorldGrid.x;
    const dy = curGrid.y - draggingPart.value.startWorldGrid.y;
    if (dx !== 0 || dy !== 0) {
      draggingPart.value.moved = true;
      const deltas = draggingPart.value.partIds.map((id) => {
        const init = draggingPart.value!.initialPositions.get(id)!;
        return { id, x: init.x + dx, y: init.y + dy };
      });
      emit('move-parts', deltas, false);
    }
    return;
  }

  if (marquee.value) marquee.value = { ...marquee.value, x2: world.x, y2: world.y };
}

function handleCanvasPointerUp(ev: PointerEvent) {
  activePointers.delete(ev.pointerId);
  if (isPinching.value) {
    if (activePointers.size < 2) isPinching.value = false;
    return;
  }

  // Drag-to-wire completion
  if (wireDragFrom.value) {
    wireDragFrom.value = null;
    if (pendingWire.value) {
      const target = hoveredPin.value ?? pinAtClient(ev.clientX, ev.clientY);
      if (target && target !== pendingWire.value.from && !isPinOccupied(target)) {
        emit('add-wire', pendingWire.value.from, target, pendingWire.value.color, pendingWire.value.bends);
      }
      pendingWire.value = null;
      suppressNextPinClick.value = true;
      setTimeout(() => { suppressNextPinClick.value = false; }, 0);
      return;
    }
  }

  isPanning.value = false;

  if (draggingEndpoint.value) {
    const { wireId, end, snapCandidate } = draggingEndpoint.value;
    if (snapCandidate) {
      if (snapCandidate.valid) {
        emit('update-wire-endpoint', wireId, end, snapCandidate.ref);
      } else {
        toast.add({
          title: props.locale === 'fr' ? 'Point déjà occupé' : 'Point occupied',
          description: props.locale === 'fr'
            ? 'Règle « un fil par point » : choisissez un autre trou ou broche libre.'
            : 'One wire per point rule: choose another free hole or pin.',
          color: 'warning',
        });
      }
    }
    draggingEndpoint.value = null;
    suppressNextPinClick.value = true;
    setTimeout(() => { suppressNextPinClick.value = false; }, 0);
  }

  if (draggingBend.value) {
    const { wireId, moved } = draggingBend.value;
    if (moved) {
      const w = props.wires.find(x => x.id === wireId);
      if (w) emit('update-wire-bends', w.id, w.bends, true);
    }
    draggingBend.value = null;
  }

  if (draggingWireBody.value) {
    const { wireId, moved } = draggingWireBody.value;
    if (moved) {
      const w = props.wires.find(x => x.id === wireId);
      if (w) emit('update-wire-bends', w.id, w.bends, true);
    }
    draggingWireBody.value = null;
  }

  if (draggingPart.value) {
    if (draggingPart.value.moved) {
      const world = clientToWorld(ev.clientX, ev.clientY);
      const curGrid = worldToGrid(world.x, world.y);
      const dx = curGrid.x - draggingPart.value.startWorldGrid.x;
      const dy = curGrid.y - draggingPart.value.startWorldGrid.y;
      const deltas = draggingPart.value.partIds.map((id) => {
        const init = draggingPart.value!.initialPositions.get(id)!;
        return { id, x: init.x + dx, y: init.y + dy };
      });
      emit('move-parts', deltas, true);
    }
    draggingPart.value = null;
  }

  if (marquee.value) {
    const minX = Math.min(marquee.value.x1, marquee.value.x2);
    const maxX = Math.max(marquee.value.x1, marquee.value.x2);
    const minY = Math.min(marquee.value.y1, marquee.value.y2);
    const maxY = Math.max(marquee.value.y1, marquee.value.y2);
    if (maxX - minX > 8 && maxY - minY > 8) {
      const hitParts = props.parts
        .filter((p) => {
          const b = getPartWorldBounds(p);
          return b.x <= maxX && b.x + b.w >= minX && b.y <= maxY && b.y + b.h >= minY;
        })
        .map(p => p.id);

      const hitWires = props.wires
        .filter(w => wireIntersectsRect(w, minX, minY, maxX, maxY))
        .map(w => w.id);

      if (ev.shiftKey) {
        const mergedParts = new Set([...props.selectedPartIds, ...hitParts]);
        const mergedWires = new Set([...props.selectedWireIds, ...hitWires]);
        emit('select-selection', Array.from(mergedParts), Array.from(mergedWires));
      } else {
        emit('select-selection', hitParts, hitWires);
      }
    }
    marquee.value = null;
  }
}

function wireIntersectsRect(wire: ArduinoWire, minX: number, minY: number, maxX: number, maxY: number): boolean {
  const pts = wirePoints(wire);
  for (const [px, py] of pts) {
    if (px >= minX && px <= maxX && py >= minY && py <= maxY) return true;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    if (mx >= minX && mx <= maxX && my >= minY && my <= maxY) return true;
  }
  return false;
}

function handleDragOverFromPalette(ev: DragEvent) {
  if (props.isRunning || !props.draggingPaletteType) return;
  const world = clientToWorld(ev.clientX, ev.clientY);
  // The browser sends no pointer event while something is dragged.
  emit('pointer-world', world);
  const g = worldToGrid(world.x, world.y);
  paletteGhost.value = { type: props.draggingPaletteType, x: g.x, y: g.y };
}

/** The drag also "leaves" at each element it passes over inside the workbench: only the way out counts. */
function handleDragLeave(ev: DragEvent) {
  if (!svgRef.value?.contains(ev.relatedTarget as Node | null)) paletteGhost.value = null;
}

function handleDropFromPalette(ev: DragEvent) {
  paletteGhost.value = null;
  if (props.isRunning) return;
  const type = (ev.dataTransfer?.getData('application/x-arduino-part') || props.draggingPaletteType || '') as Exclude<ArduinoPartType, 'arduino-uno'> | '';
  if (!type) return;
  const world = clientToWorld(ev.clientX, ev.clientY);
  const g = worldToGrid(world.x, world.y);
  emit('add-part', type, g.x, g.y);
}

function wirePoints(wire: ArduinoWire): [number, number][] {
  const from = getPinWorldPosition(props.parts, wire.from);
  const to = getPinWorldPosition(props.parts, wire.to);
  if (!from || !to) return [];
  const startPt: [number, number] = (draggingEndpoint.value?.wireId === wire.id && draggingEndpoint.value.end === 'from')
    ? [draggingEndpoint.value.worldX, draggingEndpoint.value.worldY]
    : [from.x * GRID_PX, from.y * GRID_PX];
  const endPt: [number, number] = (draggingEndpoint.value?.wireId === wire.id && draggingEndpoint.value.end === 'to')
    ? [draggingEndpoint.value.worldX, draggingEndpoint.value.worldY]
    : [to.x * GRID_PX, to.y * GRID_PX];
  return [
    startPt,
    ...wire.bends.map(([bx, by]) => [bx * GRID_PX, by * GRID_PX] as [number, number]),
    endPt,
  ];
}

function wireDisplayPath(wire: ArduinoWire): string {
  return pathThrough(wirePoints(wire));
}

function pathThrough(pts: [number, number][]): string {
  return pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
}

function wireEndpoints(wire: ArduinoWire): Array<{ end: 'from' | 'to'; x: number; y: number }> {
  const pts = wirePoints(wire);
  if (pts.length < 2) return [];
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  return [
    { end: 'from', x: first[0], y: first[1] },
    { end: 'to', x: last[0], y: last[1] },
  ];
}

function wireMidpoints(wire: ArduinoWire): [number, number][] {
  const pts = wirePoints(wire);
  const mids: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    mids.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  return mids;
}

function wireLabelPos(wire: ArduinoWire): { x: number; y: number } | null {
  const mids = wireMidpoints(wire);
  if (mids.length === 0) return null;
  const mid = mids[Math.floor(mids.length / 2)]!;
  return { x: mid[0], y: mid[1] };
}

function findClosestSegmentIndex(wire: ArduinoWire, wx: number, wy: number): number {
  const pts = wirePoints(wire);
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[i + 1]!;
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, ((wx - ax) * abx + (wy - ay) * aby) / lenSq));
    const px = ax + t * abx;
    const py = ay + t * aby;
    const d = Math.hypot(wx - px, wy - py);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

const pendingWirePoints = computed<[number, number][]>(() => {
  if (!pendingWire.value) return [];
  const from = getPinWorldPosition(props.parts, pendingWire.value.from);
  if (!from) return [];
  const tailGrid = worldToGrid(mouseWorld.value.x, mouseWorld.value.y);
  let tailPx: [number, number] = [mouseWorld.value.x, mouseWorld.value.y];
  if (shiftHeld.value) {
    const last = pendingWire.value.bends[pendingWire.value.bends.length - 1] ?? [from.x, from.y];
    const snapped = snapOrthogonal(last, [tailGrid.x, tailGrid.y]);
    tailPx = [snapped[0] * GRID_PX, snapped[1] * GRID_PX];
  }
  return [
    [from.x * GRID_PX, from.y * GRID_PX],
    ...pendingWire.value.bends.map(([bx, by]) => [bx * GRID_PX, by * GRID_PX] as [number, number]),
    tailPx,
  ];
});
const pendingWirePath = computed(() => pathThrough(pendingWirePoints.value));

/** What is being placed, for the recording of a course. */
const draft = computed<CourseDraft | null>(() => {
  const wireDraft = (color: string, pts: [number, number][]): CourseDraft =>
    ({ kind: 'wire', color, pts: pts.map(([x, y]) => [Math.round(x), Math.round(y)]) });
  if (pendingWire.value && pendingWirePoints.value.length > 0) return wireDraft(pendingWire.value.color, pendingWirePoints.value);
  const moved = draggingEndpoint.value && props.wires.find(wire => wire.id === draggingEndpoint.value!.wireId);
  if (moved) return wireDraft(moved.color, wirePoints(moved));
  if (paletteGhost.value) return { kind: 'part', ...paletteGhost.value };
  return null;
});
watch(draft, next => emit('draft-change', next));

function handleKeyDown(ev: KeyboardEvent) {
  if (ev.key === 'Shift') shiftHeld.value = true;
  const target = ev.target as HTMLElement | null;
  const inInput = target && (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    Boolean(target.closest('.monaco-editor'))
  );
  if (!inInput && ev.code === 'Space') {
    ev.preventDefault();
    spaceHeld.value = true;
  }
  if (!inInput && !pendingWire.value && (ev.key === 'f' || ev.key === 'F') && !ev.metaKey && !ev.ctrlKey) {
    ev.preventDefault();
    zoomToSelection();
  }
  if (!inInput && !pendingWire.value && !ev.metaKey && !ev.ctrlKey) {
    if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); zoomBy(1.15); }
    else if (ev.key === '-' || ev.key === '_') { ev.preventDefault(); zoomBy(0.85); }
    else if (ev.key === '0') { ev.preventDefault(); fitToScreen(); }
  }
  if (pendingWire.value) {
    if (ev.key === 'Escape') {
      pendingWire.value = null;
    } else if (ev.key === 'Backspace') {
      ev.preventDefault();
      if (pendingWire.value.bends.length > 0) {
        pendingWire.value.bends.pop();
      } else {
        pendingWire.value = null;
      }
    }
  }
}

function handleKeyUp(ev: KeyboardEvent) {
  if (ev.key === 'Shift') shiftHeld.value = false;
  if (ev.code === 'Space') spaceHeld.value = false;
}

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  // Pointer move/up on window so touch drags keep tracking outside the SVG.
  window.addEventListener('pointermove', handleCanvasPointerMove);
  window.addEventListener('pointerup', handleCanvasPointerUp);
  window.addEventListener('pointercancel', handleCanvasPointerUp);
  nextTick(() => fitToScreen());
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
  window.removeEventListener('keyup', handleKeyUp);
  window.removeEventListener('pointermove', handleCanvasPointerMove);
  window.removeEventListener('pointerup', handleCanvasPointerUp);
  window.removeEventListener('pointercancel', handleCanvasPointerUp);
});

/** Serializes the montage to a standalone, normalized SVG string for PNG/SVG export. */
function exportSvgMarkup(dark = false): string | null {
  const svg = svgRef.value;
  if (!svg || props.parts.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of props.parts) {
    const b = getPartWorldBounds(p);
    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
  }
  for (const wire of props.wires) {
    for (const [px, py] of wirePoints(wire)) {
      minX = Math.min(minX, px); minY = Math.min(minY, py);
      maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
    }
  }
  if (minX === Infinity) return null;
  const pad = 24;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const w = Math.round(maxX - minX);
  const h = Math.round(maxY - minY);

  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('class');
  clone.removeAttribute('style');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.setAttribute('viewBox', `${minX} ${minY} ${w} ${h}`);
  const g = clone.querySelector('g');
  if (g) g.setAttribute('transform', 'translate(0,0) scale(1)');
  // Opaque background + remove the infinite grid rect (first rect in the group)
  const gridRect = g?.querySelector('rect');
  gridRect?.remove();
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('x', String(minX));
  bg.setAttribute('y', String(minY));
  bg.setAttribute('width', String(w));
  bg.setAttribute('height', String(h));
  bg.setAttribute('fill', dark ? '#0f172a' : '#f1f5f9');
  g?.insertBefore(bg, g.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

// ---- Continuity tester (#16) ----
function toggleContinuityMode() {
  probe.value = probe.value ? null : { a: null, b: null };
  if (probe.value) pendingWire.value = null;
}

function pickContinuityPin(pinRef: string) {
  const first = continuityFirstPin.value;
  if (pinRef === first) probe.value = { a: null, b: null };
  else probe.value = first ? { a: first, b: pinRef } : { a: pinRef, b: null };
}

// ---- Auto-route / tidy wires (#18) ----
function autoRouteWires() {
  if (props.isRunning) return;
  for (const wire of props.wires) {
    const from = getPinWorldPosition(props.parts, wire.from);
    const to = getPinWorldPosition(props.parts, wire.to);
    if (!from || !to) continue;
    if (from.x === to.x || from.y === to.y) {
      if (wire.bends.length > 0) emit('update-wire-bends', wire.id, [], true);
    } else {
      // Single right-angle elbow: horizontal then vertical
      emit('update-wire-bends', wire.id, [[to.x, from.y]], true);
    }
  }
  toast.add({
    title: props.locale === 'fr' ? 'Fils rangés' : 'Wires tidied',
    color: 'success',
  });
}

defineExpose({ fitToScreen, getViewportCenterGrid, zoomToSelection, exportSvgMarkup, getView, setView, minimapWidth });
</script>

<style scoped>
/* A course holds twenty positions a second: the pointer glides from one to the next. */
.arduino-ghost-pointer {
  transition: transform 50ms linear;
}
@media (prefers-reduced-motion: reduce) {
  .arduino-ghost-pointer { transition: none; }
}
.arduino-current-flow {
  animation: arduino-flow 0.55s linear infinite;
}
.arduino-current-flow.is-back {
  animation-direction: reverse;
}
@keyframes arduino-flow {
  to { stroke-dashoffset: -20; }
}
</style>
