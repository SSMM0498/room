<template>
  <div class="relative h-dvh w-screen flex flex-col overflow-hidden bg-page text-default">
    <!-- Under 1024 px a course can be watched, but the workshop needs a computer. -->
    <div v-if="!inCourse" class="lg:hidden fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center bg-white dark:bg-gray-950">
      <template v-if="openingCourse">
        <Icon name="i-heroicons-arrow-path" class="size-8 text-primary mb-3 animate-spin" />
        <p class="text-sm text-gray-600 dark:text-gray-400">{{ uiLocale === 'fr' ? 'Ouverture du cours…' : 'Opening the course…' }}</p>
      </template>
      <template v-else>
      <Icon name="i-heroicons-computer-desktop" class="size-12 text-primary mb-3" />
      <h1 class="text-lg font-bold mb-2">
        {{ uiLocale === 'fr' ? 'Atelier conçu pour ordinateur' : 'Desktop Browser Required' }}
      </h1>
      <p class="text-sm text-gray-600 dark:text-gray-400 max-w-md mb-4">
        {{ uiLocale === 'fr'
          ? 'Câbler et simuler un circuit demande un écran d’ordinateur (1024 px minimum). Les cours, eux, se regardent aussi sur tablette et téléphone.'
          : 'Wiring and simulating a circuit needs a computer screen (1024 px minimum). Courses can also be watched on a tablet or a phone.' }}
      </p>
      <DsButton :to="localePath('/catalog')" icon="i-heroicons-academic-cap">
        {{ uiLocale === 'fr' ? 'Voir les cours' : 'See the courses' }}
      </DsButton>
      </template>
    </div>

    <!-- Two bars floating over the workbench: the montage on the left, what is done with it on the right -->
    <header class="max-lg:h-11 shrink-0 flex items-center justify-between gap-2 max-lg:px-3 whitespace-nowrap max-lg:border-b border-default max-lg:bg-default lg:absolute lg:inset-x-4 lg:top-4 lg:z-40 lg:pointer-events-none">
      <div :class="WORKSHOP_BAR">
        <!-- No way out during a recording: it would be lost. -->
        <div class="font-bold text-lg tracking-tight lg:pl-3 lg:pr-1.5">
          <LayoutLogo :to="course.mode === 'recording' ? undefined : localePath('/')" :trail="trail" />
        </div>

        <!-- Recording in progress: the clock, pause, chapters, end -->
        <div
          v-if="course.mode === 'recording'"
          class="flex items-center gap-1 pl-3 pr-0.5 h-8 rounded-pill bg-red-50 dark:bg-red-950/40"
          data-testid="course-recording"
        >
          <span class="size-2.5 rounded-full bg-red-600" :class="{ 'animate-pulse': !course.recPaused }" />
          <span class="font-mono text-xs tabular-nums text-red-700 dark:text-red-300">{{ formatClock(course.recTime) }}</span>
          <Icon
            :name="course.recHasVoice ? 'i-heroicons-microphone' : 'i-heroicons-speaker-x-mark'"
            class="size-3.5 text-red-700 dark:text-red-300"
            :title="course.recHasVoice
              ? (uiLocale === 'fr' ? 'La voix est enregistrée' : 'The voice is recorded')
              : (uiLocale === 'fr' ? 'Enregistrement sans la voix' : 'Recording without the voice')"
          />
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            :icon="course.recPaused ? 'i-heroicons-play' : 'i-heroicons-pause'"
            data-testid="course-rec-pause"
            @click="course.recPaused ? course.resumeRecording() : course.pauseRecording()"
          >
            {{ course.recPaused
              ? (uiLocale === 'fr' ? 'Reprendre' : 'Resume')
              : (uiLocale === 'fr' ? 'Pause' : 'Pause') }}
          </DsButton>
          <DsButton
            v-if="!course.retake"
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-flag"
            :disabled="course.recPaused"
            data-testid="course-rec-chapter"
            :title="uiLocale === 'fr' ? 'Commencer un chapitre ici' : 'Start a chapter here'"
            @click="course.addRecordingChapter()"
          >
            {{ uiLocale === 'fr' ? 'Chapitre' : 'Chapter' }}
            <span v-if="course.recChapters.length > 0" class="opacity-60">({{ course.recChapters.length }})</span>
          </DsButton>
          <template v-if="course.live.role === 'host'">
            <span class="px-2 rounded-pill bg-red-600 text-white text-xs font-bold" data-testid="live-on">{{ uiLocale === 'fr' ? 'EN DIRECT' : 'LIVE' }}</span>
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-users" data-testid="live-panel-toggle" @click="liveFolded = !liveFolded">
              {{ course.live.connected ? (course.live.room?.viewers ?? 0) : '…' }}
              <span v-if="raisedHands > 0" class="px-1 rounded-full bg-amber-500 text-white">{{ raisedHands }}</span>
            </DsButton>
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-link" :title="uiLocale === 'fr' ? 'Copier le lien du live' : 'Copy the link of the live'" @click="copyLiveLink" />
          </template>
          <DsButton size="xs" color="error" variant="solid" icon="i-heroicons-stop" data-testid="course-rec-finish" @click="course.finishRecording()">
            {{ uiLocale === 'fr' ? 'Terminer' : 'Finish' }}
          </DsButton>
        </div>

        <span v-if="course.uploadProgress !== null" class="text-xs text-muted" data-testid="course-sending">
          {{ uiLocale === 'fr' ? 'Envoi' : 'Sending' }} {{ Math.round(course.uploadProgress * 100) }} %
        </span>
        <DsButton
          v-else-if="openedRemoteId" size="xs" icon="i-ri-arrow-right-line" data-testid="course-finish-publication"
          :to="localePath({ path: '/publish', query: { id: openedRemoteId } })"
        >
          {{ uiLocale === 'fr' ? 'Terminer la publication' : 'Finish publishing' }}
        </DsButton>

        <!-- Courses: record, replay -->
        <DsButton
          v-if="course.mode === 'edit'"
          size="sm"
          variant="ghost"
          color="neutral"
          icon="i-heroicons-academic-cap"
          data-testid="course-open-library"
          @click="showCourses = true"
        >
          {{ uiLocale === 'fr' ? 'Cours' : 'Courses' }}
          <span v-if="course.courses.length > 0" class="opacity-60">({{ course.courses.length }})</span>
        </DsButton>

        <!-- Examples Picker -->
        <DsMenu v-if="!inCourse" :items="exampleMenuItems">
          <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-book-open" trailing-icon="i-heroicons-chevron-down-20-solid" :disabled="course.recPaused">
            <span :class="{ 'hidden xl:inline': course.mode === 'recording' }">
              {{ uiLocale === 'fr' ? 'Exemples' : 'Examples' }} ({{ ARDUINO_EXAMPLES.length }})
            </span>
          </DsButton>
        </DsMenu>

        <!-- Saved Montages -->
        <DsMenu v-if="!inCourse" :items="savesMenuItems">
          <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-bookmark" trailing-icon="i-heroicons-chevron-down-20-solid" :disabled="isRunning || course.recPaused">
            <span :class="{ 'hidden xl:inline': course.mode === 'recording' }">
              Circuits
              <span v-if="savedMontages.length > 0" class="opacity-60">({{ savedMontages.length }})</span>
            </span>
          </DsButton>
        </DsMenu>

        <!-- Undo / Redo (circuit history separate from code editor) -->
        <div v-if="course.mode !== 'watch'" class="flex items-center gap-0.5 lg:border-l border-default lg:pl-1">
          <DsButton
            size="sm"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-arrow-uturn-left"
            :disabled="undoStack.length === 0 || isRunning || course.recPaused"
            :title="uiLocale === 'fr' ? 'Annuler (Ctrl/Cmd+Z)' : 'Undo (Ctrl/Cmd+Z)'"
            @click="undoCircuit"
          />
          <DsButton
            size="sm"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-arrow-uturn-right"
            :disabled="redoStack.length === 0 || isRunning || course.recPaused"
            :title="uiLocale === 'fr' ? 'Rétablir (Ctrl/Cmd+Maj+Z)' : 'Redo (Ctrl/Cmd+Shift+Z)'"
            @click="redoCircuit"
          />
        </div>
      </div>

      <div v-if="course.mode === 'watch'" class="max-xl:hidden h-8 px-4 flex items-center gap-1.5 rounded-pill border border-default bg-default shadow-card text-xs text-muted">
        <Icon name="i-heroicons-eye" class="size-4" />
        {{ course.live.role
          ? (uiLocale === 'fr' ? 'Vous suivez l’instructeur en direct' : 'You are following the instructor live')
          : (uiLocale === 'fr' ? 'Lecture du cours : mettez en pause pour reprendre la main' : 'Watching the course: pause to take control') }}
      </div>
      <!-- The buttons are out of reach while a course is watched: whether it runs is said in words. -->
      <div
        v-if="course.mode === 'watch' && !smallScreen" class="h-8 px-4 flex items-center gap-1.5 rounded-pill border border-default bg-default shadow-card text-xs whitespace-nowrap" data-testid="course-simulation" :data-running="isRunning"
      >
        <span class="size-2 rounded-full" :class="isRunning ? 'bg-success' : 'bg-accented'" />
        {{ isRunning ? (uiLocale === 'fr' ? 'Simulation en marche' : 'Simulation running') : (uiLocale === 'fr' ? 'Simulation arrêtée' : 'Simulation stopped') }}
      </div>

      <!-- Right Controls: Action Log, Share/JSON, i18n, Theme -->
      <div :class="WORKSHOP_BAR">
        <!-- A recording does not capture these windows: they are put away while it runs. -->
        <template v-if="course.mode !== 'recording' && !smallScreen">
          <DsButton
            size="sm"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-clipboard-document-list"
            :title="uiLocale === 'fr' ? 'Nomenclature' : 'Bill of materials'"
            @click="showBom = true"
           />
          <DsButton
            v-if="course.mode === 'edit'"
            size="sm"
            variant="ghost"
            color="neutral"
            icon="i-ri-box-3-line"
            :title="uiLocale === 'fr' ? 'Concevoir un boîtier en 3D autour des composants de ce circuit' : 'Design a 3D enclosure around the parts of this circuit'"
            :to="localePath({ path: '/design', query: { parts: montage.parts.map(part => part.type).slice(0, 60).join(',') } })"
            data-testid="design-enclosure"
           />
          <DsButton
            size="sm"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-queue-list"
            :title="`${uiLocale === 'fr' ? 'Journal' : 'Log'} (${actionLog.length})`"
            @click="showActionLog = true"
          />
          <DsMenu :items="exportMenuItems">
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-arrow-down-tray" :title="uiLocale === 'fr' ? 'Exporter' : 'Export'" />
          </DsMenu>
          <DsButton
            size="sm"
            color="primary"
            icon="i-heroicons-share"
            :title="uiLocale === 'fr' ? 'Partager, exporter ou importer en JSON' : 'Share, export or import as JSON'"
            @click="openShareModal"
          >
            {{ uiLocale === 'fr' ? 'Partager' : 'Share' }}
          </DsButton>
        </template>
        <layout-lang-switch />
        <layout-color-switch />
      </div>
    </header>

    <!-- The workbench, under the panels that float over it -->
    <div
      ref="workspaceRef"
      class="flex-1 flex max-lg:portrait:flex-col min-h-0 overflow-hidden relative"
      @pointermove.passive="reportPointer"
      @pointerdown.capture.passive="reportPress"
      @dragover.passive="reportPointer"
      @pointerleave="course.onPointer(null)"
    >
      <arduino-ghost-pointer v-if="course.withOthers" :still="course.mode !== 'watch'" :pointer="course.ghostPointer" :click="course.ghostClick" :container="workspaceRef" />
      <arduino-ghost-pointer
        v-for="(peer, id) in course.peers" :key="id" still :pointer="peer.pointer" :click="0" :container="workspaceRef" :name="peer.name" :colour="peerColour(peer.n)"
      />
      <arduino-intent-badge v-if="course.mode === 'watch'" :intent="course.ghostIntent" :locale="uiLocale" />
      <!--
        A course is replayed: a clear veil lies over the whole workshop, which shows it and cannot be changed. A click is play / pause.
        Above it: the header, the player bar, the exercises, the comments and the pointer of the instructor (z-39 and more).
      -->
      <div
        v-if="course.mode === 'watch'"
        class="absolute inset-0 z-38"
        :class="{ 'cursor-pointer': !course.live.role }"
        data-testid="course-watch-shield"
        :title="course.live.role ? undefined : uiLocale === 'fr' ? 'Cliquez pour lire ou mettre en pause' : 'Click to play or pause'"
        @click="course.live.role ? course.live.unblockSound() : course.togglePlay()"
      />
      <!-- The recording is paused: nothing may change until it goes on. -->
      <div
        v-if="course.mode === 'recording' && course.recPaused"
        class="absolute inset-0 z-38 bg-black/35 backdrop-blur-[1px] flex items-center justify-center"
      >
        <!-- A chapter is about to be recorded again: the workshop is as the course has it there. -->
        <div
          v-if="course.retake && course.retakeReady"
          class="bg-default border border-default rounded-card p-5 shadow-pop text-center space-y-3 max-w-sm"
          data-testid="course-retake-ready"
        >
          <h3 class="font-semibold text-sm">
            {{ uiLocale === 'fr' ? `Prêt à refaire « ${course.retake.title} »` : `Ready to redo “${course.retake.title}”` }}
          </h3>
          <p class="text-xs text-gray-500">
            {{ uiLocale === 'fr'
              ? `L’atelier est comme au début du chapitre. L’ancien durait ${formatClock(course.retake.length)}.`
              : `The workshop is as at the start of the chapter. The old one lasted ${formatClock(course.retake.length)}.` }}
            <template v-if="course.retake.hadSimulation">
              {{ uiLocale === 'fr' ? 'La simulation tournait à cet instant : relancez-la si vous en avez besoin.' : 'The simulation was running at this instant: launch it again if you need it.' }}
            </template>
          </p>
          <div class="flex justify-center gap-2">
            <DsButton size="sm" variant="ghost" color="neutral" data-testid="course-retake-cancel" @click="course.cancelRetake()">
              {{ uiLocale === 'fr' ? 'Annuler' : 'Cancel' }}
            </DsButton>
            <DsButton size="sm" color="error" icon="i-heroicons-microphone" data-testid="course-retake-start" @click="course.resumeRecording()">
              {{ uiLocale === 'fr' ? 'Commencer' : 'Start' }}
            </DsButton>
          </div>
        </div>
        <div v-else class="bg-default border border-default rounded-card p-5 shadow-pop text-center space-y-3 max-w-sm">
          <h3 class="font-semibold text-sm">
            {{ uiLocale === 'fr' ? 'Enregistrement en pause' : 'Recording paused' }}
          </h3>
          <p class="text-xs text-gray-500">
            {{ uiLocale === 'fr'
              ? 'La voix et les actions sont suspendues ensemble. L’atelier est verrouillé jusqu’à la reprise.'
              : 'The voice and the actions are suspended together. The workshop is locked until you resume.' }}
          </p>
          <DsButton size="sm" icon="i-heroicons-play" @click="course.resumeRecording()">
            {{ uiLocale === 'fr' ? 'Reprendre l’enregistrement' : 'Resume recording' }}
          </DsButton>
        </div>
      </div>

      <!-- Center Interactive Workbench -->
      <main class="flex-1 min-w-0 min-h-0 lg:relative lg:isolate" :inert="course.recPaused">
        <arduino-workbench-canvas
          ref="workbenchRef"
          :parts="montage.parts"
          :wires="montage.wires"
          :selected-part-ids="selectedPartIds"
          :selected-wire-ids="selectedWireIds"
          :dragging-palette-type="draggingPaletteType"
          :is-running="isRunning"
          :sim-time-ms="simSnap.simTimeMs"
          :speed-percent="simSnap.speedPercent"
          :slow-speed-warning="simSnap.slowSpeedWarning"
          :led-l="simSnap.ledL"
          :led-t-x="simSnap.ledTX"
          :led-r-x="simSnap.ledRX"
          :component-visuals="simSnap.componentVisuals"
          :pin-voltages="simSnap.pinVoltages"
          :pin-overload="simSnap.pinOverload"
          :problems="allProblems"
          :locale="uiLocale"
          :peers="course.peers"
          :ghost-pointer="course.withOthers && !course.ghostPointer?.on ? course.ghostPointer : null"
          :ghost-click="course.ghostClick"
          :ghost-draft="course.withOthers ? course.ghostDraft : null"
          :pressed-parts="course.withOthers || course.live.remote ? course.pressedParts : null"
          :latching="simSnap.trace !== undefined && simSnap.trace.mode !== 'free'"
          :bare="smallScreen"
          :desk="desk"
          :locked="course.mode === 'watch'"
          :inset="layout.inset"
          @view-change="course.onViewChange"
          @pointer-world="course.onPointer"
          @pointer-press="course.onClick"
          @draft-change="course.onDraft"
          @select-selection="onSelectSelection"
          @add-part="addPart"
          @move-parts="moveParts"
          @update-part-prop="updatePartProp"
          @add-wire="addWire"
          @update-wire-bends="updateWireBends"
          @update-wire-endpoint="updateWireEndpoint"
          @update-wire-color="updateWireColor"
          @update-wire-label="updateWireLabel"
          @rotate-selected="rotateSelected()"
          @rotate-selected-ccw="rotateSelected(-1)"
          @duplicate-selected="duplicateSelected"
          @delete-selected="deleteSelected"
          @reset-workbench="resetWorkbench"
          @button-state="onSimButtonState"
          @sensor-change="onSimSensorChange"
          @uno-reset="onUnoReset"
          @desk="Object.assign(desk, $event)"
        />

        <!-- Auto-pause banner -->
        <div
          v-if="simSnap.paused && !course.recPaused"
          class="absolute inset-0 z-20 bg-black/35 flex items-center justify-center"
          :style="{ paddingRight: `${layout.inset.right}px` }"
        >
          <div class="bg-default border border-default rounded-card p-5 shadow-pop text-center space-y-3 max-w-sm">
            <h3 class="font-semibold text-sm">
              {{ uiLocale === 'fr' ? 'Simulation en pause' : 'Simulation Paused' }}
            </h3>
            <p class="text-xs text-gray-500">
              {{ simSnap.autoPauseReason === 'idle'
                ? (uiLocale === 'fr' ? 'Mise en pause automatique après 10 minutes d’inactivité.' : 'Auto-paused after 10 minutes of inactivity.')
                : (uiLocale === 'fr' ? 'Mise en pause automatique (onglet masqué).' : 'Auto-paused while tab was hidden.') }}
            </p>
            <DsButton size="sm" icon="i-heroicons-play" @click="resumeSimulation">
              {{ uiLocale === 'fr' ? 'Reprendre' : 'Resume' }}
            </DsButton>
          </div>
        </div>

      </main>

      <!-- A checkpoint stopped the course: the learner acts, then checks. -->
      <arduino-checkpoint-panel
        v-if="course.activeCheckpoint && inCourse"
        v-model:folded="course.checkpointFolded"
        :style="smallScreen ? undefined : { top: `${layout.inset.top}px`, right: `${layout.inset.right}px`, maxHeight: `calc(100% - ${layout.inset.top + layout.inset.bottom}px)` }"
        :checkpoint="course.activeCheckpoint"
        :state="activeCheckpointState"
        :result="course.checkpointResult"
        :verifying="course.verifying"
        :hints-shown="course.hintsShown"
        :beside="workbenchRef?.minimapWidth"
        :trying="course.mode === 'try'"
        :can-take-control="course.canTakeControl"
        :watch-only="smallScreen"
        :locale="uiLocale"
        :tutor="tutorReady"
        @verify="course.verifyActiveCheckpoint"
        @hint="course.showNextHint()"
        @skip="course.skipActiveCheckpoint()"
        @continue="course.continueAfterCheckpoint()"
        @take-control="course.takeControl()"
        @tutor="askTutor($t('tutor.help_step'))"
      />

      <workshop-course-end
        v-if="course.courseEnd"
        :style="smallScreen ? undefined : { top: `${layout.inset.top}px`, right: `${layout.inset.right}px`, maxHeight: `calc(100% - ${layout.inset.top + layout.inset.bottom}px)` }"
        :end="course.courseEnd"
        :watch-only="smallScreen"
        @exercise="course.seek($event)"
      />

      <!-- The free part of a premium course ends here. -->
      <div
        v-if="course.previewReached && course.mode === 'watch'"
        class="absolute inset-x-0 bottom-24 z-40 flex justify-center pointer-events-none"
        :style="{ paddingRight: `${layout.inset.right}px` }"
        data-testid="course-preview-end"
      >
        <div class="pointer-events-auto bg-default border border-primary/50 rounded-card shadow-pop px-5 py-3 text-xs text-center space-y-1 max-w-md">
          <p class="font-semibold text-sm">{{ uiLocale === 'fr' ? 'Fin de l’aperçu gratuit' : 'End of the free preview' }}</p>
          <p class="text-muted">
            {{ uiLocale === 'fr'
              ? 'La suite de ce cours est réservée aux membres premium. L’offre premium arrive bientôt.'
              : 'The rest of this course is for premium members. The premium offer is coming soon.' }}
          </p>
        </div>
      </div>

      <!-- A slide over the workbench -->
      <slides-slide-panel v-if="slidePanel?.large" v-bind="slidePanel" @vars="show.set" @large="show.setLarge" @go="show.go" @list="showSlides = !showSlides" @close="show.close()" />

      <!-- The components at hand and the simulation; all the components are in the tray beside it -->
      <workshop-dock
        v-model:open="trayOpen" data-pointer="dock"
        :tray="layout.tray" :right="layout.inset.right" :locked="course.mode === 'watch' || course.recPaused" :pointed="trayPointed || (course.mode === 'watch' && desk.tray)" :carrying="carrying"
        :more-label="uiLocale === 'fr' ? 'Tous les composants' : 'All the components'" :close-label="uiLocale === 'fr' ? 'Fermer les composants' : 'Close the components'"
      >
        <workshop-dock-piece
          v-for="item in dockParts" :key="item.type" draggable="true" :data-pointer="`part:${item.type}`" :disabled="isRunning"
          class="overflow-hidden active:cursor-grabbing" :title="uiLocale === 'fr' ? item.nameFr : item.nameEn"
          @dragstart="onPaletteDragStart($event, item.type)" @dragend="draggingPaletteType = null" @click="addPartAtDefault(item.type)"
        >
          <arduino-part-thumb :type="item.type" class="size-full" />
        </workshop-dock-piece>
        <template #end>
          <workshop-dock-piece
            data-pointer="run" class="content-center gap-0.5 bg-primary text-white font-bold text-[11px] leading-none"
            :title="isRunning ? (uiLocale === 'fr' ? 'Relancer (Ctrl/Cmd+Entrée)' : 'Restart (Ctrl/Cmd+Enter)') : (uiLocale === 'fr' ? 'Lancer (Ctrl/Cmd+Entrée)' : 'Run (Ctrl/Cmd+Enter)')"
            :disabled="course.recPaused || compiling" data-testid="workshop-run" @click="handleLaunchOrRestart()"
          >
            <Icon :name="compiling ? 'i-heroicons-arrow-path' : isRunning ? 'i-ri-restart-line' : 'i-ri-play-fill'" class="size-5" :class="{ 'animate-spin': compiling }" />
            <span v-if="!isRunning">{{ uiLocale === 'fr' ? 'Lancer' : 'Run' }}</span>
          </workshop-dock-piece>
          <workshop-dock-piece
            v-if="isRunning" data-pointer="stop" class="bg-error text-white" :title="uiLocale === 'fr' ? 'Arrêter' : 'Stop'"
            :disabled="course.recPaused" data-testid="workshop-stop" @click="askStop"
          >
            <Icon name="i-ri-stop-fill" class="size-5" />
          </workshop-dock-piece>
          <workshop-dock-piece
            v-if="canStep" data-pointer="step" class="content-center gap-0.5 font-bold text-[10px] leading-none"
            :class="simSnap.trace ? 'bg-primary/15 text-primary-ink' : 'bg-elevated'"
            :title="uiLocale === 'fr' ? 'Lancer pas à pas : une ligne du programme à la fois' : 'Run step by step: one line of the program at a time'"
            :disabled="course.recPaused || compiling || course.live.remote" data-testid="workshop-step" @click="handleLaunchOrRestart(true)"
          >
            <Icon name="i-ri-footprint-line" class="size-5" />
            <span v-if="!isRunning">{{ uiLocale === 'fr' ? 'Pas à pas' : 'Step' }}</span>
          </workshop-dock-piece>
        </template>
        <template #tray>
          <div data-pointer="palette" class="min-h-0 flex flex-col">
            <div class="shrink-0 flex items-center gap-3 pl-5 pr-3 pt-3">
              <h2 class="font-bold text-sm">{{ uiLocale === 'fr' ? 'Composants' : 'Components' }}</h2>
              <DsInput v-model="desk.palette" data-testid="palette-search" size="sm" class="ml-auto w-56" icon="i-heroicons-magnifying-glass" :placeholder="uiLocale === 'fr' ? 'Rechercher…' : 'Search…'" />
            </div>
            <div ref="trayList" class="flex-1 min-h-0 overflow-y-auto px-3 py-2 space-y-2" data-testid="palette-list" @scroll.passive="onTrayScroll">
              <button
                v-if="!withBoard" type="button" data-pointer="add-board" data-testid="add-board" :disabled="isRunning"
                class="w-full flex items-center gap-2.5 p-1.5 rounded-2xl text-left text-xs font-semibold cursor-pointer bg-elevated outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35 disabled:opacity-50 disabled:cursor-not-allowed"
                @click="addBoard"
              >
                <arduino-part-thumb type="arduino-uno" class="size-10 shrink-0 rounded-[14px]" />
                <span class="min-w-0">{{ uiLocale === 'fr' ? 'Ajouter la carte Arduino Uno' : 'Add the Arduino Uno board' }}</span>
              </button>
              <div v-for="group in paletteGroups" :key="group.category">
                <h3 class="px-2 py-1 text-xs font-semibold text-muted">{{ group.label }}</h3>
                <div class="grid grid-cols-[repeat(auto-fill,minmax(164px,1fr))] gap-1">
                  <button
                    v-for="item in group.items" :key="item.type" type="button" draggable="true" :data-pointer="`part:${item.type}`" :disabled="isRunning"
                    class="flex items-center gap-2.5 p-1.5 rounded-2xl text-left text-xs font-semibold cursor-grab hover:bg-elevated outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35 disabled:opacity-50 disabled:cursor-not-allowed"
                    @dragstart="onPaletteDragStart($event, item.type)" @dragend="draggingPaletteType = null" @click="addPartAtDefault(item.type)"
                  >
                    <arduino-part-thumb :type="item.type" class="size-10 shrink-0 rounded-[14px]" />
                    <span class="min-w-0">{{ uiLocale === 'fr' ? item.nameFr : item.nameEn }}</span>
                  </button>
                </div>
              </div>
              <p v-if="paletteGroups.length === 0" class="text-xs text-muted text-center py-4">
                {{ uiLocale === 'fr' ? 'Aucun composant' : 'No component' }}
              </p>
            </div>
            <div data-pointer="palette-help" class="shrink-0 flex flex-wrap gap-x-4 px-5 py-2.5 border-t border-default text-[11px] text-muted">
              <p><b>R</b> : {{ uiLocale === 'fr' ? 'Pivoter 90°' : 'Rotate 90°' }}</p>
              <p><b>{{ uiLocale === 'fr' ? 'Suppr' : 'Del' }}</b> : {{ uiLocale === 'fr' ? 'Supprimer' : 'Delete' }}</p>
              <p><b>{{ uiLocale === 'fr' ? 'Ctrl/Cmd+Entrée' : 'Ctrl/Cmd+Enter' }}</b> : {{ uiLocale === 'fr' ? 'Lancer' : 'Run' }}</p>
            </div>
          </div>
        </template>
      </workshop-dock>

      <!-- The comments of the course, over the editor, without leaving the player -->
      <aside
        v-if="showComments && course.publishedId"
        class="absolute inset-y-0 lg:inset-y-4 right-0 lg:right-4 z-50 w-full sm:w-[460px] xl:w-[520px] overflow-y-auto max-lg:border-l lg:border lg:rounded-card border-default bg-default p-5 shadow-pop"
        data-testid="course-comments-panel"
      >
        <DsButton
          class="absolute top-4 right-4 size-9" variant="ghost" color="neutral" icon="i-heroicons-x-mark-20-solid"
          :aria-label="uiLocale === 'fr' ? 'Fermer les commentaires' : 'Close the comments'" @click="showComments = false"
        />
        <CatalogComments :key="course.publishedId" :course-id="course.publishedId" />
      </aside>

      <!-- The panels on the right: the slides, the program and its monitor, then the tutor or the questions of a live -->
      <div :ref="el => { layout.zone = el as HTMLElement | null; }" class="max-lg:contents absolute right-4 top-19 bottom-4 flex flex-col gap-3 pointer-events-none">
      <!-- Right IDE Pane: Monaco Code Editor + Problems / Serial Monitor -->
      <section :inert="course.recPaused" :class="[slideBeside && !liveShown ? 'lg:w-[min(43vw,700px)]' : 'lg:w-[420px] xl:w-[480px]', !liveShown ? 'lg:flex-1' : layout.folded.first && layout.folded.second && !slideBeside ? 'lg:flex-none' : 'lg:flex-[3]']" class="max-lg:flex-1 min-w-0 max-lg:portrait:border-t max-lg:landscape:border-l border-default flex flex-col lg:gap-3 min-h-0">
        <!-- Small screen: the program and the panel below it take turns, following the instructor's pointer. -->
        <div class="lg:hidden pointer-events-auto relative z-39 h-10 shrink-0 flex items-center gap-1 px-2 border-b border-default bg-default">
          <DsButton size="sm" color="neutral" :variant="smallPane === 'code' ? 'soft' : 'ghost'" icon="i-heroicons-code-bracket" data-testid="small-pane-code" @click="smallPane = 'code'">
            {{ uiLocale === 'fr' ? 'Programme' : 'Program' }}
          </DsButton>
          <DsButton size="sm" color="neutral" :variant="smallPane === 'bottom' ? 'soft' : 'ghost'" icon="i-ph-terminal-window-duotone" data-testid="small-pane-bottom" @click="smallPane = 'bottom'">
            {{ bottomTab === 'vars' ? 'Variables' : uiLocale === 'fr' ? 'Moniteur' : 'Monitor' }}
          </DsButton>
          <DsButton v-if="slideBeside" size="sm" color="neutral" :variant="smallPane === 'slide' ? 'soft' : 'ghost'" icon="i-ri-slideshow-3-line" data-testid="small-pane-slide" @click="smallPane = 'slide'">
            {{ $t('slides.show') }}
          </DsButton>
        </div>
        <!-- The slides, at the top: the list of their author, or the slide a learner put away. The list takes the place of the slide on show. -->
        <slides-slide-deck-panel
          v-if="slidesReady && (showSlides || !slideBeside)" v-model:folded="slidesFolded" class="pointer-events-auto"
          :class="!showSlides ? 'shrink-0' : slidePanel?.large ? 'relative z-45 self-end w-80 flex-[4]' : 'flex-[1.5] lg:min-h-56'"
          :slides="deck.slides.value" :shown="desk.slide?.id ?? null" :importing="importingSlides"
          @open="pickSlide" @move="deck.move" @remove="removeSlide" @files="importSlides" @download="deck.exportPage($t('slides.title'))" @clear="clearSlides"
        />
        <workshop-island
          v-else-if="canReopenSlide && !smallScreen" folded class="shrink-0 pointer-events-auto" icon="i-ri-slideshow-3-line" :title="$t('slides.show')"
          data-testid="slide-reopen" @update:folded="reopenSlide"
        />
        <slides-slide-panel
          v-if="slidePanel && !slidePanel.large" v-bind="slidePanel" :class="{ 'max-lg:hidden': smallPane !== 'slide', 'lg:hidden': slidesReady && showSlides }"
          @vars="show.set" @large="show.setLarge" @go="show.go" @list="showSlides = true" @close="putSlideAway"
        />
        <workshop-island
          v-model:folded="layout.folded.first" data-pointer="code" class="flex-1 pointer-events-auto" :class="{ 'max-lg:hidden': smallPane !== 'code' }"
          :title="uiLocale === 'fr' ? 'Programme' : 'Program'"
        >
          <!-- The program in text or in blocks. Blocks turn into text, never the other way. -->
          <template #actions>
            <span v-if="accountMontage.current" class="mr-auto min-w-0 truncate text-xs text-muted" :title="uiLocale === 'fr' ? 'Sauvegardé dans Mes créations' : 'Saved in My creations'">
              <Icon :name="accountMontage.saving ? 'i-heroicons-arrow-path' : 'i-heroicons-cloud'" class="size-3.5 align-middle" :class="{ 'animate-spin': accountMontage.saving }" />
              {{ accountMontage.current.title }}
            </span>
            <span v-else-if="accountMontage.foreign" class="mr-auto min-w-0 truncate text-xs text-muted">
              {{ uiLocale === 'fr' ? 'Circuit de' : 'Circuit by' }} {{ accountMontage.foreign.owner.username }}
            </span>
            <DsButton
              v-if="withBoard"
              size="xs"
              :variant="montage.code.mode === 'blocks' ? 'ghost' : 'soft'"
              color="neutral"
              icon="i-heroicons-code-bracket"
              :disabled="course.mode === 'watch' || isRunning"
              @click="convertBlocksToText"
            >
              {{ montage.code.mode === 'blocks' ? (uiLocale === 'fr' ? 'Convertir en texte' : 'Convert to text') : (uiLocale === 'fr' ? 'Texte' : 'Text') }}
            </DsButton>
            <DsButton
              v-if="withBoard"
              size="xs"
              :variant="montage.code.mode === 'blocks' ? 'soft' : 'ghost'"
              color="neutral"
              icon="i-heroicons-puzzle-piece"
              :disabled="course.mode === 'watch' || isRunning || montage.code.mode === 'blocks'"
              data-testid="code-mode-blocks"
              @click="switchToBlocks"
            >
              {{ uiLocale === 'fr' ? 'Blocs' : 'Blocks' }}
            </DsButton>
          </template>
          <DsEmpty
            v-if="!withBoard" class="flex-1 min-h-0" icon="i-ri-battery-2-charge-line" data-testid="no-board"
            :text="uiLocale === 'fr' ? 'Ce circuit n’a pas de carte : il n’y a rien à programmer. Cliquez sur Lancer pour le mettre sous tension.' : 'This circuit has no board: there is nothing to program. Click Run to power it.'"
          />
          <div v-else-if="montage.code.mode === 'blocks'" class="flex-1 min-h-0">
            <ClientOnly>
              <arduino-blocks-editor
                v-model="montage.code.blocks"
                :readonly="course.mode === 'watch'"
                :bare="smallScreen"
                :desk="desk"
                :locale="uiLocale"
                @desk="Object.assign(desk, $event)"
                @code="onBlocksCode"
              />
            </ClientOnly>
          </div>
          <arduino-step-bar
            v-if="simSnap.trace && withBoard && montage.code.mode !== 'blocks'" :trace="simSnap.trace" :locale="uiLocale" :bare="smallScreen" :vars="simSnap.vars"
            :disabled="course.mode === 'watch' || course.live.remote || course.recPaused" @step="stepProgram"
          />
          <arduino-code-editor
            v-if="withBoard && montage.code.mode !== 'blocks'"
            ref="editorRef"
            v-model="montage.code.text"
            v-model:font-size="desk.font"
            class="flex-1 min-h-0"
            :problems="allProblems"
            :saving="autoSaving || accountMontage.saving"
            :locale="uiLocale"
            :read-only="course.mode === 'watch'"
            :locked="simSnap.trace !== undefined"
            :trace="simSnap.trace"
            :folds="desk.folds"
            @find="desk.find = $event"
            @folds="desk.folds = $event"
            @run-shortcut="handleLaunchOrRestart()"
            @selection="course.onCodeSelection"
            @top-line="course.onCodeTopLine"
            @history="course.onIntent"
          />
        </workshop-island>
        <div
          data-pointer="bottom" class="max-lg:flex-1 min-h-0 pointer-events-auto"
          :class="[WORKSHOP_ISLAND, { 'max-lg:hidden': smallPane !== 'bottom', 'lg:hidden': liveShown && slideBeside && pointedAt !== 'bottom' }, layout.folded.second ? 'lg:self-end' : layout.folded.first ? 'lg:flex-1' : liveShown || tutorShown || (tutorReady && (slideBeside || showSlides)) ? 'lg:h-44' : 'lg:h-56 lg:shrink-0']"
        >
          <arduino-bottom-panel
            v-model:active-tab="bottomTab"
            v-model:folded="layout.folded.second"
            :problems="allProblems"
            :serial-lines="serialLines"
            :baud-rate="simSnap.serialBaud || 9600"
            :is-running="isRunning"
            :compile-info="compileResult ? { flash: compileResult.flash, ram: compileResult.ram, cached: compileResult.cached } : null"
            :locale="uiLocale"
            :desk="desk"
            :replaying="course.mode === 'watch'"
            :tutor="tutorReady"
            :trace="simSnap.trace"
            :vars="simSnap.vars"
            @desk="Object.assign(desk, $event)"
            @explain="explainProblem"
            @jump-to-line="(l, c) => editorRef?.jumpToLine(l, c)"
            @send-serial="onSendSerial"
            @clear-serial="onClearSerial"
          />
        </div>
        <!-- The tutor, at the bottom: a pill until it is needed -->
        <tutor-workshop-panel
          v-if="tutorReady" v-model:folded="tutorFolded" class="pointer-events-auto" :class="tutorFolded ? 'mt-auto shrink-0' : 'flex-1 lg:min-h-56'"
          :bench="tutorBench" :exercise="!!tutorCheckpoint" @show="showTutorPlace" @apply="applyTutorFix"
        />
      </section>
      <!-- A live: the questions and who is there. Outside the panels above, which are locked while the live is paused. -->
      <arduino-live-panel
        v-if="course.live.role" v-model:folded="liveFolded"
        :messages="course.live.messages"
        :room="course.live.room"
        :is-host="course.live.role === 'host'"
        :signed-in="course.live.me !== null"
        :waiting="course.live.waiting"
        :locale="uiLocale"
        @say="course.live.say"
        @unsay="course.live.unsay"
        @control="course.live.giveControl"
        @ask-share="course.live.askShare"
        @stop-share="course.live.stopShare()"
        @expel="course.live.expel"
      />
      </div>
    </div>

    <!-- Course player: timeline, chapters, attempts, taking control -->
    <arduino-live-bar
      v-if="course.live.role === 'guest'" class="lg:z-40"
      :title="course.live.title"
      :author="course.live.author?.username ?? ''"
      :stance="course.live.stance"
      :hand="course.live.room?.people.find(person => person.id === course.live.me)?.hand ?? false"
      :connected="course.live.connected"
      :paused="course.live.room?.paused ?? false"
      :host-away="course.live.room?.hostAway ?? false"
      :sharing="course.live.room?.people.find(person => person.id === course.live.room?.sharing)?.user.username ?? ''"
      :sound-blocked="course.live.soundBlocked"
      :signed-in="course.live.me !== null"
      :watch-only="smallScreen"
      :has-copy="course.live.copy !== null"
      :can-end="canEndLive"
      :locale="uiLocale"
      @sound="course.live.unblockSound()"
      @try="course.live.tryAlone"
      @back="course.live.backToLive()"
      @keep="keepLiveCopy()"
      @stop-sharing="course.live.stopSharing()"
      @hand="course.live.raiseHand"
      @panel="liveFolded = !liveFolded"
      @leave="leaveLive"
      @report="reportingLive = true"
      @end="endLive"
    />
    <CatalogReportModal v-if="course.live.liveId" v-model:open="reportingLive" target-type="live" :target-id="course.live.liveId" />

    <!-- What a learner made during a live that is over, or that they left -->
    <workshop-live-copy-modal
      :title="course.live.kept.left?.title ?? null" :locale="uiLocale" @save="saveLeftCopy" @drop="course.live.kept.forget(course.live.kept.left?.liveId ?? '')" @later="course.live.kept.left = null"
    />

    <!-- The instructor asks to show this learner's montage -->
    <DsModal :open="askedToShare" :dismissible="false" :title="uiLocale === 'fr' ? 'Partager votre circuit ?' : 'Share your circuit?'">
      <template #body>
        <div class="space-y-4 text-sm">
          <p>
            {{ uiLocale === 'fr'
              ? 'L’instructeur aimerait montrer votre circuit à tous et pouvoir le modifier avec vous. Votre nom et votre pointeur seront visibles, dans le live et dans sa rediffusion.'
              : 'The instructor would like to show your circuit to everyone and change it with you. Your name and pointer will be visible, in the live and in its replay.' }}
          </p>
          <div class="flex justify-end gap-2">
            <DsButton variant="ghost" color="neutral" data-testid="live-share-no" @click="course.live.refuseShare()">{{ uiLocale === 'fr' ? 'Non merci' : 'No thanks' }}</DsButton>
            <DsButton data-testid="live-share-yes" @click="course.live.acceptShare(course.ownMontage())">{{ uiLocale === 'fr' ? 'Partager' : 'Share' }}</DsButton>
          </div>
        </div>
      </template>
    </DsModal>

    <arduino-course-player-bar
      v-if="inCourse && !course.live.role"
      :title="course.courseTitle"
      :time="course.time"
      :duration="course.duration"
      :status="course.status"
      :rate="course.rate"
      :sim-behind="course.simBehind"
      :voice-loading="course.voiceLoading"
      :chapters="course.chapters"
      :attempts="course.attempts"
      :can-edit-chapters="course.canEditChapters && !smallScreen"
      :can-retake="course.canRetake && !smallScreen"
      :watch-only="smallScreen"
      :can-take-control="course.canTakeControl"
      :preparing="course.preparing"
      :prepare-progress="course.prepareProgress"
      :trying="course.mode === 'try'"
      :try-at="course.tryAt"
      :checkpoints="course.checkpointMarkers"
      :preview-until="course.previewUntil"
      :has-comments="course.publishedId !== null"
      :locale="uiLocale"
      @comments="toggleComments"
      @toggle="course.togglePlay()"
      @seek="course.seek"
      @skip="course.skip"
      @rate="course.setRate"
      @take-control="course.takeControl()"
      @take-control-now="course.takeControlNow()"
      @cancel-take-control="course.cancelTakeControl()"
      @return="course.returnToCourse()"
      @open-attempt="course.openAttempt"
      @remove-attempt="course.removeAttempt"
      @keep-attempt="keepAttempt"
      @keep-current="keepCurrentAttempt"
      @add-chapter="course.addChapterHere()"
      @rename-chapter="course.renameChapter"
      @remove-chapter="course.removeChapter"
      @retake-chapter="retakeAsked = $event"
      @keep-chapter="course.keepChapter"
      @add-checkpoint="course.addCheckpointHere()"
      @edit-checkpoint="course.editCheckpoint"
      @fullscreen="course.toggleFullscreen()"
      @close="closeCourse"
    />

    <arduino-checkpoint-editor
      v-if="course.editingCheckpoint"
      :key="course.editingCheckpoint.id"
      :checkpoint="course.editingCheckpoint"
      :locale="uiLocale"
      @save="course.saveCheckpoint"
      @remove="course.removeCheckpoint"
      @cancel="course.editingCheckpoint = null"
    />

    <!-- Courses: record one, replay one -->
    <DsModal v-model:open="showCourses">
      <template #header>
        <h3 class="font-bold text-sm">
          {{ uiLocale === 'fr' ? 'Cours rejouables' : 'Replayable courses' }}
        </h3>
      </template>
      <template #body>
        <div class="space-y-4 text-xs">
          <div class="space-y-2">
            <p class="text-gray-500">
              {{ uiLocale === 'fr'
                ? 'Un cours enregistre ce que vous faites dans l’atelier, avec votre voix. Il part du circuit affiché en ce moment.'
                : 'A course records what you do in the workshop, with your voice. It starts from the circuit shown right now.' }}
            </p>
            <div class="flex items-center gap-2">
              <DsButton size="xs" color="error" icon="i-heroicons-microphone" data-testid="course-record-voice" @click="beginRecording(true)">
                {{ uiLocale === 'fr' ? 'Enregistrer avec la voix' : 'Record with the voice' }}
              </DsButton>
              <DsButton size="xs" color="neutral" variant="soft" icon="i-heroicons-video-camera" data-testid="course-record-silent" @click="beginRecording(false)">
                {{ uiLocale === 'fr' ? 'Enregistrer sans la voix' : 'Record without the voice' }}
              </DsButton>
            </div>
          </div>

          <workshop-live-form workshop="arduino" :locale="uiLocale" @start="beginLive" />

          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <h4 class="font-semibold">
                {{ uiLocale === 'fr' ? 'Mes enregistrements (dans ce navigateur)' : 'My recordings (in this browser)' }}
              </h4>
              <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-up-tray" @click="courseFileInput?.click()">
                {{ uiLocale === 'fr' ? 'Importer un fichier' : 'Import a file' }}
              </DsButton>
              <input ref="courseFileInput" type="file" accept=".json,application/json" class="hidden" @change="onCourseFileChosen">
            </div>
            <p v-if="course.courses.length === 0" class="text-gray-400 text-center py-3">
              {{ uiLocale === 'fr' ? 'Aucun enregistrement pour l’instant.' : 'No recording yet.' }}
            </p>
            <div v-else class="max-h-64 overflow-y-auto space-y-1">
              <div
                v-for="saved in course.courses"
                :key="saved.id"
                class="px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 space-y-1.5"
              >
                <div class="flex items-center gap-1.5">
                  <input
                    :value="saved.title"
                    maxlength="80"
                    class="flex-1 min-w-0 bg-transparent font-medium border-b border-transparent focus:border-primary outline-none"
                    :aria-label="uiLocale === 'fr' ? 'Titre du cours' : 'Course title'"
                    @change="course.renameCourse(saved.id, ($event.target as HTMLInputElement).value)"
                  >
                  <span class="font-mono text-gray-500 shrink-0">{{ formatClock(saved.recording.duration) }}</span>
                  <Icon
                    :name="saved.audio ? 'i-heroicons-microphone' : 'i-heroicons-speaker-x-mark'"
                    class="size-3.5 text-gray-400 shrink-0"
                    :title="saved.audio ? (uiLocale === 'fr' ? 'Avec la voix' : 'With the voice') : (uiLocale === 'fr' ? 'Sans la voix' : 'Without the voice')"
                  />
                </div>
                <div class="flex items-center gap-1 flex-wrap">
                  <DsButton size="xs" icon="i-heroicons-play" :data-testid="`course-play-${saved.id}`" @click="playSavedCourse(saved.id)">
                    {{ uiLocale === 'fr' ? 'Lire' : 'Play' }}
                  </DsButton>
                  <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-down-tray" @click="course.exportCourse(saved.id)">
                    {{ uiLocale === 'fr' ? 'Exporter' : 'Export' }}
                  </DsButton>
                  <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-cloud-arrow-up" @click="openPublish(saved.id)">
                    {{ saved.remote
                      ? (uiLocale === 'fr' ? 'Publier à nouveau' : 'Publish again')
                      : (uiLocale === 'fr' ? 'Publier' : 'Publish') }}
                  </DsButton>
                  <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="removeSavedCourse(saved.id, saved.title)">
                    {{ uiLocale === 'fr' ? 'Supprimer' : 'Delete' }}
                  </DsButton>
                  <NuxtLink
                    v-if="saved.remote"
                    :to="localePath({ path: '/publish', query: { id: saved.remote.courseId } })"
                    class="text-primary hover:underline ml-auto"
                    @click="showCourses = false"
                  >
                    {{ uiLocale === 'fr' ? 'Voir la publication' : 'See the publication' }}
                  </NuxtLink>
                </div>

                <!-- Publishing: the recording becomes the content of one of the author's rOOm courses -->
                <div v-if="publishFor === saved.id" class="pt-1.5 border-t border-gray-200 dark:border-gray-700 space-y-1.5">
                  <p v-if="publishState === 'loading'" class="text-gray-500">
                    {{ uiLocale === 'fr' ? 'Chargement de vos cours…' : 'Loading your courses…' }}
                  </p>
                  <p v-else-if="publishState === 'signed-out'" class="text-amber-600">
                    {{ uiLocale === 'fr'
                      ? 'Connectez-vous pour publier. L’enregistrement reste dans ce navigateur en attendant.'
                      : 'Sign in to publish. The recording stays in this browser meanwhile.' }}
                  </p>
                  <p v-else-if="publishState === 'empty'" class="text-amber-600">
                    {{ uiLocale === 'fr'
                      ? 'Créez d’abord un tutoriel dans « Publier » : l’enregistrement en deviendra le contenu.'
                      : 'First create a tutorial in “Publish”: the recording becomes its content.' }}
                  </p>
                  <div v-else class="flex items-center gap-1.5">
                    <select
                      v-model="publishTarget"
                      class="flex-1 min-w-0 px-1.5 py-1 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900"
                      :aria-label="uiLocale === 'fr' ? 'Cours rOOm à alimenter' : 'rOOm course to fill'"
                    >
                      <option v-if="canCreate" value="new">{{ uiLocale === 'fr' ? 'Nouveau cours (brouillon)' : 'New course (draft)' }}</option>
                      <option v-for="mine in myCourses" :key="mine.id" :value="mine.id">{{ mine.title }}</option>
                    </select>
                    <DsButton size="xs" :loading="publishState === 'sending'" icon="i-heroicons-cloud-arrow-up" @click="confirmPublish">
                      {{ course.uploadProgress !== null
                        ? `${Math.round(course.uploadProgress * 100)} %`
                        : (uiLocale === 'fr' ? 'Envoyer' : 'Send') }}
                    </DsButton>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- Recording one chapter again: with or without the voice -->
    <DsModal :open="retakeAsked !== null" @update:open="retakeAsked = null">
      <template #header>
        <h3 class="font-bold text-sm">{{ uiLocale === 'fr' ? 'Réenregistrer ce chapitre' : 'Record this chapter again' }}</h3>
      </template>
      <template #body>
        <div class="space-y-4 text-xs">
          <p class="text-gray-500">
            {{ uiLocale === 'fr'
              ? 'Seul ce chapitre est remplacé. L’atelier reprend l’état qu’il avait à son début, et l’enregistrement attend que vous soyez prêt. Finissez avec le même circuit et le même programme qu’avant : sinon, les chapitres suivants seront marqués « à refaire ».'
              : 'Only this chapter is replaced. The workshop goes back to how it was at its start, and the recording waits until you are ready. End with the same circuit and program as before: otherwise the next chapters are marked “to redo”.' }}
          </p>
          <div class="flex items-center gap-2">
            <DsButton size="xs" color="error" icon="i-heroicons-microphone" data-testid="course-retake-voice" @click="beginRetake(true)">
              {{ uiLocale === 'fr' ? 'Avec la voix' : 'With the voice' }}
            </DsButton>
            <DsButton size="xs" color="neutral" variant="soft" icon="i-heroicons-video-camera" data-testid="course-retake-silent" @click="beginRetake(false)">
              {{ uiLocale === 'fr' ? 'Sans la voix' : 'Without the voice' }}
            </DsButton>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- The new take of a chapter: it replaces the old one, or is thrown away -->
    <DsModal :open="!!course.pending?.retake" :dismissible="false">
      <template #header>
        <h3 class="font-bold text-sm">
          {{ uiLocale === 'fr' ? `Remplacer « ${course.pending?.retake?.title} » ?` : `Replace “${course.pending?.retake?.title}”?` }}
        </h3>
      </template>
      <template #body>
        <div class="space-y-3 text-xs">
          <p class="text-gray-500">
            {{ uiLocale === 'fr'
              ? `La nouvelle prise dure ${formatClock(course.pending?.recording.duration ?? 0)}, l’ancienne ${formatClock(course.pending?.retake?.length ?? 0)}. L’ancienne ne pourra pas être retrouvée.`
              : `The new take lasts ${formatClock(course.pending?.recording.duration ?? 0)}, the old one ${formatClock(course.pending?.retake?.length ?? 0)}. The old one cannot be recovered.` }}
          </p>
          <div class="flex justify-end gap-2">
            <DsButton size="xs" variant="ghost" color="neutral" data-testid="course-retake-discard" @click="course.discardPending()">
              {{ uiLocale === 'fr' ? 'Garder l’ancien' : 'Keep the old one' }}
            </DsButton>
            <DsButton size="xs" icon="i-heroicons-check" :loading="savingRetake" data-testid="course-retake-save" @click="confirmRetake">
              {{ uiLocale === 'fr' ? 'Remplacer' : 'Replace' }}
            </DsButton>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- A recording just ended: name it and its chapters, or throw it away -->
    <DsModal :open="course.pending !== null && !course.pending.retake" :dismissible="false">
      <template #header>
        <h3 class="font-bold text-sm">
          {{ uiLocale === 'fr' ? 'Enregistrement terminé' : 'Recording finished' }}
          <span v-if="course.pending" class="font-mono font-normal text-gray-500 ml-1">
            {{ formatClock(course.pending.recording.duration) }}
          </span>
        </h3>
      </template>
      <template #body>
        <form class="space-y-3 text-xs" @submit.prevent="confirmSaveCourse">
          <DsInput
            v-model="pendingTitle"
            size="xs"
            class="w-full"
            :placeholder="uiLocale === 'fr' ? 'Titre du cours' : 'Course title'"
            data-testid="course-save-title"
            autofocus
          />
          <div v-if="pendingChapterTitles.length > 0" class="space-y-1">
            <h4 class="font-semibold">{{ uiLocale === 'fr' ? 'Chapitres' : 'Chapters' }}</h4>
            <div v-for="(_, index) in pendingChapterTitles" :key="index" class="flex items-center gap-2">
              <span class="font-mono text-gray-500 w-10 shrink-0">
                {{ formatClock(course.pending?.recording.chapters[index]?.t ?? 0) }}
              </span>
              <DsInput v-model="pendingChapterTitles[index]" size="xs" class="flex-1" />
            </div>
          </div>
          <label v-if="myCourses.length || canCreate" class="block space-y-1">
            <span class="font-semibold">{{ uiLocale === 'fr' ? 'Relier au cours' : 'Link to the course' }}</span>
            <DsSelect v-model="pendingTarget" :items="targetItems" size="sm" class="w-full" data-testid="course-save-target" />
          </label>
          <p class="text-gray-500">
            {{ pendingTarget === 'none'
              ? (uiLocale === 'fr'
                ? 'Il est gardé seulement dans ce navigateur et s’ouvre aussitôt, pour que vous le relisiez.'
                : 'It is kept in this browser only and opens right away, so you can review it.')
              : (uiLocale === 'fr'
                ? 'Il est envoyé à ce cours et s’ouvre aussitôt, pour que vous le relisiez. Rien n’est mis en ligne sans vous, sauf si ce cours est déjà publié.'
                : 'It is sent to this course and opens right away, so you can review it. Nothing goes online without you, unless this course is already published.') }}
          </p>
          <div class="flex justify-end gap-2">
            <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="discardRecording">
              {{ uiLocale === 'fr' ? 'Jeter' : 'Discard' }}
            </DsButton>
            <DsButton size="xs" type="submit" icon="i-heroicons-check" data-testid="course-save">
              {{ uiLocale === 'fr' ? 'Garder et relire' : 'Keep and review' }}
            </DsButton>
          </div>
        </form>
      </template>
    </DsModal>

    <!-- Action Log Modal (Reproducibility & Course Recorder Preview) -->
    <DsModal v-model:open="showActionLog">
      <template #header>
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-sm">
            {{ uiLocale === 'fr' ? 'Journal d’actions nommées' : 'Named Action Log' }}
          </h3>
          <DsButton size="xs" variant="ghost" color="neutral" @click="actionLog = []">
            {{ uiLocale === 'fr' ? 'Vider' : 'Clear' }}
          </DsButton>
        </div>
      </template>
      <template #body>
        <div class="max-h-80 overflow-y-auto font-mono text-xs space-y-1">
          <div v-if="actionLog.length === 0" class="text-gray-400 py-4 text-center">
            {{ uiLocale === 'fr' ? 'Aucune action enregistrée.' : 'No actions recorded yet.' }}
          </div>
          <div v-for="(entry, i) in actionLog" :key="i" class="px-2 py-1 rounded bg-gray-100 dark:bg-gray-800">
            <span class="text-primary ">[{{ entry.t }}ms]</span>
            <span class="font-semibold mx-1">{{ entry.act }}</span>
            <span class="text-gray-500">{{ JSON.stringify(entry.p) }}</span>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- Bill of Materials Modal -->
    <DsModal v-model:open="showBom">
      <template #header>
        <h3 class="font-bold text-sm">
          {{ uiLocale === 'fr' ? 'Nomenclature (BOM)' : 'Bill of Materials' }}
        </h3>
      </template>
      <template #body>
        <div class="space-y-1 max-h-80 overflow-y-auto text-xs">
          <div v-if="billOfMaterials.length === 0" class="text-gray-400 py-4 text-center">
            {{ uiLocale === 'fr' ? 'Aucun composant.' : 'No components.' }}
          </div>
          <div
            v-for="(item, i) in billOfMaterials"
            :key="i"
            class="flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700"
          >
            <span>{{ item.label }}</span>
            <span class="font-mono font-semibold">×{{ item.count }}</span>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- Save / Manage Montages Modal -->
    <DsModal v-model:open="showSaveModal">
      <template #header>
        <h3 class="font-bold text-sm">
          {{ uiLocale === 'fr' ? 'Sauvegarder / gérer les circuits' : 'Save / manage circuits' }}
        </h3>
      </template>
      <template #body>
        <div class="space-y-3">
          <form class="flex items-center gap-2" @submit.prevent="confirmSaveMontage">
            <DsInput v-model="saveNameInput" size="xs" class="flex-1" :placeholder="uiLocale === 'fr' ? 'Nom du circuit' : 'Circuit name'" autofocus />
            <DsButton size="xs" type="submit" icon="i-heroicons-bookmark">
              {{ uiLocale === 'fr' ? 'Sauvegarder' : 'Save' }}
            </DsButton>
          </form>
          <div v-if="savedMontages.length > 0" class="max-h-64 overflow-y-auto space-y-1">
            <div
              v-for="s in savedMontages"
              :key="s.id"
              class="flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-gray-200 dark:border-gray-700 text-xs"
            >
              <button class="flex-1 text-left truncate hover:text-primary" @click="loadSavedMontage(s.id); showSaveModal = false">
                {{ s.name }}
              </button>
              <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-up-tray" :title="uiLocale === 'fr' ? 'Charger' : 'Load'" @click="loadSavedMontage(s.id); showSaveModal = false" />
              <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="deleteSavedMontage(s.id)" />
            </div>
          </div>
          <p v-else class="text-xs text-gray-400 text-center py-2">
            {{ uiLocale === 'fr' ? 'Aucun circuit sauvegardé pour l’instant.' : 'No saved circuits yet.' }}
          </p>
        </div>
      </template>
    </DsModal>

    <!-- Share / JSON Format 1 Modal -->
    <DsModal v-model:open="showShareModal">
      <template #header>
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-sm">
            {{ uiLocale === 'fr' ? 'Format du circuit (JSON) & Partage' : 'Circuit JSON & Share' }}
          </h3>
          <span class="text-xs text-gray-500 font-mono">
            {{ (jsonByteSize / 1024).toFixed(1) }} / 200 Ko
          </span>
        </div>
      </template>
      <template #body>
        <div class="space-y-3">
          <div class="flex items-center gap-2">
            <DsInput :model-value="shareUrl" readonly size="xs" class="flex-1 font-mono" />
            <DsButton size="xs" icon="i-heroicons-link" @click="copyShareLink">
              {{ uiLocale === 'fr' ? 'Copier le lien' : 'Copy Link' }}
            </DsButton>
          </div>
          <textarea
            v-model="jsonEditorText"
            rows="12"
            class="w-full font-mono text-xs p-2 rounded border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-900"
          />
          <div class="flex justify-end gap-2">
            <DsButton size="xs" variant="soft" color="neutral" @click="downloadJson">
              {{ uiLocale === 'fr' ? 'Télécharger .json' : 'Download .json' }}
            </DsButton>
            <DsButton size="xs" @click="importJson">
              {{ uiLocale === 'fr' ? 'Charger ce JSON' : 'Load JSON' }}
            </DsButton>
          </div>
        </div>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import type { LiveCard } from '#shared/types/live';
