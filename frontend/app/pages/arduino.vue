<template>
  <div class="h-dvh w-screen flex flex-col overflow-hidden bg-gray-100 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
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
          ? 'Câbler et simuler un montage demande un écran d’ordinateur (1024 px minimum). Les cours, eux, se regardent aussi sur tablette et téléphone.'
          : 'Wiring and simulating a circuit needs a computer screen (1024 px minimum). Courses can also be watched on a tablet or a phone.' }}
      </p>
      <DsButton :to="localePath('/catalog')" icon="i-heroicons-academic-cap">
        {{ uiLocale === 'fr' ? 'Voir les cours' : 'See the courses' }}
      </DsButton>
      </template>
    </div>

    <!-- Top Toolbar (reusing rOOm IDE header conventions) -->
    <header class="h-11 shrink-0 flex items-center justify-between gap-2 px-3 whitespace-nowrap border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
      <div class="flex items-center gap-3">
        <!-- No way out during a recording: it would be lost. -->
        <div class="font-bold text-lg tracking-tight">
          <LayoutLogo :to="course.mode === 'recording' ? undefined : localePath('/')" :trail="trail" />
        </div>

        <!-- Recording in progress: the clock, pause, chapters, end -->
        <div
          v-if="course.mode === 'recording'"
          class="flex items-center gap-1.5 pl-2 pr-1 py-0.5 rounded-full border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40"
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
            <span class="px-1.5 rounded bg-red-600 text-white text-xs font-bold" data-testid="live-on">{{ uiLocale === 'fr' ? 'EN DIRECT' : 'LIVE' }}</span>
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-users" data-testid="live-panel-toggle" @click="showLivePanel = !showLivePanel">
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
          size="xs"
          variant="soft"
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
          <DsButton size="xs" variant="soft" color="neutral" icon="i-heroicons-book-open" trailing-icon="i-heroicons-chevron-down-20-solid" :disabled="course.recPaused">
            <span :class="{ 'hidden xl:inline': course.mode === 'recording' }">
              {{ uiLocale === 'fr' ? 'Exemples (12)' : 'Examples (12)' }}
            </span>
          </DsButton>
        </DsMenu>

        <!-- Saved Montages -->
        <DsMenu v-if="!inCourse" :items="savesMenuItems">
          <DsButton size="xs" variant="soft" color="neutral" icon="i-heroicons-bookmark" trailing-icon="i-heroicons-chevron-down-20-solid" :disabled="isRunning || course.recPaused">
            <span :class="{ 'hidden xl:inline': course.mode === 'recording' }">
              Montages
              <span v-if="savedMontages.length > 0" class="opacity-60">({{ savedMontages.length }})</span>
            </span>
          </DsButton>
        </DsMenu>

        <!-- Undo / Redo (circuit history separate from code editor) -->
        <div v-if="course.mode !== 'watch'" class="flex items-center gap-0.5 border-l border-gray-200 dark:border-gray-700 pl-2">
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-arrow-uturn-left"
            :disabled="undoStack.length === 0 || isRunning || course.recPaused"
            :title="uiLocale === 'fr' ? 'Annuler (Ctrl/Cmd+Z)' : 'Undo (Ctrl/Cmd+Z)'"
            @click="undoCircuit"
          />
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-arrow-uturn-right"
            :disabled="redoStack.length === 0 || isRunning || course.recPaused"
            :title="uiLocale === 'fr' ? 'Rétablir (Ctrl/Cmd+Maj+Z)' : 'Redo (Ctrl/Cmd+Shift+Z)'"
            @click="redoCircuit"
          />
        </div>
      </div>

      <!-- Center Simulation Controls (a replayed course runs the simulation by itself) -->
      <div v-if="course.mode !== 'watch'" class="flex items-center gap-2">
        <DsButton
          size="xs"
          color="primary"
          variant="solid"
          :loading="compiling"
          :disabled="course.recPaused"
          :icon="isRunning ? 'i-heroicons-arrow-path' : 'i-heroicons-play'"
          @click="handleLaunchOrRestart"
        >
          {{ isRunning
            ? (uiLocale === 'fr' ? 'Relancer' : 'Restart')
            : (uiLocale === 'fr' ? 'Lancer' : 'Run') }}
        </DsButton>

        <DsButton
          v-if="isRunning"
          size="xs"
          color="error"
          variant="soft"
          icon="i-heroicons-stop"
          :disabled="course.recPaused"
          @click="askStop"
        >
          {{ uiLocale === 'fr' ? 'Arrêter' : 'Stop' }}
        </DsButton>

        <DsButton
          v-if="simSnap.paused && !course.recPaused"
          size="xs"
          color="warning"
          variant="soft"
          icon="i-heroicons-play"
          @click="resumeSimulation"
        >
          {{ uiLocale === 'fr' ? 'Reprendre' : 'Resume' }}
        </DsButton>
      </div>
      <div v-else class="max-lg:hidden text-xs text-gray-500 flex items-center gap-1.5">
        <Icon name="i-heroicons-eye" class="size-4" />
        {{ course.live.role
          ? (uiLocale === 'fr' ? 'Vous suivez l’instructeur en direct' : 'You are following the instructor live')
          : (uiLocale === 'fr' ? 'Lecture du cours : mettez en pause pour reprendre la main' : 'Watching the course: pause to take control') }}
      </div>

      <!-- Right Controls: Action Log, Share/JSON, i18n, Theme -->
      <div class="flex items-center gap-1.5">
        <!-- A recording does not capture these windows: they are put away while it runs. -->
        <template v-if="course.mode !== 'recording' && !smallScreen">
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-clipboard-document-list"
            :title="uiLocale === 'fr' ? 'Nomenclature' : 'Bill of materials'"
            @click="showBom = true"
          >
            BOM
          </DsButton>
          <DsButton
            v-if="course.mode === 'edit'"
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-ri-box-3-line"
            :title="uiLocale === 'fr' ? 'Concevoir un boîtier en 3D autour des composants de ce montage' : 'Design a 3D enclosure around the parts of this circuit'"
            :to="localePath({ path: '/design', query: { parts: montage.parts.map(part => part.type).slice(0, 60).join(',') } })"
            data-testid="design-enclosure"
          >
            {{ uiLocale === 'fr' ? 'Boîtier 3D' : '3D enclosure' }}
          </DsButton>
          <DsButton
            size="xs"
            variant="ghost"
            color="neutral"
            icon="i-heroicons-queue-list"
            @click="showActionLog = true"
          >
            {{ uiLocale === 'fr' ? 'Journal' : 'Log' }} ({{ actionLog.length }})
          </DsButton>
          <DsMenu :items="exportMenuItems">
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-down-tray" trailing-icon="i-heroicons-chevron-down-20-solid">
              {{ uiLocale === 'fr' ? 'Exporter' : 'Export' }}
            </DsButton>
          </DsMenu>
          <DsButton
            size="xs"
            variant="soft"
            color="neutral"
            icon="i-heroicons-share"
            @click="openShareModal"
          >
            {{ uiLocale === 'fr' ? 'Partager / JSON' : 'Share / JSON' }}
          </DsButton>
        </template>
        <layout-lang-switch />
        <layout-color-switch />
      </div>
    </header>

    <!-- Main 3-column Studio Workspace -->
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
      <!-- A course is replayed: the workshop shows it and cannot be changed. A click is play / pause. -->
      <div
        v-if="course.mode === 'watch'"
        class="absolute inset-0 z-30"
        :class="{ 'cursor-pointer': !course.live.role }"
        data-testid="course-watch-shield"
        :title="course.live.role ? undefined : uiLocale === 'fr' ? 'Cliquez pour lire ou mettre en pause' : 'Click to play or pause'"
        @click="course.live.role ? course.live.unblockSound() : course.togglePlay()"
      />
      <!-- The recording is paused: nothing may change until it goes on. -->
      <div
        v-if="course.mode === 'recording' && course.recPaused"
        class="absolute inset-0 z-30 bg-black/35 backdrop-blur-[1px] flex items-center justify-center"
      >
        <!-- A chapter is about to be recorded again: the workshop is as the course has it there. -->
        <div
          v-if="course.retake && course.retakeReady"
          class="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-xl text-center space-y-3 max-w-sm"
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
        <div v-else class="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-xl text-center space-y-3 max-w-sm">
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

      <!-- Left Component Palette -->
      <aside data-pointer="palette" class="max-lg:hidden w-52 shrink-0 border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col overflow-hidden">
        <div class="px-3 py-2 border-b border-gray-200 dark:border-gray-800 text-xs font-semibold uppercase tracking-wider text-gray-500">
          {{ uiLocale === 'fr' ? 'Composants' : 'Components' }}
        </div>
        <div class="px-2 py-2 border-b border-gray-200 dark:border-gray-800">
          <DsInput
            v-model="paletteSearch"
            size="xs"
            icon="i-heroicons-magnifying-glass"
            :placeholder="uiLocale === 'fr' ? 'Rechercher…' : 'Search…'"
          />
        </div>
        <div class="flex-1 overflow-y-auto p-2 space-y-2">
          <div v-for="group in paletteGroups" :key="group.category">
            <div class="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
              {{ group.label }}
            </div>
            <div class="space-y-1">
              <button
                v-for="item in group.items"
                :key="item.type"
                draggable="true"
                :data-pointer="`part:${item.type}`"
                :disabled="isRunning"
                class="w-full text-left px-2.5 py-2 rounded-lg border border-gray-200 dark:border-gray-800 hover:border-primary/50 hover:bg-primary/10 transition-colors flex items-center justify-between gap-2 text-xs cursor-grab disabled:opacity-50 disabled:cursor-not-allowed"
                @dragstart="onPaletteDragStart($event, item.type)"
                @dragend="draggingPaletteType = null"
                @click="addPartAtDefault(item.type)"
              >
                <span class="font-medium truncate">{{ uiLocale === 'fr' ? item.nameFr : item.nameEn }}</span>
                <Icon name="i-heroicons-plus-circle" class="size-4 text-gray-400 shrink-0" />
              </button>
            </div>
          </div>
          <p v-if="paletteGroups.length === 0" class="text-xs text-gray-400 text-center py-4">
            {{ uiLocale === 'fr' ? 'Aucun composant' : 'No component' }}
          </p>
        </div>
        <div data-pointer="palette-help" class="p-2.5 border-t border-gray-200 dark:border-gray-800 text-[11px] text-gray-500 space-y-1">
          <p><b>R</b> : {{ uiLocale === 'fr' ? 'Pivoter 90°' : 'Rotate 90°' }}</p>
          <p><b>Suppr</b> : {{ uiLocale === 'fr' ? 'Supprimer' : 'Delete' }}</p>
          <p><b>Ctrl/Cmd+Enter</b> : {{ uiLocale === 'fr' ? 'Lancer' : 'Run' }}</p>
        </div>
      </aside>

      <!-- Center Interactive Workbench -->
      <main class="flex-1 min-w-0 min-h-0 lg:relative">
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
          :bare="smallScreen"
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
        />

        <!-- Auto-pause banner -->
        <div
          v-if="simSnap.paused && !course.recPaused"
          class="absolute inset-0 z-20 bg-black/35 backdrop-blur-[1px] flex items-center justify-center"
        >
          <div class="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl p-5 shadow-xl text-center space-y-3 max-w-sm">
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

        <!-- A checkpoint stopped the course: the learner acts, then checks. -->
        <arduino-checkpoint-panel
          v-if="course.activeCheckpoint && inCourse"
          :checkpoint="course.activeCheckpoint"
          :state="activeCheckpointState"
          :result="course.checkpointResult"
          :verifying="course.verifying"
          :hints-shown="course.hintsShown"
          :trying="course.mode === 'try'"
          :can-take-control="course.canTakeControl"
          :watch-only="smallScreen"
          :locale="uiLocale"
          @verify="course.verifyActiveCheckpoint"
          @hint="course.showNextHint()"
          @skip="course.skipActiveCheckpoint()"
          @continue="course.continueAfterCheckpoint()"
          @take-control="course.takeControl()"
        />

        <!-- The free part of a premium course ends here. -->
        <div
          v-if="course.previewReached && course.mode === 'watch'"
          class="absolute inset-x-0 bottom-4 z-40 flex justify-center pointer-events-none"
          data-testid="course-preview-end"
        >
          <div class="pointer-events-auto bg-white dark:bg-gray-900 border border-primary/50 rounded-xl shadow-xl px-5 py-3 text-xs text-center space-y-1 max-w-md">
            <p class="font-semibold text-sm">{{ uiLocale === 'fr' ? 'Fin de l’aperçu gratuit' : 'End of the free preview' }}</p>
            <p class="text-gray-500">
              {{ uiLocale === 'fr'
                ? 'La suite de ce cours est réservée aux membres premium. L’offre premium arrive bientôt.'
                : 'The rest of this course is for premium members. The premium offer is coming soon.' }}
            </p>
          </div>
        </div>
      </main>

      <!-- The comments of the course, over the editor, without leaving the player -->
      <aside
        v-if="showComments && course.publishedId"
        class="absolute inset-y-0 right-0 z-50 w-full sm:w-[460px] xl:w-[520px] overflow-y-auto border-l border-default bg-default p-5 shadow-pop"
        data-testid="course-comments-panel"
      >
        <DsButton
          class="absolute top-4 right-4 size-9" variant="ghost" color="neutral" icon="i-heroicons-x-mark-20-solid"
          :aria-label="uiLocale === 'fr' ? 'Fermer les commentaires' : 'Close the comments'" @click="showComments = false"
        />
        <CatalogComments :key="course.publishedId" :course-id="course.publishedId" />
      </aside>

      <!-- A live: the questions and who is there -->
      <arduino-live-panel
        v-if="course.live.role && showLivePanel"
        class="z-40 max-lg:absolute max-lg:inset-0 lg:relative lg:w-72 lg:shrink-0 border-l border-gray-200 dark:border-gray-800"
        :messages="course.live.messages"
        :room="course.live.room"
        :is-host="course.live.role === 'host'"
        :signed-in="course.live.me !== null"
        :locale="uiLocale"
        @close="showLivePanel = false"
        @say="course.live.say"
        @unsay="course.live.unsay"
        @control="course.live.giveControl"
        @ask-share="course.live.askShare"
        @stop-share="course.live.stopShare()"
        @expel="course.live.expel"
      />

      <!-- Right IDE Pane: Monaco Code Editor + Problems / Serial Monitor -->
      <section class="max-lg:flex-1 lg:w-[460px] xl:w-[520px] min-w-0 lg:shrink-0 max-lg:portrait:border-t border-l max-lg:portrait:border-l-0 border-gray-200 dark:border-gray-800 flex flex-col min-h-0">
        <!-- Small screen: the program and the panel below it take turns, following the instructor's pointer. -->
        <div class="lg:hidden relative z-35 h-10 shrink-0 flex items-center gap-1 px-2 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          <DsButton size="sm" color="neutral" :variant="smallPane === 'code' ? 'soft' : 'ghost'" icon="i-heroicons-code-bracket" data-testid="small-pane-code" @click="smallPane = 'code'">
            {{ uiLocale === 'fr' ? 'Programme' : 'Program' }}
          </DsButton>
          <DsButton size="sm" color="neutral" :variant="smallPane === 'bottom' ? 'soft' : 'ghost'" icon="i-ph-terminal-window-duotone" data-testid="small-pane-bottom" @click="smallPane = 'bottom'">
            {{ uiLocale === 'fr' ? 'Moniteur' : 'Monitor' }}
          </DsButton>
        </div>
        <div data-pointer="code" class="flex-[60] min-h-0 flex flex-col" :class="{ 'max-lg:hidden': smallPane !== 'code' }">
          <!-- The program in text or in blocks. Blocks turn into text, never the other way. -->
          <div class="max-lg:hidden h-8 shrink-0 flex items-center gap-1 px-2 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-xs">
            <DsButton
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
            <span v-if="accountMontage.current" class="ml-auto truncate text-gray-500" :title="uiLocale === 'fr' ? 'Sauvegardé dans Mes montages' : 'Saved in My montages'">
              <Icon :name="accountMontage.saving ? 'i-heroicons-arrow-path' : 'i-heroicons-cloud'" class="size-3.5 align-middle" :class="{ 'animate-spin': accountMontage.saving }" />
              {{ accountMontage.current.title }}
            </span>
            <span v-else-if="accountMontage.foreign" class="ml-auto truncate text-gray-500">
              {{ uiLocale === 'fr' ? 'Montage de' : 'Montage by' }} {{ accountMontage.foreign.owner.username }}
            </span>
          </div>
          <div v-if="montage.code.mode === 'blocks'" class="flex-1 min-h-0">
            <ClientOnly>
              <arduino-blocks-editor
                v-model="montage.code.blocks"
                :readonly="course.mode === 'watch'"
                :locale="uiLocale"
                @code="onBlocksCode"
              />
            </ClientOnly>
          </div>
          <arduino-code-editor
            v-else
            ref="editorRef"
            v-model="montage.code.text"
            class="flex-1 min-h-0"
            :problems="allProblems"
            :saving="autoSaving || accountMontage.saving"
            :locale="uiLocale"
            :read-only="course.mode === 'watch'"
            @run-shortcut="handleLaunchOrRestart"
            @selection="course.onCodeSelection"
            @top-line="course.onCodeTopLine"
            @history="course.onIntent"
          />
        </div>
        <div data-pointer="bottom" class="flex-[40] min-h-0" :class="{ 'max-lg:hidden': smallPane !== 'bottom' }">
          <arduino-bottom-panel
            v-model:active-tab="bottomTab"
            :problems="allProblems"
            :serial-lines="serialLines"
            :baud-rate="simSnap.serialBaud || 9600"
            :is-running="isRunning"
            :compile-info="compileResult ? { flash: compileResult.flash, ram: compileResult.ram, cached: compileResult.cached } : null"
            :locale="uiLocale"
            @jump-to-line="(l, c) => editorRef?.jumpToLine(l, c)"
            @send-serial="onSendSerial"
            @clear-serial="onClearSerial"
          />
        </div>
      </section>
    </div>

    <!-- Course player: timeline, chapters, attempts, taking control -->
    <arduino-live-bar
      v-if="course.live.role === 'guest'"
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
      @keep="keepMontageCopy(montage, 0)"
      @stop-sharing="course.live.stopSharing()"
      @hand="course.live.raiseHand"
      @panel="showLivePanel = !showLivePanel"
      @leave="leaveLive"
      @report="reportingLive = true"
      @end="endLive"
    />
    <CatalogReportModal v-if="course.live.liveId" v-model:open="reportingLive" target-type="live" :target-id="course.live.liveId" />

    <!-- The instructor asks to show this learner's montage -->
    <DsModal :open="askedToShare" :dismissible="false" :title="uiLocale === 'fr' ? 'Partager votre montage ?' : 'Share your circuit?'">
      <template #body>
        <div class="space-y-4 text-sm">
          <p>
            {{ uiLocale === 'fr'
              ? 'L’instructeur aimerait montrer votre montage à tous et pouvoir le modifier avec vous. Votre nom et votre pointeur seront visibles, dans le live et dans sa rediffusion.'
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
                ? 'Un cours enregistre ce que vous faites dans l’atelier, avec votre voix. Il part du montage affiché en ce moment.'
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

          <form v-if="canCreate" class="space-y-2" @submit.prevent="beginLive">
            <h4 class="font-semibold">{{ uiLocale === 'fr' ? 'Enseigner en direct' : 'Teach live' }}</h4>
            <p class="text-gray-500">
              {{ uiLocale === 'fr'
                ? 'Votre atelier et votre voix sont diffusés à tous ceux qui ouvrent le live. À la fin, vous pourrez le publier comme un cours.'
                : 'Your workshop and your voice are broadcast to everyone who opens the live. At the end you can publish it as a course.' }}
            </p>
            <div class="flex items-center gap-2">
              <DsInput v-model="liveTitle" size="xs" class="flex-1 min-w-0" :maxlength="80" :placeholder="uiLocale === 'fr' ? 'Titre du live' : 'Title of the live'" data-testid="live-title" />
              <DsButton type="submit" size="xs" color="error" icon="i-heroicons-signal" :disabled="!liveTitle.trim()" data-testid="live-start">
                {{ uiLocale === 'fr' ? 'Passer en direct' : 'Go live' }}
              </DsButton>
            </div>
            <DsCheckbox v-model="liveVoice" :label="uiLocale === 'fr' ? 'Avec ma voix' : 'With my voice'" data-testid="live-voice" />
          </form>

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
                  <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="course.removeCourse(saved.id)">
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
              ? 'Seul ce chapitre est remplacé. L’atelier reprend l’état qu’il avait à son début, et l’enregistrement attend que vous soyez prêt. Finissez avec le même montage et le même programme qu’avant : sinon, les chapitres suivants seront marqués « à refaire ».'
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
            <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="course.discardPending()">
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
          {{ uiLocale === 'fr' ? 'Sauvegarder / gérer les montages' : 'Save / manage montages' }}
        </h3>
      </template>
      <template #body>
        <div class="space-y-3">
          <form class="flex items-center gap-2" @submit.prevent="confirmSaveMontage">
            <DsInput v-model="saveNameInput" size="xs" class="flex-1" :placeholder="uiLocale === 'fr' ? 'Nom du montage' : 'Montage name'" autofocus />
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
            {{ uiLocale === 'fr' ? 'Aucun montage sauvegardé pour l’instant.' : 'No saved montages yet.' }}
          </p>
        </div>
      </template>
    </DsModal>

    <!-- Share / JSON Format 1 Modal -->
    <DsModal v-model:open="showShareModal">
      <template #header>
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-sm">
            {{ uiLocale === 'fr' ? 'Format du montage (JSON) & Partage' : 'Montage JSON & Share' }}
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
  getPinWorldPosition,
  MAX_MONTAGE_BYTES,
  MAX_PARTS,
  MAX_WIRES,
} from '~/lib/arduino/parts';
import { ARDUINO_EXAMPLES, STARTER_MONTAGE } from '~/lib/arduino/examples';
import { canPlacePartAt, runPreLaunchChecks } from '~/lib/arduino/circuit';
import { translateCompileError } from '~/lib/arduino/errors';
import { loadBlocks } from '~/lib/arduino/load-blocks';
import { ArduinoRuntime } from '~/lib/arduino/runtime';
import { applyCircuitPatch } from '~/lib/arduino/course/state';
import { peerColour } from '~/lib/arduino/live/colours';
import type { CourseEditorHandle, CourseWorkbenchHandle } from '~/composables/useArduinoCourse';

definePageMeta({
  layout: false,
  alias: ['/simulator', '/arduino-mvp'],
});

useHead({
  title: 'rOOm · Simulateur Arduino Uno (Phase 1 MVP)',
});

const { locale } = useI18n();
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
const paletteSearch = ref('');
const PALETTE_CATEGORY_ORDER: Array<{ key: string; fr: string; en: string }> = [
  { key: 'board', fr: 'Cartes', en: 'Boards' },
  { key: 'output', fr: 'Sorties', en: 'Outputs' },
  { key: 'input', fr: 'Entrées', en: 'Inputs' },
  { key: 'sensor', fr: 'Capteurs', en: 'Sensors' },
  { key: 'passive', fr: 'Passifs', en: 'Passive' },
];
const paletteGroups = computed(() => {
  const q = paletteSearch.value.trim().toLowerCase();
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
const bottomTab = ref<'problems' | 'serial'>('problems');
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
  getViewportCenterGrid: () => { x: number; y: number };
  zoomToSelection: () => void;
  exportSvgMarkup: (dark?: boolean) => string | null;
}) | null>(null);
const editorRef = ref<(CourseEditorHandle & { jumpToLine: (l: number, c?: number) => void }) | null>(null);

/** Too small for the workshop (spec: 1024 px): courses are only watched. */
const smallScreen = useMediaQuery('(max-width: 1023.98px)');
/** What the lower half of a small screen shows. */
const smallPane = ref<'code' | 'bottom'>('code');

// Replayable courses: recording, playback, taking control (see useArduinoCourse).
const course = reactive(useArduinoCourse({
  montage,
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
  if (on === 'code' || on === 'bottom') smallPane.value = on;
});
/** A course is open: being watched, or paused with the viewer in control. */
const inCourse = computed(() => course.mode === 'watch' || course.mode === 'try');
/** The montage of the account being edited (saved automatically), for a signed-in user. */
const accountMontage = reactive(useWorkshopMontage(montage, () => inCourse.value || course.mode === 'recording' || course.retake !== null));
const activeCheckpointState = computed(() =>
  course.checkpointMarkers.find(marker => marker.id === course.activeCheckpoint?.id)?.state ?? 'open');

const showCourses = ref(false);
const showComments = ref(false);

// Lives: teaching one, following one (see useArduinoLive).
const showLivePanel = ref(false);
const liveTitle = ref('');
const liveVoice = ref(true);
const canEndLive = ref(false);
const reportingLive = ref(false);
const raisedHands = computed(() => course.live.room?.people.filter(person => person.hand).length ?? 0);
const askedToShare = computed(() => course.live.role === 'guest' && !smallScreen.value && course.live.me !== null && course.live.room?.asked === course.live.me);

async function beginLive() {
  if (!liveTitle.value.trim()) return;
  showCourses.value = false;
  showLivePanel.value = true;
  await course.live.start(liveTitle.value.trim(), liveVoice.value);
}

async function openLive(id: string) {
  try {
    const live = await $fetch<{ canEnd: boolean; workshop: string }>(`/api/live/${encodeURIComponent(id)}`);
    if (live.workshop === 'design') {
      await navigateTo(localePath({ path: '/design', query: { live: id } }), { replace: true });
      return;
    }
    canEndLive.value = live.canEnd;
    course.live.join(id);
  } catch {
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
/** The path after the logo: the workshop, then the course open. */
const trail = computed(() => {
  if (course.mode === 'recording') return [];
  const workshop = { label: uiLocale.value === 'fr' ? 'atelier' : 'workshop' };
  return course.mode === 'edit' ? [workshop] : [workshop, { label: course.live.title || course.courseTitle || (uiLocale.value === 'fr' ? 'cours' : 'course') }];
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
  return { x: ev.clientX - box.left, y: ev.clientY - box.top, on: target.dataset.pointer };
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
async function keepMontageCopy(data: ArduinoMontage, at: number) {
  const label = uiLocale.value === 'fr' ? 'Essai' : 'Attempt';
  const name = `${label} · ${course.courseTitle || (uiLocale.value === 'fr' ? 'cours' : 'course')} · ${formatClock(at)}`.slice(0, 60);
  if (accountMontage.signedIn) {
    const ok = await accountMontage.keepCopy(name, JSON.parse(JSON.stringify(data)) as ArduinoMontage);
    toast.add(ok
      ? { title: uiLocale.value === 'fr' ? 'Copié dans Mes montages' : 'Copied to My montages', description: name, color: 'success' }
      : { title: uiLocale.value === 'fr' ? 'Copie impossible' : 'Could not copy', color: 'error' });
    return;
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
    title: uiLocale.value === 'fr' ? 'Copié dans Mes montages' : 'Copied to My montages',
    description: name,
    color: 'success',
  });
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
  ...preLaunchProblems.value,
  ...simSnap.value.problems,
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
    return p && p.type !== 'arduino-uno';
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
  saveNameInput.value = accountMontage.foreign?.title ?? `Montage ${new Date().toLocaleDateString()}`;
  showSaveModal.value = true;
}

async function openAccountMontage(id: string) {
  stopSimulation();
  runtime?.clearEeprom();
  if (!(await accountMontage.open(id))) {
    toast.add({ title: uiLocale.value === 'fr' ? 'Montage introuvable' : 'Montage not found', color: 'error' });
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
      ? { title: uiLocale.value === 'fr' ? 'Enregistré dans Mes montages' : 'Saved to My montages', description: uiLocale.value === 'fr' ? 'Les changements suivants sont sauvegardés automatiquement.' : 'Further changes are saved automatically.', color: 'success' }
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
    title: uiLocale.value === 'fr' ? 'Montage sauvegardé' : 'Montage saved',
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
      label: uiLocale.value === 'fr' ? 'Enregistrer dans Mes montages…' : 'Save to My montages…',
      icon: 'i-heroicons-bookmark',
      onSelect: openSaveModal,
    }, {
      label: uiLocale.value === 'fr' ? 'Gérer Mes montages' : 'Manage My montages',
      icon: 'i-heroicons-squares-2x2',
      to: localePath('/me/montages'),
    }];
    const list: DsMenuItem[] = accountMontage.mine.length === 0
      ? [{ label: uiLocale.value === 'fr' ? '(aucun montage)' : '(no montage)', disabled: true }]
      : accountMontage.mine.slice(0, 30).map(item => ({
        label: item.title,
        icon: accountMontage.current?.id === item.id ? 'i-heroicons-check' : 'i-heroicons-cpu-chip',
        onSelect: () => void openAccountMontage(item.id),
      }));
    return [head, list];
  }
  const header: DsMenuItem[] = [{
    label: uiLocale.value === 'fr' ? 'Sauvegarder le montage actuel…' : 'Save current montage…',
    icon: 'i-heroicons-bookmark',
    onSelect: openSaveModal,
  }];
  const saves: DsMenuItem[] = savedMontages.value.length === 0
    ? [{ label: uiLocale.value === 'fr' ? '(aucun montage sauvegardé)' : '(no saved montages)', disabled: true }]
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
  downloadBlob(new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' }), 'montage-arduino.svg');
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
      if (png) downloadBlob(png, 'montage-arduino.png');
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

// Launch / Compilation / Simulation
async function handleLaunchOrRestart() {
  // A replayed course launches the simulation itself; a paused recording changes nothing.
  if (compiling.value || course.mode === 'watch' || course.recPaused || course.live.forward({ k: 'run' })) return;
  compilerProblems.value = [];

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
    const res = await $fetch<CompileResponse>('/api/arduino/compile', {
      method: 'POST',
      body: { board: 'uno', code: montage.value.code.text },
    });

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
    startSimulation(res.hex);
    course.onSimStarted(res);
  } catch (err) {
    const fr = uiLocale.value === 'fr';
    const failure = err as { statusCode?: number; data?: { data?: { retryAfterSeconds?: number } } };
    let title = fr ? 'Service de compilation indisponible' : 'Compilation service unavailable';
    let description = fr
      ? 'Impossible de joindre le compilateur. Votre montage est intact : réessayez dans un instant.'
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
    toast.add({
      title,
      description,
      color: 'error',
      actions: failure.statusCode === 413
        ? undefined
        : [{ label: fr ? 'Réessayer' : 'Retry', onClick: () => { void handleLaunchOrRestart(); } }],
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

function startSimulation(hex: string) {
  stopSimulation();
  // Clear Serial on Launch (preserved on Stop per spec)
  serialLines.value = [];
  pendingSerialChunks = [];
  openedSerialOnFirstByte = false;
  getRuntime().start(montage.value, hex, uiLocale.value);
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
  };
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
  runtime?.setButtonPressed(partId, pressed);
}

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
  a.download = 'montage-arduino.json';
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
      throw new Error('Montage > 200 KB');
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

  if ((ev.metaKey || ev.ctrlKey) && ev.key === 'Enter') {
    ev.preventDefault();
    void handleLaunchOrRestart();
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
  // A montage of the account: /arduino?montage=<id>
  if (typeof route.query.montage === 'string' && route.query.montage) void openAccountMontage(route.query.montage);
  // A link to a published course: /arduino?course=<id of the rOOm course>
  const linked = route.query.course;
  const startAt = Number(route.query.t);
  if (typeof linked === 'string' && linked) {
    openingCourse.value = true;
    void course.openPublishedCourse(linked, Number.isFinite(startAt) && startAt > 0 ? startAt : undefined)
      .finally(() => { openingCourse.value = false; });
  }
  // A live in progress: /arduino?live=<id>
  if (typeof route.query.live === 'string' && route.query.live) void openLive(route.query.live);
  // Coming from the publication wizard: record the course here, then send it to that course.
  if (typeof route.query.record === 'string' && route.query.record) showCourses.value = true;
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