import type { DsMenuItem } from '~/utils/ds';
import type {
  ActionLogEntry,
  ArduinoMontage,
  ArduinoPart,
  ArduinoPartType,
  ArduinoWire,
  CompileResponse,
  CompileSuccessResponse,
  ProblemItem,
  RotationDeg,
  SimulationSnapshot,
} from '~/types/arduino';
import {
  COMPONENT_CATALOG,
  getCatalogItem,
  getPartWorldBounds,
  getPinWorldPosition,
  GRID_PX,
  MAX_MONTAGE_BYTES,
  MAX_PARTS,
  MAX_WIRES,
} from '~/lib/arduino/parts';
import { ARDUINO_EXAMPLES, STARTER_MONTAGE } from '~/lib/arduino/examples';
import { capacitorUf, formatFarads, regulatorVolts, zenerVolts } from '~/lib/arduino/analog';
import { hasBoard, NO_BOARD_PROGRAM } from '~/lib/arduino/bench';
import { canPlacePartAt, runPreLaunchChecks } from '~/lib/arduino/circuit';
import { translateCompileError } from '~/lib/arduino/errors';
import { loadBlocks } from '~/lib/arduino/load-blocks';
import { ArduinoRuntime } from '~/lib/arduino/runtime';
import { applyCircuitPatch, clone } from '~/lib/arduino/course/state';
import { DEFAULT_DESK } from '~/lib/arduino/course/desk';
import type { CourseDesk, CourseFind, CourseTab } from '~/lib/arduino/course/types';
import type { StepCommand } from '~/lib/arduino/sim/runner';
import type { TutorBench, TutorMessage } from '~/composables/useTutor';
import { peerColour } from '~/lib/arduino/live/colours';
import type { CourseEditorHandle, CourseWorkbenchHandle } from '~/composables/useArduinoCourse';

definePageMeta({
  layout: false,
  alias: ['/simulator', '/arduino-mvp'],
});

useHead({
  title: 'rOOm · Simulateur Arduino Uno (Phase 1 MVP)',
});

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const toast = useToast();

const uiLocale = computed<'fr' | 'en'>(() => (locale.value === 'fr' ? 'fr' : 'en'));

const STORAGE_KEY = 'room_arduino_mvp_v1';

// Core Montage State
const montage = ref<ArduinoMontage>(JSON.parse(JSON.stringify(STARTER_MONTAGE)) as ArduinoMontage);
const selectedPartIds = ref<Set<string>>(new Set());
const selectedWireIds = ref<Set<string>>(new Set());
const draggingPaletteType = ref<Exclude<ArduinoPartType, 'arduino-uno'> | null>(null);
const clipboardData = ref<{ parts: ArduinoPart[]; wires: ArduinoWire[] }>({ parts: [], wires: [] });

// Named saved montages (separate from the single auto-saved working montage)
const SAVES_KEY = 'room_arduino_saves_v1';
interface SavedMontage { id: string; name: string; savedAt: number; data: ArduinoMontage }
const savedMontages = ref<SavedMontage[]>([]);
const showSaveModal = ref(false);
const saveNameInput = ref('');

// Bill of materials (#22)
const showBom = ref(false);
const billOfMaterials = computed(() => {
  const map = new Map<string, { label: string; count: number }>();
  for (const p of montage.value.parts) {
    let detail = '';
    if (p.type === 'resistor') detail = ` · ${p.props?.ohms ?? 220} Ω`;
    else if (p.type === 'led') detail = ` · ${p.props?.color ?? 'red'}`;
    else if (p.type === 'led-rgb') detail = ` · ${p.props?.common === 'anode' ? 'anode' : 'cathode'}`;
    else if (p.type === 'lcd-1602-i2c') detail = ` · ${p.props?.address ?? '0x27'}`;
    else if (p.type === 'pushbutton') detail = ` · ${p.props?.color ?? 'blue'}`;
    else if (p.type === 'battery') detail = ` · ${p.props?.volts ?? 9} V`;
    else if (p.type === 'zener') detail = ` · ${zenerVolts(p)} V`;
    else if (p.type === 'regulator') detail = ` · ${regulatorVolts(p)} V`;
    else if (p.type === 'capacitor') detail = ` · ${formatFarads(capacitorUf(p))}`;
    const cat = p.type === 'arduino-uno' ? null : getCatalogItem(p.type);
    const base = p.type === 'arduino-uno' ? 'Arduino Uno' : (uiLocale.value === 'fr' ? cat?.nameFr : cat?.nameEn) ?? p.type;
    const label = `${base}${detail}`;
    const key = `${p.type}${detail}`;
    const entry = map.get(key);
    if (entry) entry.count++;
    else map.set(key, { label, count: 1 });
  }
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
});

// Palette search + categories (#21)
/** How the panels are set: recorded in a course, and shown again by its replay (lib/arduino/course/desk.ts). */
const desk = reactive<CourseDesk>(clone(DEFAULT_DESK));
/** The slides of the author, kept in this browser. */
const deck = useSlideDeck();
const PALETTE_CATEGORY_ORDER: Array<{ key: string; fr: string; en: string }> = [
  { key: 'board', fr: 'Cartes', en: 'Boards' },
  { key: 'output', fr: 'Sorties', en: 'Outputs' },
  { key: 'input', fr: 'Entrées', en: 'Inputs' },
  { key: 'sensor', fr: 'Capteurs', en: 'Sensors' },
  { key: 'passive', fr: 'Passifs', en: 'Passive' },
  { key: 'power', fr: 'Alimenter et mesurer', en: 'Power and measure' },
];
const paletteGroups = computed(() => {
  const q = desk.palette.trim().toLowerCase();
  return PALETTE_CATEGORY_ORDER.map((cat) => {
    const items = COMPONENT_CATALOG.filter(i =>
      i.category === cat.key
      && (!q || i.nameFr.toLowerCase().includes(q) || i.nameEn.toLowerCase().includes(q) || i.type.includes(q)),
    );
    return { category: cat.key, label: uiLocale.value === 'fr' ? cat.fr : cat.en, items };
  }).filter(g => g.items.length > 0);
});

// Monotonic ID counters (never reassigned after deletion per spec)
const nextPartNum = ref(10);
const nextWireNum = ref(10);

// Circuit Undo/Redo stacks (>= 100 levels, separate from Monaco code history)
interface CircuitSnapshot {
  parts: ArduinoPart[];
  wires: ArduinoMontage['wires'];
}
const undoStack = ref<CircuitSnapshot[]>([]);
const redoStack = ref<CircuitSnapshot[]>([]);

// Action Log
const actionLog = ref<ActionLogEntry[]>([]);
const showActionLog = ref(false);

// Share / JSON modal
const showShareModal = ref(false);
const jsonEditorText = ref('');
const shareUrl = ref('');

// Compilation & Simulation state
const compiling = ref(false);
const compileResult = ref<CompileSuccessResponse | null>(null);
const compilerProblems = ref<ProblemItem[]>([]);
const bottomTab = ref<CourseTab>('problems');
const autoSaving = ref(false);

// Serial output buffer (max 2,000 lines, 30 fps flush)
const serialLines = ref<string[]>([]);
let pendingSerialChunks: string[] = [];
let serialFlushTimer: ReturnType<typeof setTimeout> | null = null;

// The simulation: created on first launch and kept until the page is left. It
// holds the EEPROM, which survives from one launch to the next while the same
// montage stays open.
let runtime: ArduinoRuntime | null = null;
const simSnap = ref<SimulationSnapshot>({
  running: false,
  paused: false,
  autoPauseReason: null,
  simTimeMs: 0,
  cycles: 0,
  epoch: 0,
  speedPercent: 100,
  slowSpeedWarning: false,
  ledL: false,
  ledTX: false,
  ledRX: false,
  serialBaud: 0,
  pinVoltages: {},
  pinOverload: {},
  componentVisuals: {},
  problems: [],
});

const isRunning = computed(() => simSnap.value.running);
const workbenchRef = ref<(CourseWorkbenchHandle & {
  minimapWidth: number;
  getViewportCenterGrid: () => { x: number; y: number };
  zoomToSelection: () => void;
  exportSvgMarkup: (dark?: boolean) => string | null;
}) | null>(null);
const editorRef = ref<(CourseEditorHandle & { jumpToLine: (l: number, c?: number) => void; showFind: (find: CourseFind | null) => void; showFolds: (lines: number[]) => void }) | null>(null);

/** Too small for the workshop (spec: 1024 px): courses are only watched. */
const smallScreen = useMediaQuery('(max-width: 1023.98px)');
/** What the lower half of a small screen shows. */
const smallPane = ref<'code' | 'bottom' | 'slide'>('code');

// Replayable courses: recording, playback, taking control (see useArduinoCourse).
const course = reactive(useArduinoCourse({
  montage,
  desk,
  deck,
  selectedPartIds,
  selectedWireIds,
  bottomTab,
  compilerProblems,
  compileResult,
  simSnap,
  locale: uiLocale,
  getRuntime,
  stopSimulation,
  clearSerial: () => {
    serialLines.value = [];
    pendingSerialChunks = [];
  },
  serialText: () => serialLines.value.join('') + pendingSerialChunks.join(''),
  setSerial: (text: string) => {
    pendingSerialChunks = [];
    serialLines.value = text ? text.split(/(?<=\n)/).slice(-2000) : [];
  },
  appendSerial: showSerialText,
  resetHistory: () => {
    undoStack.value = [];
    redoStack.value = [];
  },
  patchHistory: (patch) => {
    // The snapshots are shaped like a montage as far as a patch is concerned.
    for (const snapshot of [...undoStack.value, ...redoStack.value]) applyCircuitPatch(snapshot as unknown as ArduinoMontage, patch);
  },
  reserveIds: (from) => {
    nextPartNum.value = Math.max(nextPartNum.value, from);
    nextWireNum.value = Math.max(nextWireNum.value, from);
  },
  act: (op) => {
    switch (op.k) {
      case 'run': void handleLaunchOrRestart(); break;
      case 'stop': stopSimulation(); break;
      case 'resume': resumeSimulation(); break;
      case 'reset': onUnoReset(); break;
      case 'serial-clear': onClearSerial(); break;
      case 'press': onSimButtonState(op.id, op.down); break;
      case 'sensor': onSimSensorChange(op.id, op.patch); break;
      case 'serial': onSendSerial(op.text); break;
    }
  },
  editor: () => editorRef.value,
  workbench: () => workbenchRef.value,
  notify: (title, description, color = 'success') => toast.add({ title, description, color }),
  watchOnly: () => smallScreen.value,
}));
watch(() => course.ghostPointer?.on, (on) => {
  if (on === 'code' || on === 'bottom' || (on === 'slide' && slideBeside.value)) smallPane.value = on;
});
/** The slide on show, chosen by the author or by the course. */
const show = reactive(useSlideShow({
  desk,
  deck,
  mode: () => course.mode,
  courseSlides: () => course.slides,
  benchNeeded: () => activeCheckpointState.value === 'open' && (course.activeCheckpoint?.checks.length ?? 0) > 0,
}));
/** Beside the circuit, above the program. */
const slideBeside = computed(() => show.slide !== null && !show.large);
watch(() => [desk.slide?.id, slideBeside.value, desk.slide?.step] as const, ([, beside]) => {
  if (beside) smallPane.value = 'slide';
  else if (smallPane.value === 'slide') smallPane.value = 'code';
});
const slidePanel = computed(() => (show.slide && desk.slide ? {
  slide: show.slide, step: desk.slide.step, steps: show.steps, vars: show.vars, large: show.large,
  watching: course.mode === 'watch', course: inCourse.value, author: course.mode === 'edit' || course.mode === 'recording',
  playing: course.mode !== 'watch' || course.live.role !== null || course.status === 'playing',
  place: show.place, count: deck.slides.value.length, canBack: show.canGo(-1), canForward: show.canGo(1),
} : null));

/** The list of the author's slides. */
const showSlides = ref(false);
const slidesFolded = computed({ get: () => !showSlides.value, set: (folded) => { showSlides.value = !folded; } });
const slidesReady = computed(() => !smallScreen.value && !course.recPaused && (course.mode === 'edit' || course.mode === 'recording'));
function pickSlide(id: string) {
  show.open(id);
  showSlides.value = false;
}
const importingSlides = ref(false);
async function importSlides(files: File[]) {
  importingSlides.value = true;
  try {
    const { added, notices, left, kept } = await deck.importFiles(files);
    if (added.length === 0 && notices.length === 0) {
      toast.add({ title: t('slides.nothing'), description: t('slides.nothing_text'), color: 'warning' });
      return;
    }
    const said = notices.map(({ kind, count, names }) => `${count} ${t(`slides.notices.${kind}`)}${names.length ? ` (${names.join(', ')})` : ''}`);
    if (left > 0) said.push(t('slides.too_many', { count: left }, left));
    toast.add({
      title: added.length > 0 ? t('slides.imported', { count: added.length }, added.length) : t('slides.nothing'),
      description: said.join(' · ') || undefined,
      color: added.length === 0 ? 'error' : said.length > 0 ? 'warning' : 'success',
    });
    if (!kept) toast.add({ title: t('slides.not_kept'), description: t('slides.not_kept_text'), color: 'error' });
  } finally {
    importingSlides.value = false;
  }
}
function removeSlide(id: string) {
  if (desk.slide?.id === id) show.close();
  void deck.remove(id);
}
function clearSlides() {
  if (!window.confirm(t('slides.clear_ask'))) return;
  show.close();
  void deck.clear();
}
/** A learner on their copy: the slide of the instant they left the course at, to look at it again. */
const lastSlide = ref<{ id: string; step: number } | null>(null);
/** Its settings, as they were when it was put away. */
let lastSettings: { id: string; vars: typeof desk.slideVars } | null = null;
watch(() => desk.slide, (slide) => { if (slide) lastSlide.value = { id: slide.id, step: slide.step }; });
function putSlideAway() {
  if (desk.slide) lastSettings = { id: desk.slide.id, vars: { ...desk.slideVars } };
  show.close();
}
const canReopenSlide = computed(() => course.mode === 'try' && !desk.slide && lastSlide.value !== null && !!course.slides[lastSlide.value.id]);
function reopenSlide() {
  if (!lastSlide.value) return;
  desk.slideVars = lastSettings?.id === lastSlide.value.id ? lastSettings.vars : {};
  desk.slide = { ...lastSlide.value, large: false };
}

/** A course is open: being watched, or paused with the viewer in control. */
const inCourse = computed(() => course.mode === 'watch' || course.mode === 'try');

/** A course is watched: what the instructor points at is shown, even if it is put away here. */
const pointedAt = computed(() => (course.mode === 'watch' ? course.ghostPointer?.on ?? '' : ''));

// Where the floating panels are.
const layout = reactive(useWorkshopLayout({
  small: () => smallScreen.value,
  aside: () => liveShown.value || tutorShown.value || (slidesReady.value && showSlides.value) || (slideBeside.value && !smallScreen.value),
  watching: () => course.mode === 'watch',
  folds: { first: toRef(desk, 'foldCode'), second: toRef(desk, 'foldBottom') },
  pointed: side => pointedAt.value === (side === 'first' ? 'code' : 'bottom'),
}));

// The tutor, under the program: for one's own work, not for a course being watched, recorded or taught.
const tutor = useTutor();
const showTutor = ref(false);
const tutorReady = computed(() => tutor.enabled.value && !smallScreen.value && !course.live.role && !course.retake && (course.mode === 'edit' || course.mode === 'try'));
const tutorShown = computed(() => tutorReady.value && showTutor.value);
const tutorFolded = computed({ get: () => !showTutor.value, set: folded => (folded ? showTutor.value = false : openTutor()) });
/** The column has no room for the program between the slides and the tutor: one gives way to the other. */
function openTutor() {
  showSlides.value = false;
  if (slideBeside.value) putSlideAway();
  showTutor.value = true;
}
watch(() => tutorShown.value && (slideBeside.value || showSlides.value), (both) => { if (both) showTutor.value = false; });
const tutorCheckpoint = computed(() => (course.mode === 'try' && activeCheckpointState.value === 'open' ? course.activeCheckpoint : null));

function tutorBench(): TutorBench {
  const { format, parts, wires, code } = montage.value;
  const exercise = tutorCheckpoint.value;
  return {
    montage: { format, parts, wires, code: { mode: code.mode, text: code.text } },
    ...(exercise ? {
      checkpoint: {
        title: exercise.title, instruction: exercise.instruction,
        missing: (course.checkpointResult?.outcomes ?? []).filter(outcome => !outcome.ok).map(outcome => outcome.message),
      },
    } : {}),
  };
}

function askTutor(question: string, explain = false) {
  openTutor();
  if (!tutor.busy.value) tutor.ask(question, { bench: tutorBench(), explain });
}

function explainProblem(item: ProblemItem) {
  askTutor(item.line ? t('tutor.explain_error', { line: item.line, message: item.message }) : t('tutor.explain_problem', { message: item.message }), true);
}

/** Selects what the tutor talks about, and goes to its line. */
function showTutorPlace({ show }: TutorMessage) {
  if (!show) return;
  selectedPartIds.value = new Set(show.parts.filter(id => montage.value.parts.some(part => part.id === id)));
  selectedWireIds.value = new Set(show.wires.filter(id => montage.value.wires.some(wire => wire.id === id)));
  if (!show.line || montage.value.code.mode === 'blocks') return;
  layout.folded.first = false;
  nextTick(() => editorRef.value?.jumpToLine(show.line!));
}

/** Replaces the line, or puts it back; nothing when the learner has changed it in between. */
function applyTutorFix({ fix }: TutorMessage) {
  if (!fix) return;
  const lines = montage.value.code.text.split('\n');
  const [from, to] = fix.applied ? [fix.after, fix.before] : [fix.before, fix.after];
  if (montage.value.code.mode === 'blocks' || lines[fix.line - 1] !== from) {
    toast.add({ title: t('tutor.changed'), color: 'warning' });
    return;
  }
  lines[fix.line - 1] = to;
  montage.value.code.text = lines.join('\n');
  fix.applied = !fix.applied;
}

/** The components of the dock, the most used first; as many as there is room for. */
const DOCK_PARTS: ArduinoPartType[] = [
  'breadboard-400', 'led', 'resistor', 'pushbutton', 'potentiometer', 'buzzer', 'servo', 'hc-sr04', 'photoresistor', 'tmp36', 'lcd-1602-i2c', 'led-rgb', 'seg7', 'relay', 'dc-motor', 'npn', 'diode', 'capacitor', 'mosfet', 'relay-coil', 'regulator', 'zener', 'battery', 'multimeter', 'switch',
];
/** Without a board, one powers and measures. */
const BENCH_PARTS: ArduinoPartType[] = ['breadboard-400', 'battery', 'led', 'resistor', 'multimeter', 'switch', 'pushbutton', 'potentiometer', 'diode', 'capacitor', 'npn', 'dc-motor', 'photoresistor', 'relay-coil', 'mosfet', 'regulator', 'zener'];
const withBoard = computed(() => hasBoard(montage.value));
/** Blocks and circuits without a board have no lines to go through. */
const canStep = computed(() => withBoard.value && montage.value.code.mode !== 'blocks');
const dockParts = computed(() => (withBoard.value ? DOCK_PARTS : BENCH_PARTS).slice(0, layout.piecesFor(canStep.value ? 265 : 205)).flatMap(type => getCatalogItem(type) ?? []));
/** In a course being watched, the tray opens when the instructor's does (`pointed`). */
const trayOpen = computed({
  get: () => course.mode !== 'watch' && desk.tray,
  set: (open) => { if (course.mode !== 'watch') desk.tray = open; },
});
watch(() => desk.folds, lines => editorRef.value?.showFolds(lines));
watch(() => desk.find, find => editorRef.value?.showFind(find));
const trayList = ref<HTMLElement | null>(null);
function onTrayScroll() {
  // Out of sight, the list has no height and says nothing of where it was.
  if (course.mode !== 'watch' && trayList.value?.clientHeight) desk.trayTop = Math.round(trayList.value.scrollTop);
}
watch(() => [desk.trayTop, desk.tray, desk.palette] as const, ([top]) => {
  if (course.mode === 'watch' && trayList.value) trayList.value.scrollTop = top;
}, { flush: 'post' });
/** A component is on its way: put off a little, so that the browser takes its picture before the tray leaves. */
const carrying = refDebounced(computed(() => draggingPaletteType.value !== null), 20);

const trayPointed = computed(() => pointedAt.value.startsWith('palette')
  || (pointedAt.value.startsWith('part:') && !dockParts.value.some(item => `part:${item.type}` === pointedAt.value)));
/** The montage of the account being edited (saved automatically), for a signed-in user. */
const accountMontage = reactive(useWorkshopMontage(montage, () => inCourse.value || course.mode === 'recording' || course.retake !== null));
const activeCheckpointState = computed(() =>
  course.checkpointMarkers.find(marker => marker.id === course.activeCheckpoint?.id)?.state ?? 'open');

const showCourses = ref(false);
const showComments = ref(false);

// Lives: teaching one, following one (see useArduinoLive).
const showLivePanel = ref(false);
const liveShown = computed(() => !!course.live.role && !smallScreen.value && showLivePanel.value);
/** The questions leave their place to a slide or to the list of slides that opens; opened again, they stand under the slide. */
const liveFolded = computed({
  get: () => !showLivePanel.value,
  set: (folded) => {
    if (!folded) showSlides.value = false;
    showLivePanel.value = !folded;
  },
});
watch([slideBeside, showSlides], ([beside, list], [wasBeside, hadList]) => {
  if (!smallScreen.value && ((beside && !wasBeside) || (list && !hadList))) showLivePanel.value = false;
});
const canEndLive = ref(false);
const reportingLive = ref(false);
const raisedHands = computed(() => course.live.room?.people.filter(person => person.hand).length ?? 0);
const askedToShare = computed(() => course.live.role === 'guest' && !smallScreen.value && course.live.me !== null && course.live.room?.asked === course.live.me);

async function beginLive(title: string, withVoice: boolean, planned?: string) {
  showCourses.value = false;
  liveFolded.value = false;
  await course.live.start(title, withVoice, planned);
}

/** From the page "Create" (`?teach=1`), or from the card of one's own announced live: the panel where a live starts. */
function openTeaching() {
  const { teach: _teach, live: _live, ...rest } = route.query;
  void router.replace({ query: rest });
  if (smallScreen.value) {
    toast.add({ title: uiLocale.value === 'fr' ? 'Un live se fait depuis un ordinateur' : 'A live is made from a computer', color: 'warning' });
  } else if (course.mode === 'edit') {
    showCourses.value = true;
  }
}
watch(() => route.query.teach, (teach) => { if (teach) openTeaching(); });
// From the end of a course to the next one, in the same workshop.
watch(() => route.query.course, async (id) => {
  if (typeof id !== 'string' || !id || id === course.publishedId || course.mode === 'recording') return;
  const opened = await course.openPublishedCourse(id);
  // The finished course is still on screen: the address says so, and one can try again.
  if (!opened && course.publishedId) void router.replace({ query: { ...route.query, course: course.publishedId } });
});

/** A live that has not begun: its author may start it, the others are told when to come back. */
function tellPlanned(live: { title: string; starts: string; author: { id: string } }) {
  if (live.author.id === account.value?.id) return openTeaching();
  const date = liveDate(live.starts, uiLocale.value);
  toast.add({
    title: live.title,
    description: uiLocale.value === 'fr' ? `Ce live est prévu ${date}. Revenez à ce moment-là avec le même lien.` : `This live is planned for ${date}. Come back then with the same link.`,
    color: 'info',
  });
}

async function openLive(id: string) {
  try {
    const live = await $fetch<LiveCard & { canEnd: boolean }>(`/api/live/${encodeURIComponent(id)}`);
    if (live.workshop === 'design') {
      await navigateTo(localePath({ path: '/design', query: { live: id } }), { replace: true });
      return;
    }
    if (live.starts) return tellPlanned({ ...live, starts: live.starts });
    canEndLive.value = live.canEnd;
    course.live.join(id);
  } catch {
    course.live.kept.offer();
    toast.add({
      title: uiLocale.value === 'fr' ? 'Ce live est terminé' : 'This live is over',
      description: uiLocale.value === 'fr' ? 'S’il est publié, sa rediffusion est dans le catalogue.' : 'If it is published, its replay is in the catalog.',
      color: 'warning',
    });
  }
}

function leaveLive() {
  course.live.leave();
  if (smallScreen.value) void navigateTo(localePath('/catalog'));
}

/** Copies the work of a learner to My montages, during the live. */
async function keepLiveCopy() {
  if (await keepMontageCopy(montage.value, 0, course.live.title)) course.live.copySaved();
}

async function saveLeftCopy() {
  const { left } = course.live.kept;
  if (left && await keepMontageCopy(left.work, 0, left.title)) course.live.kept.forget(left.liveId);
}

async function endLive() {
  await $fetch(`/api/live/${course.live.liveId}/end`, { method: 'POST' }).catch(() => { /* over already */ });
}

async function copyLiveLink() {
  const link = new URL(localePath({ path: '/arduino', query: { live: course.live.liveId } }), window.location.origin).href;
  const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  toast.add({ title: copied ? (uiLocale.value === 'fr' ? 'Lien copié' : 'Link copied') : link, color: 'success' });
}
/** A course linked in the address is being loaded. */
const openingCourse = ref(false);
const workspaceRef = ref<HTMLElement | null>(null);
/** The path after the logo: the workshop, then the course open, after the learning path it is kept for. */
const trail = computed(() => {
  if (course.mode === 'recording') return [];
  const workshop = { label: uiLocale.value === 'fr' ? 'atelier' : 'workshop' };
  const path = course.onlyPath ? [{ label: course.onlyPath.title, to: localePath(`/catalog/path/${course.onlyPath.slug}`) }] : [];
  return course.mode === 'edit' ? [workshop] : [workshop, ...path, { label: course.live.title || course.courseTitle || (uiLocale.value === 'fr' ? 'cours' : 'course') }];
});
/** The pointer outside the workbench, for the recording: on which element, and where in it. */
function reportPointer(ev: PointerEvent | DragEvent) {
  const point = pointIn(ev);
  if (point) course.onPointer(point);
}
function reportPress(ev: PointerEvent) {
  const point = pointIn(ev);
  if (point) course.onClick(point);
}
function pointIn(ev: PointerEvent | DragEvent) {
  if (course.mode !== 'recording' && !course.live.role) return null;
  const target = (ev.target as Element | null)?.closest<HTMLElement>('[data-pointer]');
  if (!target) return null;
  const box = target.getBoundingClientRect();
  // On a slide, in its own units: it falls on the same thing whatever its size.
  const unit = target.dataset.pointerWidth && box.width > 0 ? Number(target.dataset.pointerWidth) / box.width : 1;
  return { x: (ev.clientX - box.left) * unit, y: (ev.clientY - box.top) * unit, on: target.dataset.pointer };
}
/** Opening the comments pauses the course: one does not write and watch at once. */
function toggleComments() {
  showComments.value = !showComments.value;
  if (showComments.value && course.status === 'playing') course.togglePlay();
}
watch(() => course.publishedId, () => { showComments.value = false; });
const courseFileInput = ref<HTMLInputElement | null>(null);
const pendingTitle = ref('');
const pendingChapterTitles = ref<string[]>([]);
const publishFor = ref<string | null>(null);
const publishState = ref<'loading' | 'signed-out' | 'empty' | 'ready' | 'sending'>('loading');
const publishTarget = ref('');
const myCourses = ref<Array<{ id: string; title: string }>>([]);
/** Where a finished recording goes: a course of the author, "new" for a draft made on the spot, or "none". */
const pendingTarget = ref('none');
const account = useAuthUser();
const authorApi = useAuthorContents();
const canCreate = computed(() => !!account.value?.verified);
const targetItems = computed(() => [
  ...(canCreate.value ? [{ value: 'new', label: uiLocale.value === 'fr' ? 'Nouveau cours (brouillon)' : 'New course (draft)' }] : []),
  ...myCourses.value.map(mine => ({ value: mine.id, label: mine.title })),
  { value: 'none', label: uiLocale.value === 'fr' ? 'Aucun : garder dans ce navigateur' : 'None: keep in this browser' },
]);
/** The course of the school the open recording was sent to. */
const openedRemoteId = computed(() => course.courses.find(saved => saved.id === course.localId)?.remote?.courseId ?? null);
/** Drafts made for a recording, so that sending again after a failure does not make a second one. */
const draftsMade = new Map<string, string>();

watch(() => course.pending, (pending) => {
  if (!pending || pending.retake) return;
  const day = new Date().toLocaleDateString(uiLocale.value === 'fr' ? 'fr-FR' : 'en-US');
  pendingTitle.value = course.live.ended?.title ?? (uiLocale.value === 'fr' ? `Cours du ${day}` : `Course of ${day}`);
  pendingChapterTitles.value = pending.recording.chapters.map(chapter => chapter.title);
  pendingTarget.value = 'none';
  void loadMyCourses().then(() => {
    // Opened from the page of a draft: the recording is for it, and takes its name.
    const wanted = myCourses.value.find(mine => mine.id === route.query.record);
    if (wanted) pendingTitle.value = wanted.title;
    pendingTarget.value = wanted?.id ?? (canCreate.value ? 'new' : 'none');
  }).catch(() => { /* signed out: the recording stays in this browser */ });
});

/** The courses the author may still change: not withdrawn by the administration. */
async function loadMyCourses() {
  myCourses.value = [];
  const contents = await authorApi.contents();
  myCourses.value = contents.courses.filter(item => item.status !== 'removed').map(item => ({ id: item.id, title: item.title }));
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

async function beginRecording(withVoice: boolean) {
  showCourses.value = false;
  await course.startRecording(withVoice);
}

/** The chapter to record again, until the author chose how. */
const retakeAsked = ref<number | null>(null);
const savingRetake = ref(false);

async function beginRetake(withVoice: boolean) {
  const index = retakeAsked.value;
  retakeAsked.value = null;
  if (index !== null) await course.recordChapterAgain(index, withVoice);
}

async function confirmRetake() {
  savingRetake.value = true;
  await course.saveRetake();
  savingRetake.value = false;
}

/** On a small screen there is no workshop behind the course: closing it leads back to where one came from. */
function closeCourse() {
  if (!smallScreen.value) return course.closeCourse();
  if (window.history.state?.back) router.back();
  else void navigateTo(localePath('/catalog'));
}

async function playSavedCourse(id: string) {
  showCourses.value = false;
  await course.openLocalCourse(id);
}

function onCourseFileChosen(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  showCourses.value = false;
  void course.importCourse(file);
}

function discardRecording() {
  if (window.confirm(uiLocale.value === 'fr' ? 'Jeter cet enregistrement ? Il ne pourra pas être retrouvé.' : 'Discard this recording? It cannot be recovered.')) course.discardPending();
}

async function removeSavedCourse(id: string, title: string) {
  if (window.confirm(uiLocale.value === 'fr' ? `Supprimer « ${title} » de ce navigateur ?` : `Delete “${title}” from this browser?`)) await course.removeCourse(id);
}

async function confirmSaveCourse() {
  const target = pendingTarget.value;
  const id = await course.savePending(pendingTitle.value, pendingChapterTitles.value);
  if (id && target !== 'none') await sendRecording(id, target);
}

/** Lists the rOOm courses the author may attach the recording to. */
async function openPublish(id: string) {
  if (publishFor.value === id) {
    publishFor.value = null;
    return;
  }
  publishFor.value = id;
  publishState.value = 'loading';
  try {
    await loadMyCourses();
    const recordFor = typeof route.query.record === 'string' ? route.query.record : '';
    if (recordFor && !myCourses.value.some(item => item.id === recordFor)) throw new Error('not yours');
    const already = course.courses.find(saved => saved.id === id)?.remote?.courseId;
    publishTarget.value = myCourses.value.find(mine => mine.id === already)?.id
      ?? myCourses.value.find(mine => mine.id === recordFor)?.id
      ?? (canCreate.value ? 'new' : myCourses.value[0]?.id ?? '');
    publishState.value = publishTarget.value ? 'ready' : 'empty';
  } catch {
    publishState.value = 'signed-out';
  }
}

async function confirmPublish() {
  if (!publishFor.value || !publishTarget.value) return;
  publishState.value = 'sending';
  const done = await sendRecording(publishFor.value, publishTarget.value);
  publishState.value = 'ready';
  if (done) publishFor.value = null;
}

/** Sends a recording of this browser to a course of the author, made first when the target is "new". */
async function sendRecording(id: string, target: string): Promise<boolean> {
  const fr = uiLocale.value === 'fr';
  let courseId = target;
  try {
    if (target === 'new') {
      courseId = draftsMade.get(id) ?? '';
      if (!courseId) {
        const saved = course.courses.find(one => one.id === id);
        courseId = (await authorApi.create({ kind: 'tutorial', title: saved?.title ?? pendingTitle.value, type: saved?.live ? 'live' : 'single' })).id;
        draftsMade.set(id, courseId);
      }
    }
    if (!await course.publishCourse(id, courseId)) throw new Error('not sent');
  } catch (error) {
    console.error('[Arduino Course] Could not link the recording', error);
    toast.add({
      title: fr ? 'Envoi impossible' : 'Could not send',
      description: fr
        ? 'L’enregistrement reste dans ce navigateur. Pour réessayer : « Cours », puis « Publier ».'
        : 'The recording stays in this browser. To retry: “Courses”, then “Publish”.',
      color: 'error',
    });
    return false;
  }
  const to = localePath({ path: '/publish', query: { id: courseId } });
  toast.add({
    title: fr ? 'Enregistrement relié au cours' : 'Recording linked to the course',
    description: fr ? 'Relisez-le, puis terminez la publication.' : 'Review it, then finish publishing.',
    color: 'success',
    actions: [{ label: fr ? 'Terminer la publication' : 'Finish publishing', onClick: () => { void navigateTo(to); } }],
  });
  return true;
}

/** Copies an attempt into the saved montages, where it lives on without the course. */
async function keepMontageCopy(data: ArduinoMontage, at: number, live = ''): Promise<boolean> {
  const label = uiLocale.value === 'fr' ? 'Essai' : 'Attempt';
  const name = (live ? `${label} · ${live}` : `${label} · ${course.courseTitle || (uiLocale.value === 'fr' ? 'cours' : 'course')} · ${formatClock(at)}`).slice(0, 60);
  if (accountMontage.signedIn) {
    const ok = await accountMontage.keepCopy(name, JSON.parse(JSON.stringify(data)) as ArduinoMontage);
    toast.add(ok
      ? { title: uiLocale.value === 'fr' ? 'Copié dans Mes créations' : 'Copied to My creations', description: name, color: 'success' }
      : { title: uiLocale.value === 'fr' ? 'Copie impossible' : 'Could not copy', color: 'error' });
    return ok;
  }
  savedMontages.value.unshift({
    id: `save_${Date.now()}`,
    name,
    savedAt: Date.now(),
    data: JSON.parse(JSON.stringify(data)) as ArduinoMontage,
  });
  if (savedMontages.value.length > 30) savedMontages.value = savedMontages.value.slice(0, 30);
  persistSaves();
  toast.add({
    title: uiLocale.value === 'fr' ? 'Copié dans Mes créations' : 'Copied to My creations',
    description: name,
    color: 'success',
  });
  return true;
}

function keepAttempt(id: string) {
  const attempt = course.attempts.find(candidate => candidate.id === id);
  if (attempt) void keepMontageCopy(attempt.montage, attempt.t);
}

function keepCurrentAttempt() {
  void keepMontageCopy(montage.value, course.tryAt);
}

// ---- Blocks ----
async function switchToBlocks() {
  if (montage.value.code.mode === 'blocks') return;
  const { emptyBlocksProgram } = await loadBlocks();
  const hasProgram = montage.value.code.text.trim().length > 0;
  if (hasProgram && !window.confirm(uiLocale.value === 'fr'
    ? 'Programmer en blocs remplace le programme texte par un programme en blocs vide. Les blocs se convertissent en texte, pas l’inverse. Continuer ?'
    : 'Programming with blocks replaces the text program with an empty block program. Blocks turn into text, not the other way. Continue?')) return;
  pushUndoSnapshot();
  montage.value.code = { mode: 'blocks', text: montage.value.code.text, blocks: emptyBlocksProgram() };
  recordAction('code:mode', { mode: 'blocks' });
}

async function convertBlocksToText() {
  if (montage.value.code.mode !== 'blocks') return;
  if (!window.confirm(uiLocale.value === 'fr'
    ? 'Le programme devient du texte que vous pourrez modifier. Il ne pourra plus revenir en blocs. Continuer ?'
    : 'The program becomes text you can edit. It cannot go back to blocks. Continue?')) return;
  const { blocksToText } = await loadBlocks();
  montage.value.code = { mode: 'text', text: blocksToText(montage.value.code.blocks) };
  recordAction('code:mode', { mode: 'text' });
}

/** The C++ generated from the blocks is what compiles, runs and is recorded. */
function onBlocksCode(text: string) {
  if (course.mode === 'watch' || montage.value.code.mode !== 'blocks') return;
  if (montage.value.code.text !== text) montage.value.code.text = text;
}

function onClearSerial() {
  if (course.live.forward({ k: 'serial-clear' })) return;
  serialLines.value = [];
  course.onSerialCleared();
}

// Pre-launch checks recomputed live
const preLaunchProblems = computed(() => runPreLaunchChecks(montage.value, uiLocale.value));
const allProblems = computed<ProblemItem[]>(() => [
  ...compilerProblems.value,
  // What happens while it runs comes before the legs left unconnected.
  ...simSnap.value.problems,
  ...preLaunchProblems.value,
]);

const jsonByteSize = computed(() => new TextEncoder().encode(JSON.stringify(montage.value)).length);

// Examples dropdown menu
const exampleMenuItems = computed<DsMenuItem[][]>(() => [
  ARDUINO_EXAMPLES.map(ex => ({
    label: uiLocale.value === 'fr' ? ex.titleFr : ex.titleEn,
    onSelect: () => loadExample(ex.id),
  })),
]);

function recordAction(act: string, p: Record<string, unknown>, simMs = 0) {
  actionLog.value.push({ t: simMs, act, p });
  if (actionLog.value.length > 500) actionLog.value.shift();
}

function pushUndoSnapshot() {
  undoStack.value.push({
    parts: JSON.parse(JSON.stringify(montage.value.parts)) as ArduinoPart[],
    wires: JSON.parse(JSON.stringify(montage.value.wires)) as ArduinoMontage['wires'],
  });
  if (undoStack.value.length > 120) undoStack.value.shift();
  redoStack.value = [];
}

function undoCircuit() {
  if (isRunning.value || undoStack.value.length === 0) return;
  const prev = undoStack.value.pop()!;
  redoStack.value.push({
    parts: JSON.parse(JSON.stringify(montage.value.parts)) as ArduinoPart[],
    wires: JSON.parse(JSON.stringify(montage.value.wires)) as ArduinoMontage['wires'],
  });
  montage.value.parts = prev.parts;
  montage.value.wires = prev.wires;
  selectedPartIds.value = new Set();
  selectedWireIds.value = new Set();
  recordAction('circuit:undo', {});
  course.onIntent('undo');
}

function redoCircuit() {
  if (isRunning.value || redoStack.value.length === 0) return;
  const next = redoStack.value.pop()!;
  undoStack.value.push({
    parts: JSON.parse(JSON.stringify(montage.value.parts)) as ArduinoPart[],
    wires: JSON.parse(JSON.stringify(montage.value.wires)) as ArduinoMontage['wires'],
  });
  montage.value.parts = next.parts;
  montage.value.wires = next.wires;
  recordAction('circuit:redo', {});
  course.onIntent('redo');
}

function allocatePartId(type: ArduinoPartType): string {
  const prefixMap: Record<ArduinoPartType, string> = {
    'arduino-uno': 'uno',
    'breadboard-400': 'bb',
    'led': 'led',
    'led-rgb': 'rgb',
    'resistor': 'r',
    'pushbutton': 'btn',
    'potentiometer': 'pot',
    'buzzer': 'buz',
    'photoresistor': 'ldr',
    'tmp36': 'tmp',
    'servo': 'srv',
    'hc-sr04': 'us',
    'lcd-1602-i2c': 'lcd',
    'seg7': 'seg',
    'relay': 'rly',
    'dc-motor': 'mot',
    'battery': 'pile',
    'multimeter': 'mm',
    'switch': 'int',
    'diode': 'd',
    'zener': 'dz',
    'capacitor': 'c',
    'npn': 'q',
    'mosfet': 'q',
    'regulator': 'reg',
    'relay-coil': 'k',
  };
  const used = new Set(montage.value.parts.map(p => p.id));
  let candidate = `${prefixMap[type]}${nextPartNum.value++}`;
  while (used.has(candidate)) {
    candidate = `${prefixMap[type]}${nextPartNum.value++}`;
  }
  return candidate;
}

function allocateWireId(): string {
  const used = new Set(montage.value.wires.map(w => w.id));
  let candidate = `w${nextWireNum.value++}`;
  while (used.has(candidate)) {
    candidate = `w${nextWireNum.value++}`;
  }
  return candidate;
}

function onPaletteDragStart(ev: DragEvent, type: Exclude<ArduinoPartType, 'arduino-uno'>) {
  draggingPaletteType.value = type;
  ev.dataTransfer?.setData('application/x-arduino-part', type);
}

/** Puts the board back in a circuit that had none, clear of the rest. */
function addBoard() {
  if (isRunning.value || withBoard.value) return;
  if (montage.value.parts.length >= MAX_PARTS) return;
  pushUndoSnapshot();
  const bottom = Math.max(-1, ...montage.value.parts.map((part) => { const box = getPartWorldBounds(part); return (box.y + box.h) / GRID_PX; }));
  const used = new Set(montage.value.parts.map(part => part.id));
  montage.value.parts.unshift({ id: used.has('uno') ? allocatePartId('arduino-uno') : 'uno', type: 'arduino-uno', x: 0, y: Math.ceil(bottom) + 1, rot: 0 });
  recordAction('part:add', { type: 'arduino-uno' });
  nextTick(() => workbenchRef.value?.fitToScreen());
}

function addPartAtDefault(type: Exclude<ArduinoPartType, 'arduino-uno'>) {
  const cat = getCatalogItem(type);
  if (!cat) return;
  const center = workbenchRef.value?.getViewportCenterGrid() ?? { x: 10, y: -22 };

  // Search spiral around viewport center (and fallback breadboard center) for a valid free spot
  const anchors = [center, { x: 10, y: -22 }];
  for (const anchor of anchors) {
    for (let r = 0; r <= 10; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const candidate: ArduinoPart = {
            id: '__probe__',
            type,
            x: anchor.x + dx,
            y: anchor.y + dy,
            rot: 0,
            props: { ...cat.defaultProps },
          };
          if (canPlacePartAt(candidate, montage.value.parts, montage.value.wires).valid) {
            addPart(type, candidate.x, candidate.y);
            return;
          }
        }
      }
    }
  }
  addPart(type, center.x, center.y);
}

function addPart(type: Exclude<ArduinoPartType, 'arduino-uno'>, x: number, y: number) {
  draggingPaletteType.value = null;
  if (isRunning.value) return;
  if (montage.value.parts.length >= MAX_PARTS) {
    toast.add({
      title: uiLocale.value === 'fr' ? 'Limite atteinte (60 composants)' : 'Part limit reached (60)',
      color: 'warning',
    });
    return;
  }
  const cat = getCatalogItem(type);
  if (!cat) return;

  const newPart: ArduinoPart = {
    id: allocatePartId(type),
    type,
    x: Math.round(x),
    y: Math.round(y),
    rot: 0,
    props: { ...cat.defaultProps },
  };

  const check = canPlacePartAt(newPart, montage.value.parts, montage.value.wires);
  if (!check.valid) {
    toast.add({
      title: uiLocale.value === 'fr' ? 'Placement impossible sur la plaque' : 'Cannot insert here',
      description: uiLocale.value === 'fr'
        ? 'Toutes les pattes doivent tomber sur des trous libres.'
        : 'All pins must land on free breadboard holes.',
      color: 'warning',
    });
    return;
  }

  pushUndoSnapshot();
  montage.value.parts.push(newPart);
  selectedPartIds.value = new Set([newPart.id]);
  selectedWireIds.value = new Set();
  recordAction('part:add', { id: newPart.id, type, x: newPart.x, y: newPart.y });
}

// Track pre-drag positions so a live drag commits cleanly on drop (or reverts if invalid half-snap)
let dragBaseline: CircuitSnapshot | null = null;

function moveParts(deltas: Array<{ id: string; x: number; y: number }>, commit: boolean) {
  if (isRunning.value) return;
  if (!dragBaseline) {
    dragBaseline = {
      parts: JSON.parse(JSON.stringify(montage.value.parts)) as ArduinoPart[],
      wires: JSON.parse(JSON.stringify(montage.value.wires)) as ArduinoMontage['wires'],
    };
  }

  const movedIds = new Set(deltas.map(d => d.id));
  for (const d of deltas) {
    const p = montage.value.parts.find(x => x.id === d.id);
    if (p) {
      p.x = Math.round(d.x);
      p.y = Math.round(d.y);
    }
  }

  // Also translate bends for wires whose BOTH endpoints belong to moved parts (e.g. breadboard + snapped parts)
  const refDelta = deltas[0];
  const baseFirst = refDelta ? dragBaseline.parts.find(p => p.id === refDelta.id) : undefined;
  if (refDelta && baseFirst) {
    const bdx = Math.round(refDelta.x) - baseFirst.x;
    const bdy = Math.round(refDelta.y) - baseFirst.y;
    for (let i = 0; i < montage.value.wires.length; i++) {
      const w = montage.value.wires[i]!;
      const origW = dragBaseline.wires[i];
      if (!origW) continue;
      const fromPart = w.from.split(':')[0]!;
      const toPart = w.to.split(':')[0]!;
      if (movedIds.has(fromPart) && movedIds.has(toPart) && origW.bends.length > 0) {
        w.bends = origW.bends.map(([bx, by]) => [bx + bdx, by + bdy] as [number, number]);
      }
    }
  }

  if (commit) {
    const invalid = deltas.some((d) => {
      const p = montage.value.parts.find(x => x.id === d.id);
      if (!p) return false;
      return !canPlacePartAt(p, montage.value.parts, montage.value.wires).valid;
    });

    if (invalid) {
      montage.value.parts = dragBaseline.parts;
      montage.value.wires = dragBaseline.wires;
      toast.add({
        title: uiLocale.value === 'fr' ? 'Enfichage impossible' : 'Invalid placement',
        description: uiLocale.value === 'fr'
          ? 'Composant à moitié posé ou trou occupé : retour à la position précédente.'
          : 'Half-placed on breadboard or hole occupied: reverted.',
        color: 'warning',
      });
    } else {
      undoStack.value.push(dragBaseline);
      if (undoStack.value.length > 120) undoStack.value.shift();
      redoStack.value = [];
      recordAction('part:move', { deltas });
    }
    dragBaseline = null;
  }
}

function updatePartProp(partId: string, key: string, value: unknown) {
  if (isRunning.value) return;
  const p = montage.value.parts.find(x => x.id === partId);
  if (!p) return;
  pushUndoSnapshot();
  p.props = { ...(p.props ?? {}), [key]: value };
  recordAction('part:update', { id: partId, key, value });
}

function addWire(from: string, to: string, color: string, bends: [number, number][]) {
  if (isRunning.value) return;
  if (montage.value.wires.length >= MAX_WIRES) {
    toast.add({
      title: uiLocale.value === 'fr' ? 'Limite atteinte (120 fils)' : 'Wire limit reached (120)',
      color: 'warning',
    });
    return;
  }
  pushUndoSnapshot();
  const id = allocateWireId();
  montage.value.wires.push({ id, from, to, color, bends });
  selectedWireIds.value = new Set([id]);
  selectedPartIds.value = new Set();
  recordAction('wire:add', { id, from, to, color, bends });
}

let wireBendBaseline: CircuitSnapshot | null = null;

function updateWireBends(wireId: string, bends: [number, number][], commit: boolean) {
  if (isRunning.value) return;
  const w = montage.value.wires.find(x => x.id === wireId);
  if (!w) return;
  if (!wireBendBaseline) {
    wireBendBaseline = {
      parts: JSON.parse(JSON.stringify(montage.value.parts)) as ArduinoPart[],
      wires: JSON.parse(JSON.stringify(montage.value.wires)) as ArduinoMontage['wires'],
    };
  }
  w.bends = bends.map(([bx, by]) => [Math.round(bx), Math.round(by)] as [number, number]);
  if (commit) {
    undoStack.value.push(wireBendBaseline);
    if (undoStack.value.length > 120) undoStack.value.shift();
    redoStack.value = [];
    wireBendBaseline = null;
    recordAction('wire:bends', { id: wireId, bends: w.bends });
  }
}

function updateWireEndpoint(wireId: string, end: 'from' | 'to', pinRef: string) {
  if (isRunning.value) return;
  const w = montage.value.wires.find(x => x.id === wireId);
  if (!w || w[end] === pinRef) return;
  pushUndoSnapshot();
  w[end] = pinRef;
  recordAction('wire:endpoint', { id: wireId, end, pinRef });
}

function updateWireColor(wireId: string, color: string) {
  if (isRunning.value) return;
  const w = montage.value.wires.find(x => x.id === wireId);
  if (!w) return;
  pushUndoSnapshot();
  w.color = color;
  recordAction('wire:color', { id: wireId, color });
}

function updateWireLabel(wireId: string, label: string) {
  if (isRunning.value) return;
  const w = montage.value.wires.find(x => x.id === wireId);
  if (!w) return;
  const clean = label.trim().slice(0, 24);
  if ((w.label ?? '') === clean) return;
  pushUndoSnapshot();
  if (clean) w.label = clean;
  else delete w.label;
  recordAction('wire:label', { id: wireId, label: clean });
}

function onSelectSelection(partIds: string[], wireIds: string[]) {
  selectedPartIds.value = new Set(partIds);
  selectedWireIds.value = new Set(wireIds);
}

function rotateSelected(dir: 1 | -1 = 1) {
  if (isRunning.value || selectedPartIds.value.size === 0) return;
  const snapshot: CircuitSnapshot = {
    parts: JSON.parse(JSON.stringify(montage.value.parts)) as ArduinoPart[],
    wires: JSON.parse(JSON.stringify(montage.value.wires)) as ArduinoMontage['wires'],
  };

  const step = dir === -1 ? 270 : 90;
  for (const id of selectedPartIds.value) {
    const p = montage.value.parts.find(x => x.id === id);
    if (!p || p.type === 'arduino-uno') continue;
    p.rot = (((p.rot + step) % 360) as RotationDeg);
  }

  const invalid = Array.from(selectedPartIds.value).some((id) => {
    const p = montage.value.parts.find(x => x.id === id);
    if (!p) return false;
    return !canPlacePartAt(p, montage.value.parts, montage.value.wires).valid;
  });

  if (invalid) {
    montage.value.parts = snapshot.parts;
    toast.add({
      title: uiLocale.value === 'fr' ? 'Rotation impossible ici' : 'Cannot rotate here',
      description: uiLocale.value === 'fr'
        ? 'Les pattes pivotées doivent rester sur des trous libres.'
        : 'Rotated pins must land on free holes.',
      color: 'warning',
    });
    return;
  }

  undoStack.value.push(snapshot);
  if (undoStack.value.length > 120) undoStack.value.shift();
  redoStack.value = [];
  recordAction('part:rotate', { ids: Array.from(selectedPartIds.value) });
  course.onIntent(dir === -1 ? 'rotate-ccw' : 'rotate');
}

function deleteSelected() {
  if (isRunning.value) return;
  const deletableParts = Array.from(selectedPartIds.value).filter((id) => {
    const p = montage.value.parts.find(x => x.id === id);
    return !!p;
  });
  const deletableWires = Array.from(selectedWireIds.value);
  if (deletableParts.length === 0 && deletableWires.length === 0) return;

  pushUndoSnapshot();
  const delPartSet = new Set(deletableParts);
  const delWireSet = new Set(deletableWires);

  montage.value.parts = montage.value.parts.filter(p => !delPartSet.has(p.id));
  montage.value.wires = montage.value.wires.filter((w) => {
    if (delWireSet.has(w.id)) return false;
    const pFrom = w.from.split(':')[0]!;
    const pTo = w.to.split(':')[0]!;
    return !delPartSet.has(pFrom) && !delPartSet.has(pTo);
  });

  selectedPartIds.value = new Set();
  selectedWireIds.value = new Set();
  recordAction('selection:delete', { parts: deletableParts, wires: deletableWires });
  course.onIntent('delete');
}

/** False when there was nothing to copy. */
function copySelected(): boolean {
  const list = montage.value.parts.filter(p => selectedPartIds.value.has(p.id) && p.type !== 'arduino-uno');
  if (list.length === 0) return false;
  const copiedIds = new Set(list.map(p => p.id));
  const internalWires = montage.value.wires.filter((w) => {
    const pFrom = w.from.split(':')[0]!;
    const pTo = w.to.split(':')[0]!;
    return copiedIds.has(pFrom) && copiedIds.has(pTo);
  });
  clipboardData.value = {
    parts: JSON.parse(JSON.stringify(list)) as ArduinoPart[],
    wires: JSON.parse(JSON.stringify(internalWires)) as ArduinoWire[],
  };
  return true;
}

function pasteClipboard(intent: 'paste' | 'duplicate' = 'paste') {
  if (isRunning.value || clipboardData.value.parts.length === 0) return;
  if (montage.value.parts.length + clipboardData.value.parts.length > MAX_PARTS) return;
  pushUndoSnapshot();

  const idMap = new Map<string, string>();
  const newPartIds: string[] = [];
  for (const src of clipboardData.value.parts) {
    const newId = allocatePartId(src.type);
    idMap.set(src.id, newId);
    const copy: ArduinoPart = {
      ...JSON.parse(JSON.stringify(src)) as ArduinoPart,
      id: newId,
      x: src.x + 2,
      y: src.y + 2,
    };
    montage.value.parts.push(copy);
    newPartIds.push(newId);
  }

  const newWireIds: string[] = [];
  for (const w of clipboardData.value.wires) {
    if (montage.value.wires.length >= MAX_WIRES) break;
    const [fromPart, fromPin] = w.from.split(':');
    const [toPart, toPin] = w.to.split(':');
    const mappedFrom = fromPart && idMap.has(fromPart) ? `${idMap.get(fromPart)}:${fromPin}` : w.from;
    const mappedTo = toPart && idMap.has(toPart) ? `${idMap.get(toPart)}:${toPin}` : w.to;
    const wid = allocateWireId();
    montage.value.wires.push({
      id: wid,
      from: mappedFrom,
      to: mappedTo,
      color: w.color,
      bends: w.bends.map(([bx, by]) => [bx + 2, by + 2] as [number, number]),
    });
    newWireIds.push(wid);
  }

  selectedPartIds.value = new Set(newPartIds);
  selectedWireIds.value = new Set(newWireIds);
  recordAction('selection:paste', { parts: newPartIds, wires: newWireIds });
  course.onIntent(intent);
}

function duplicateSelected() {
  copySelected();
  pasteClipboard('duplicate');
}

function resetWorkbench() {
  if (isRunning.value) return;
  pushUndoSnapshot();
  montage.value.parts = [
    { id: 'uno', type: 'arduino-uno', x: 0, y: 0, rot: 0 },
    { id: 'bb1', type: 'breadboard-400', x: 0, y: -24, rot: 0 },
  ];
  montage.value.wires = [];
  selectedPartIds.value = new Set();
  selectedWireIds.value = new Set();
  recordAction('workbench:reset', {});
  course.onIntent('reset');
  nextTick(() => workbenchRef.value?.fitToScreen());
}

// ---- Named saved montages (#11) ----
function loadSavesFromStorage() {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (raw) savedMontages.value = JSON.parse(raw) as SavedMontage[];
  } catch {
    savedMontages.value = [];
  }
}

function persistSaves() {
  try {
    localStorage.setItem(SAVES_KEY, JSON.stringify(savedMontages.value));
  } catch {
    // storage full / unavailable: ignore
  }
}

function openSaveModal() {
  if (isRunning.value) return;
  saveNameInput.value = accountMontage.foreign?.title ?? `Circuit ${new Date().toLocaleDateString()}`;
  showSaveModal.value = true;
}

async function openAccountMontage(id: string) {
  stopSimulation();
  runtime?.clearEeprom();
  if (!(await accountMontage.open(id))) {
    toast.add({ title: uiLocale.value === 'fr' ? 'Circuit introuvable' : 'Circuit not found', color: 'error' });
    return;
  }
  compilerProblems.value = [];
  compileResult.value = null;
  undoStack.value = [];
  redoStack.value = [];
  selectedPartIds.value = new Set();
  selectedWireIds.value = new Set();
  nextTick(() => workbenchRef.value?.fitToScreen());
}

async function confirmSaveMontage() {
  const name = saveNameInput.value.trim().slice(0, 40);
  if (!name) return;
  if (accountMontage.signedIn) {
    const saved = await accountMontage.saveAs(name);
    showSaveModal.value = false;
    toast.add(saved
      ? { title: uiLocale.value === 'fr' ? 'Enregistré dans Mes créations' : 'Saved to My creations', description: uiLocale.value === 'fr' ? 'Les changements suivants sont sauvegardés automatiquement.' : 'Further changes are saved automatically.', color: 'success' }
      : { title: uiLocale.value === 'fr' ? 'Enregistrement impossible' : 'Could not save', description: accountMontage.lastError ?? undefined, color: 'error' });
    return;
  }
  const data = JSON.parse(JSON.stringify(montage.value)) as ArduinoMontage;
  const existing = savedMontages.value.find(s => s.name === name);
  if (existing) {
    existing.data = data;
    existing.savedAt = Date.now();
  } else {
    savedMontages.value.unshift({ id: `save_${Date.now()}`, name, savedAt: Date.now(), data });
  }
  if (savedMontages.value.length > 30) savedMontages.value = savedMontages.value.slice(0, 30);
  persistSaves();
  showSaveModal.value = false;
  toast.add({
    title: uiLocale.value === 'fr' ? 'Circuit sauvegardé' : 'Circuit saved',
    description: name,
    color: 'success',
  });
}

function loadSavedMontage(id: string) {
  const s = savedMontages.value.find(x => x.id === id);
  if (!s) return;
  stopSimulation();
  runtime?.clearEeprom();
  montage.value = JSON.parse(JSON.stringify(s.data)) as ArduinoMontage;
  compilerProblems.value = [];
  compileResult.value = null;
  undoStack.value = [];
  redoStack.value = [];
  selectedPartIds.value = new Set();
  selectedWireIds.value = new Set();
  accountMontage.detach();
  recordAction('montage:load-saved', { id: s.id, name: s.name });
  course.onIntent('open');
  nextTick(() => workbenchRef.value?.fitToScreen());
}

function deleteSavedMontage(id: string) {
  savedMontages.value = savedMontages.value.filter(s => s.id !== id);
  persistSaves();
}

const savesMenuItems = computed<DsMenuItem[][]>(() => {
  if (accountMontage.signedIn) {
    const head: DsMenuItem[] = [{
      label: uiLocale.value === 'fr' ? 'Enregistrer dans Mes créations…' : 'Save to My creations…',
      icon: 'i-heroicons-bookmark',
      onSelect: openSaveModal,
    }, {
      label: uiLocale.value === 'fr' ? 'Gérer Mes créations' : 'Manage My creations',
      icon: 'i-heroicons-squares-2x2',
      to: localePath('/me/creations?type=circuit'),
    }];
    const list: DsMenuItem[] = accountMontage.mine.length === 0
      ? [{ label: uiLocale.value === 'fr' ? '(aucun circuit)' : '(no circuit)', disabled: true }]
      : accountMontage.mine.slice(0, 30).map(item => ({
        label: item.title,
        icon: accountMontage.current?.id === item.id ? 'i-heroicons-check' : 'i-heroicons-cpu-chip',
        onSelect: () => void openAccountMontage(item.id),
      }));
    return [head, list];
  }
  const header: DsMenuItem[] = [{
    label: uiLocale.value === 'fr' ? 'Sauvegarder le circuit actuel…' : 'Save current circuit…',
    icon: 'i-heroicons-bookmark',
    onSelect: openSaveModal,
  }];
  const saves: DsMenuItem[] = savedMontages.value.length === 0
    ? [{ label: uiLocale.value === 'fr' ? '(aucun circuit sauvegardé)' : '(no saved circuits)', disabled: true }]
    : savedMontages.value.map(s => ({
      label: s.name,
      icon: 'i-heroicons-cpu-chip',
      onSelect: () => loadSavedMontage(s.id),
    }));
  return [header, saves];
});

// ---- Image export (#12) ----
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportMontageSvg() {
  const svgStr = workbenchRef.value?.exportSvgMarkup(false);
  if (!svgStr) {
    toast.add({ title: uiLocale.value === 'fr' ? 'Rien à exporter' : 'Nothing to export', color: 'warning' });
    return;
  }
  downloadBlob(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }), 'circuit-arduino.svg');
}

function exportMontagePng() {
  const svgStr = workbenchRef.value?.exportSvgMarkup(false);
  if (!svgStr) {
    toast.add({ title: uiLocale.value === 'fr' ? 'Rien à exporter' : 'Nothing to export', color: 'warning' });
    return;
  }
  const svgUrl = URL.createObjectURL(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }));
  const img = new Image();
  img.onload = () => {
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, img.width * scale);
    canvas.height = Math.max(1, img.height * scale);
    const ctx = canvas.getContext('2d');
    URL.revokeObjectURL(svgUrl);
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    canvas.toBlob((png) => {
      if (png) downloadBlob(png, 'circuit-arduino.png');
    }, 'image/png');
  };
  img.onerror = () => {
    URL.revokeObjectURL(svgUrl);
    toast.add({ title: uiLocale.value === 'fr' ? 'Export impossible' : 'Export failed', color: 'error' });
  };
  img.src = svgUrl;
}

/** The program as a sketch to open in the Arduino IDE (spec, "Télécharger le programme"). */
function downloadSketch() {
  downloadBlob(new Blob([montage.value.code.text], { type: 'text/plain;charset=utf-8' }), 'sketch.ino');
}

const exportMenuItems = computed<DsMenuItem[][]>(() => [[
  { label: uiLocale.value === 'fr' ? 'Programme (.ino)' : 'Sketch (.ino)', icon: 'i-heroicons-document-text', onSelect: downloadSketch },
  { label: uiLocale.value === 'fr' ? 'Image PNG' : 'PNG image', icon: 'i-heroicons-photo', onSelect: exportMontagePng },
  { label: 'SVG', icon: 'i-heroicons-code-bracket', onSelect: exportMontageSvg },
]]);

function loadExample(exampleId: string) {
  const ex = ARDUINO_EXAMPLES.find(e => e.id === exampleId);
  if (!ex) return;
  stopSimulation();
  runtime?.clearEeprom();
  montage.value = JSON.parse(JSON.stringify(ex.montage)) as ArduinoMontage;
  compilerProblems.value = [];
  compileResult.value = null;
  undoStack.value = [];
  redoStack.value = [];
  selectedPartIds.value = new Set();
  selectedWireIds.value = new Set();
  accountMontage.detach();
  recordAction('example:load', { id: exampleId });
  course.onIntent('example');
  nextTick(() => workbenchRef.value?.fitToScreen());
}

/** An example of the workshop: /arduino?example=<id>, as the tutor and the search offer them. */
function openLinkedExample() {
  const { example, ...query } = route.query;
  if (typeof example !== 'string') return;
  // Reloading the page must not put the example back over what was made of it.
  void router.replace({ query });
  const content = ({ parts, wires, code }: ArduinoMontage) => JSON.stringify([parts, wires, code.text]);
  const now = content(montage.value);
  const kept = accountMontage.current !== null || [STARTER_MONTAGE, ...ARDUINO_EXAMPLES.map(one => one.montage)].some(one => content(one) === now);
  if (!kept && !window.confirm(uiLocale.value === 'fr'
    ? 'Ouvrir cet exemple ? Il remplace le circuit en cours, qui n’est pas enregistré.'
    : 'Open this example? It replaces the current circuit, which is not saved.')) return;
  if (inCourse.value) course.closeCourse();
  loadExample(example);
}
watch(() => route.query.example, (example) => { if (example) openLinkedExample(); });

// Launch / Compilation / Simulation
/** The message that offers to try again, out of date at the next launch. */
let launchFailed: number | undefined;
async function handleLaunchOrRestart(byStep = false) {
  // A replayed course launches the simulation itself; a paused recording changes nothing.
  if (compiling.value || course.mode === 'watch' || course.recPaused || course.live.forward({ k: 'run' })) return;
  course.onIntent(byStep ? 'step' : isRunning.value ? 'restart' : 'run');
  compilerProblems.value = [];
  if (launchFailed !== undefined) toast.remove(launchFailed);

  // Blocking pre-launch checks (5V-GND short, empty or >100KB code)
  const blocking = preLaunchProblems.value.filter(p => p.severity === 'error');
  if (blocking.length > 0) {
    bottomTab.value = 'problems';
    toast.add({
      title: uiLocale.value === 'fr' ? 'Lancement bloqué' : 'Launch Blocked',
      description: blocking[0]!.message,
      color: 'error',
    });
    return;
  }

  compiling.value = true;
  try {
    // Without a board there is nothing to compile: the circuit is simply powered.
    const res = withBoard.value
      ? await $fetch<CompileResponse>('/api/arduino/compile', { method: 'POST', body: { board: 'uno', code: montage.value.code.text, ...(byStep ? { debug: true } : {}) } })
      : NO_BOARD_PROGRAM;
    if (course.recPaused) {
      // Paused meanwhile: the launch is for when the recording goes on, or it would not hold it.
      await until(() => course.recPaused).toBe(false);
      if (course.mode !== 'recording') return;
    }

    if (!res.ok) {
      compilerProblems.value = res.errors.map((err, idx) => ({
        id: `cmp:${idx}:${err.line}`,
        severity: 'error',
        source: 'compiler',
        line: err.line,
        column: err.column,
        message: translateCompileError(err, uiLocale.value),
        rawMessage: err.raw,
      }));
      bottomTab.value = 'problems';
      course.onCompileFailed(res.errors);
      toast.add({
        title: uiLocale.value === 'fr' ? 'Erreur de compilation' : 'Compilation Failed',
        description: compilerProblems.value[0]?.message ?? '',
        color: 'error',
      });
      return;
    }

    if (byStep && !res.debug) {
      toast.add({
        title: uiLocale.value === 'fr' ? 'Pas à pas indisponible' : 'Step by step unavailable',
        description: uiLocale.value === 'fr' ? 'Le service de compilation n’est pas à jour. « Lancer » fonctionne.' : 'The compilation service is not up to date. “Run” works.',
        color: 'error',
      });
      return;
    }

    compileResult.value = res;
    // The compiler's warnings do not prevent the launch; they are listed in Problems.
    compilerProblems.value = res.warnings.map((warning, idx) => ({
      id: `cmp:w${idx}:${warning.line}`,
      severity: 'warning',
      source: 'compiler',
      line: warning.line,
      column: warning.column,
      message: warning.raw,
    }));
    startSimulation(res);
    if (byStep) {
      // The program and its variables are what one looks at now.
      bottomTab.value = 'vars';
      openedSerialOnFirstByte = true;
      layout.folded.first = false;
      layout.folded.second = false;
    }
    course.onSimStarted(res);
  } catch (err) {
    const fr = uiLocale.value === 'fr';
    const failure = err as { statusCode?: number; data?: { data?: { retryAfterSeconds?: number } } };
    let title = fr ? 'Service de compilation indisponible' : 'Compilation service unavailable';
    let description = fr
      ? 'Impossible de joindre le compilateur. Votre circuit est intact : réessayez dans un instant.'
      : 'The compiler could not be reached. Your circuit is intact: retry in a moment.';
    if (failure.statusCode === 429) {
      const wait = failure.data?.data?.retryAfterSeconds ?? 60;
      title = fr ? 'Trop de compilations' : 'Too many compilations';
      description = fr
        ? `La limite par minute est atteinte. Réessayez dans ${wait} s.`
        : `The per-minute limit is reached. Retry in ${wait} s.`;
    } else if (failure.statusCode === 413) {
      title = fr ? 'Programme trop long' : 'Program too long';
      description = fr ? 'Le programme dépasse la limite de 100 Ko.' : 'The program exceeds the 100 KB limit.';
    }
    launchFailed = toast.add({
      title,
      description,
      color: 'error',
      actions: failure.statusCode === 413
        ? undefined
        : [{ label: fr ? 'Réessayer' : 'Retry', onClick: () => { void handleLaunchOrRestart(byStep); } }],
    });
    console.error('[Arduino Compile Error]', err);
  } finally {
    compiling.value = false;
  }
}

function flushSerialBuffer() {
  if (pendingSerialChunks.length === 0) return;
  const combined = pendingSerialChunks.join('');
  pendingSerialChunks = [];
  // Keep last 2,000 lines (spec)
  const incoming = combined.split(/(?<=\n)/);
  serialLines.value.push(...incoming);
  if (serialLines.value.length > 2000) {
    serialLines.value.splice(0, serialLines.value.length - 2000);
  }
}

/** Adds text to the serial monitor, which redraws at most thirty times a second. */
function showSerialText(chunk: string) {
  pendingSerialChunks.push(chunk);
  if (!serialFlushTimer) {
    serialFlushTimer = setTimeout(() => {
      serialFlushTimer = null;
      flushSerialBuffer();
    }, 33);
  }
}

function getRuntime(): ArduinoRuntime {
  runtime ??= new ArduinoRuntime({
    onSnapshot: (snap) => {
      // A course that holds what its simulation showed is drawn from its recording:
      // the simulation computed alongside stays out of sight.
      if (!course.simHidden) simSnap.value = snap;
      course.onSimSnapshot(snap);
    },
    onSerialText: (chunk) => {
      if (course.onSimOutput(chunk)) return;
      // In a replayed course the tabs follow the recording, which already holds this switch.
      if (!openedSerialOnFirstByte && course.mode !== 'watch') {
        openedSerialOnFirstByte = true;
        bottomTab.value = 'serial';
      }
      showSerialText(chunk);
    },
    onActionLog: (entry) => {
      actionLog.value.push(entry);
      if (actionLog.value.length > 500) actionLog.value.shift();
      course.onSimAction(entry);
    },
    onStarted: eeprom => course.onSimEeprom(eeprom),
    // Also reached when a replayed course resets the board, at the exact instant it did.
    onBoardReset: () => {
      if (course.onSimBoardReset()) return;
      serialLines.value = [];
      pendingSerialChunks = [];
    },
    onError: (message) => {
      toast.add({
        title: uiLocale.value === 'fr' ? 'La simulation s’est arrêtée' : 'The simulation stopped',
        description: message,
        color: 'error',
      });
      console.error('[Arduino Simulation Error]', message);
    },
  });
  return runtime;
}

// The serial monitor opens on the first character received after a launch.
let openedSerialOnFirstByte = false;

function startSimulation({ hex, debug }: CompileSuccessResponse) {
  stopSimulation();
  // Clear Serial on Launch (preserved on Stop per spec)
  serialLines.value = [];
  pendingSerialChunks = [];
  openedSerialOnFirstByte = false;
  getRuntime().start(montage.value, hex, uiLocale.value, debug);
}

function stopSimulation() {
  course.onSimStopped();
  if (serialFlushTimer) {
    clearTimeout(serialFlushTimer);
    serialFlushTimer = null;
  }
  flushSerialBuffer();
  runtime?.stop();
  simSnap.value = {
    ...simSnap.value,
    running: false,
    paused: false,
    autoPauseReason: null,
    ledL: false,
    ledTX: false,
    ledRX: false,
    componentVisuals: {},
    pinOverload: {},
    problems: [],
    trace: undefined,
    vars: undefined,
  };
}

/** The commands of a program run line by line. */
function stepProgram(command: StepCommand) {
  if (!simSnap.value.trace || course.mode === 'watch' || course.live.remote || course.recPaused) return;
  if (command !== 'next') course.onIntent(`step-${command}`);
  runtime?.step(command);
}

/** The Stop button. */
function askStop() {
  if (!course.live.forward({ k: 'stop' })) stopSimulation();
}

function resumeSimulation() {
  if (course.live.forward({ k: 'resume' })) return;
  runtime?.resume();
}

function onSimButtonState(partId: string, pressed: boolean) {
  if (course.live.forward({ k: 'press', id: partId, down: pressed })) return;
  // The simulation and the recording are both stopped: the gesture counts when they go on.
  if (course.recPaused) heldGestures.push([partId, pressed]);
  else runtime?.setButtonPressed(partId, pressed);
}

/** Buttons pressed or let go during a pause of the recording. */
let heldGestures: Array<[partId: string, pressed: boolean]> = [];
watch(() => course.recPaused, (paused) => {
  if (paused) return;
  if (course.mode === 'recording') for (const [partId, pressed] of heldGestures) runtime?.setButtonPressed(partId, pressed);
  heldGestures = [];
});

function onSimSensorChange(partId: string, patch: Record<string, number>) {
  // Update montage live props too so visual readout updates immediately
  const p = montage.value.parts.find(x => x.id === partId);
  if (p) p.props = { ...(p.props ?? {}), ...patch };
  if (!course.live.forward({ k: 'sensor', id: partId, patch })) runtime?.updateSensorOrDial(partId, patch);
}

function onUnoReset() {
  if (course.live.forward({ k: 'reset' })) return;
  if (isRunning.value) {
    serialLines.value = [];
    runtime?.resetBoard();
  }
}

function onSendSerial(text: string) {
  if (course.live.forward({ k: 'serial', text })) return;
  runtime?.sendSerialInput(text);
}

// Share / JSON Modal
function openShareModal() {
  const json = JSON.stringify(montage.value, null, 2);
  jsonEditorText.value = json;
  try {
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(montage.value))));
    shareUrl.value = `${window.location.origin}${window.location.pathname}#m=${encoded}`;
  } catch {
    shareUrl.value = window.location.href;
  }
  showShareModal.value = true;
}

async function copyShareLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value);
    toast.add({
      title: uiLocale.value === 'fr' ? 'Lien copié' : 'Link copied',
      color: 'success',
    });
  } catch {
    // ignore
  }
}

function downloadJson() {
  const blob = new Blob([jsonEditorText.value], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'circuit-arduino.json';
  a.click();
  URL.revokeObjectURL(url);
}

function importJson() {
  try {
    const parsed = JSON.parse(jsonEditorText.value) as ArduinoMontage;
    if (!parsed || parsed.format !== 1 || !Array.isArray(parsed.parts) || !Array.isArray(parsed.wires)) {
      throw new Error('Invalid format');
    }
    if (new TextEncoder().encode(jsonEditorText.value).length > MAX_MONTAGE_BYTES) {
      throw new Error('Circuit > 200 KB');
    }
    stopSimulation();
    runtime?.clearEeprom();
    montage.value = parsed;
    accountMontage.detach();
    showShareModal.value = false;
    nextTick(() => workbenchRef.value?.fitToScreen());
  } catch {
    toast.add({
      title: uiLocale.value === 'fr' ? 'JSON invalide' : 'Invalid JSON',
      color: 'error',
    });
  }
}

// Auto-save 1s after last change
let saveTimer: ReturnType<typeof setTimeout> | null = null;
watch(montage, () => {
  // A course shows its own montage, and an attempt is kept with the course: neither replaces the visitor's work.
  if (inCourse.value || course.retake || course.live.showingShare) return;
  autoSaving.value = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(montage.value));
    } catch {
      // ignore storage quota errors
    }
    autoSaving.value = false;
  }, 1000);
}, { deep: true });

// Global Keyboard Shortcuts (ignored when typing inside Monaco / input / textarea)
function onGlobalKeyDown(ev: KeyboardEvent) {
  const target = ev.target as HTMLElement | null;
  const inInput = target && (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    Boolean(target.closest('.monaco-editor'))
  );

  // While a course plays, the keyboard drives the player (Space, arrows) and nothing else.
  if (course.mode === 'watch') {
    const tag = target?.tagName ?? '';
    const typing = target && !target.closest('.monaco-editor') && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);
    if (typing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === ' ') {
      // A focused button takes Space for itself: the one just clicked must not act twice.
      if (tag === 'BUTTON') return;
      ev.preventDefault();
      course.togglePlay();
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      course.skip(-1);
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      course.skip(1);
    }
    return;
  }
  if (course.mode === 'recording' && course.recPaused) return;
  if (!inInput && !ev.metaKey && !ev.ctrlKey && !ev.altKey && show.key(ev.key)) {
    ev.preventDefault();
    return;
  }

  if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
    ev.preventDefault();
    void handleLaunchOrRestart();
    return;
  }
  if (ev.key === 'F10' && simSnap.value.trace) {
    ev.preventDefault();
    stepProgram(simSnap.value.trace.mode === 'free' ? 'hold' : 'next');
    return;
  }

  if (ev.defaultPrevented || inInput || isRunning.value) return;

  const mod = ev.metaKey || ev.ctrlKey;
  if (mod && ev.key.toLowerCase() === 'z') {
    ev.preventDefault();
    if (ev.shiftKey) redoCircuit();
    else undoCircuit();
    return;
  }
  if (mod && ev.key.toLowerCase() === 'c') {
    ev.preventDefault();
    if (copySelected()) course.onIntent('copy');
    return;
  }
  if (mod && ev.key.toLowerCase() === 'v') {
    ev.preventDefault();
    pasteClipboard();
    return;
  }
  if (mod && ev.key.toLowerCase() === 'd') {
    ev.preventDefault();
    duplicateSelected();
    return;
  }
  if (ev.key.toLowerCase() === 'r' && !mod) {
    ev.preventDefault();
    rotateSelected(ev.shiftKey ? -1 : 1);
    return;
  }
  if (ev.key === 'Delete' || ev.key === 'Backspace') {
    ev.preventDefault();
    deleteSelected();
    return;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.key)) {
    const dx = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    const dy = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
    if (selectedPartIds.value.size > 0) {
      ev.preventDefault();
      const deltas = Array.from(selectedPartIds.value)
        .map(id => montage.value.parts.find(p => p.id === id))
        .filter((p): p is ArduinoPart => !!p && !p.props?.locked)
        .map(p => ({ id: p.id, x: p.x + dx, y: p.y + dy }));
      moveParts(deltas, true);
    } else if (selectedWireIds.value.size > 0) {
      ev.preventDefault();
      for (const wid of selectedWireIds.value) {
        const w = montage.value.wires.find(x => x.id === wid);
        if (!w) continue;
        if (w.bends.length > 0) {
          const next = w.bends.map(([bx, by]) => [bx + dx, by + dy] as [number, number]);
          updateWireBends(w.id, next, true);
        } else {
          const fp = getPinWorldPosition(montage.value.parts, w.from);
          const tp = getPinWorldPosition(montage.value.parts, w.to);
          if (fp && tp) {
            const mx = Math.round((fp.x + tp.x) / 2) + dx;
            const my = Math.round((fp.y + tp.y) / 2) + dy;
            updateWireBends(w.id, [[mx, my]], true);
          }
        }
      }
    }
  }
}

// Auto-pause on hidden tab
function onVisibilityChange() {
  // A replayed course pauses itself, and with it its simulation.
  if (!runtime || !simSnap.value.running || course.mode === 'watch') return;
  if (document.hidden) {
    runtime.pause('hidden');
  } else if (simSnap.value.paused && simSnap.value.autoPauseReason === 'hidden') {
    runtime.resume();
  }
}

onMounted(() => {
  // Restore from URL share hash or localStorage
  try {
    if (window.location.hash.startsWith('#m=')) {
      const raw = decodeURIComponent(escape(atob(window.location.hash.slice(3))));
      const parsed = JSON.parse(raw) as ArduinoMontage;
      if (parsed?.format === 1 && Array.isArray(parsed.parts)) {
        montage.value = parsed;
      }
    } else {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as ArduinoMontage;
        if (parsed?.format === 1 && Array.isArray(parsed.parts)) {
          montage.value = parsed;
        }
      }
    }
  } catch {
    // fallback to default starter montage
  }

  loadSavesFromStorage();
  void accountMontage.refresh();
  // A montage of the account: /arduino?circuit=<id> (`montage` in the links made before)
  const wanted = route.query.circuit ?? route.query.montage;
  const montageReady = typeof wanted === 'string' && wanted ? openAccountMontage(wanted).catch(() => {}) : Promise.resolve();
  openLinkedExample();
  void tutor.refresh();
  // The conversation begun in the search field goes on here.
  if (tutor.messages.value.length > 0) showTutor.value = true;
  // A link to a published course: /arduino?course=<id of the rOOm course>
  const linked = route.query.course;
  const startAt = Number(route.query.t);
  openingCourse.value = typeof linked === 'string' && linked !== '';
  void montageReady.then(async () => {
    // The language just changed: back to the course that was open, where it was.
    if (await course.reopenCourse()) return;
    if (typeof linked === 'string' && linked) await course.openPublishedCourse(linked, Number.isFinite(startAt) && startAt > 0 ? startAt : undefined);
  }).finally(() => { openingCourse.value = false; });
  // A live in progress: /arduino?live=<id>
  if (typeof route.query.live === 'string' && route.query.live) void openLive(route.query.live);
  else course.live.kept.offer();
  // Coming from the publication wizard: record the course here, then send it to that course.
  if (typeof route.query.record === 'string' && route.query.record) showCourses.value = true;
  if (route.query.teach) openTeaching();
  window.addEventListener('keydown', onGlobalKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
});

onUnmounted(() => {
  window.removeEventListener('keydown', onGlobalKeyDown);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  if (saveTimer) clearTimeout(saveTimer);
  stopSimulation();
  runtime?.dispose();
  runtime = null;
});
</script>
