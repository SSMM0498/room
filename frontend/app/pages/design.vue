<template>
  <div ref="root" class="relative h-dvh w-screen flex flex-col overflow-hidden bg-page text-default" @pointermove="onPagePointer" @pointerdown.capture="onPagePress">
    <!-- Building in 3D needs a mouse and room. A course can still be watched on a small screen. -->
    <div v-if="!inCourse" class="lg:hidden fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center bg-white dark:bg-gray-950">
      <Icon name="i-heroicons-computer-desktop" class="size-12 text-primary mb-3" />
      <h1 class="text-lg font-bold mb-2">{{ fr ? 'Atelier conçu pour ordinateur' : 'Desktop Browser Required' }}</h1>
      <p class="text-sm text-gray-600 dark:text-gray-400 max-w-md mb-4">
        {{ fr
          ? 'Modéliser une pièce demande un écran d’ordinateur (1024 px minimum) et une souris.'
          : 'Modelling a part needs a computer screen (1024 px minimum) and a mouse.' }}
      </p>
      <DsButton :to="localePath('/catalog')" icon="i-heroicons-academic-cap">{{ fr ? 'Voir les cours' : 'See the courses' }}</DsButton>
    </div>

    <!-- Two bars floating over the view: the model on the left, what is done with it on the right -->
    <header class="max-lg:h-11 shrink-0 flex items-center justify-between gap-2 max-lg:px-3 whitespace-nowrap max-lg:border-b border-default max-lg:bg-default lg:absolute lg:inset-x-4 lg:top-4 lg:z-40 lg:pointer-events-none">
      <div :class="WORKSHOP_BAR">
        <div class="font-bold text-lg tracking-tight lg:pl-3 lg:pr-1.5">
          <LayoutLogo :to="course.mode === 'recording' ? undefined : localePath('/')" :trail="trail" />
        </div>

        <!-- A recording in progress: its clock and its controls -->
        <div v-if="course.mode === 'recording'" class="flex items-center gap-1 pl-3 pr-0.5 h-8 rounded-pill bg-red-50 dark:bg-red-950/40" data-testid="design-recording-bar">
          <span class="size-2.5 rounded-full" :class="course.recPaused ? 'bg-gray-400' : 'bg-red-500 animate-pulse'" />
          <span class="font-mono text-xs tabular-nums" data-testid="design-rec-time">{{ clock(course.recTime) }}</span>
          <Icon v-if="course.recHasVoice" name="i-heroicons-microphone" class="size-3.5 text-gray-500" />
          <template v-if="course.live.role === 'host'">
            <span class="px-2 rounded-pill bg-red-600 text-white text-xs font-bold" data-testid="live-on">{{ fr ? 'EN DIRECT' : 'LIVE' }}</span>
            <DsButton
              size="xs" variant="ghost" color="neutral" icon="i-heroicons-users" :aria-label="fr ? 'Participants et questions' : 'People and questions'"
              data-testid="live-panel-toggle" @click="showLivePanel = !showLivePanel"
            >
              {{ course.live.connected ? (course.live.room?.viewers ?? 0) : '…' }}
              <span v-if="raisedHands" class="px-1 rounded-full bg-amber-500 text-white">{{ raisedHands }}</span>
            </DsButton>
            <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-link" :title="fr ? 'Copier le lien du live' : 'Copy the link of the live'" @click="copyLiveLink" />
          </template>
          <span v-if="course.retake" class="max-w-40 truncate text-xs text-gray-500">{{ course.retake.title }}</span>
          <DsButton
            v-if="course.recPaused" size="xs" icon="i-heroicons-play" data-testid="design-rec-resume" @click="course.resumeRecording()"
          >
            {{ course.retakeReady ? (fr ? 'Démarrer la prise' : 'Start the take') : (fr ? 'Reprendre' : 'Resume') }}
          </DsButton>
          <DsButton v-else size="xs" variant="soft" color="neutral" icon="i-heroicons-pause" data-testid="design-rec-pause" @click="course.pauseRecording()">
            Pause
          </DsButton>
          <DsButton
            v-if="!course.retake" size="xs" variant="soft" color="neutral" icon="i-heroicons-bookmark" :disabled="course.recPaused"
            data-testid="design-rec-chapter" @click="course.addRecordingChapter()"
          >
            {{ fr ? 'Chapitre' : 'Chapter' }} <span v-if="course.recChapters.length" class="opacity-60">({{ course.recChapters.length }})</span>
          </DsButton>
          <DsButton v-if="course.retakeReady" size="xs" variant="ghost" color="neutral" @click="course.cancelRetake()">{{ fr ? 'Annuler' : 'Cancel' }}</DsButton>
          <DsButton v-else size="xs" color="error" icon="i-heroicons-stop" data-testid="design-rec-stop" @click="course.finishRecording()">
            {{ fr ? 'Terminer' : 'Finish' }}
          </DsButton>
        </div>

        <DsPopover v-if="course.mode === 'edit' && !smallScreen" v-model:open="showCourses">
          <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-academic-cap" trailing-icon="i-heroicons-chevron-down-20-solid" data-testid="design-courses">
            {{ fr ? 'Cours' : 'Courses' }}
            <span v-if="course.courses.length > 0" class="opacity-60">({{ course.courses.length }})</span>
          </DsButton>
          <template #content>
            <div class="w-80 p-3 space-y-3 text-xs">
              <div>
                <p class="font-semibold mb-1">{{ fr ? 'Enregistrer un cours' : 'Record a course' }}</p>
                <p class="text-gray-500 mb-2">
                  {{ fr
                    ? 'Tout ce que vous faites dans l’atelier est enregistré, avec votre voix. Le cours se rejoue ensuite, et l’apprenant peut prendre la main.'
                    : 'Everything you do in the workshop is recorded, with your voice. The course is then replayed, and the learner can take control.' }}
                </p>
                <div class="flex gap-1.5">
                  <DsButton size="xs" color="error" icon="i-heroicons-microphone" data-testid="design-record-voice" @click="record(true)">{{ fr ? 'Avec la voix' : 'With the voice' }}</DsButton>
                  <DsButton size="xs" variant="soft" color="neutral" icon="i-heroicons-video-camera" data-testid="design-record-silent" @click="record(false)">{{ fr ? 'Sans la voix' : 'Without the voice' }}</DsButton>
                </div>
              </div>
              <workshop-live-form workshop="design" :locale="uiLocale" class="border-t border-gray-200 dark:border-gray-700 pt-2" @start="beginLive" />
              <div class="space-y-1 border-t border-gray-200 dark:border-gray-700 pt-2">
                <div class="flex items-center justify-between">
                  <p class="font-semibold">{{ fr ? 'Dans ce navigateur' : 'In this browser' }}</p>
                  <DsButton size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-up-tray" data-testid="design-course-import" @click="courseFileInput?.click()">
                    {{ fr ? 'Importer un fichier' : 'Import a file' }}
                  </DsButton>
                  <input ref="courseFileInput" type="file" accept=".json,application/json" class="hidden" @change="onCourseFileChosen">
                </div>
                <div v-for="saved in course.courses" :key="saved.id" class="flex items-center gap-1" :data-testid="`design-course-${saved.id}`">
                  <button type="button" class="flex-1 min-w-0 text-left px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800" @click="openSavedCourse(saved.id)">
                    <span class="block truncate font-medium">{{ saved.title }}</span>
                    <span class="block text-[10px] text-gray-500">
                      {{ clock(saved.recording.duration) }} · {{ new Date(saved.createdAt).toLocaleDateString(fr ? 'fr-FR' : 'en-US') }}
                      <template v-if="saved.remote"> · {{ fr ? 'envoyé' : 'sent' }}</template>
                    </span>
                  </button>
                  <DsButton
                    size="xs" variant="ghost" color="neutral" icon="i-heroicons-cloud-arrow-up" :loading="publishing === saved.id" :disabled="publishing !== null"
                    :title="fr ? 'Publier : l’envoyer sur rOOm' : 'Publish: send it to rOOm'" data-testid="design-course-publish" @click="publish(saved.id)"
                  />
                  <DsButton
                    size="xs" variant="ghost" color="neutral" icon="i-heroicons-arrow-down-tray" :title="fr ? 'Exporter en fichier' : 'Export as a file'"
                    data-testid="design-course-export" @click="course.exportCourse(saved.id)"
                  />
                  <DsButton size="xs" variant="ghost" color="error" icon="i-heroicons-trash" :title="fr ? 'Supprimer' : 'Delete'" @click="removeSavedCourse(saved.id, saved.title)" />
                </div>
                <div v-if="course.uploadProgress !== null" class="h-1 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden">
                  <div class="h-full bg-primary transition-all" :style="{ width: `${Math.round(course.uploadProgress * 100)}%` }" />
                </div>
              </div>
            </div>
          </template>
        </DsPopover>

        <DsMenu v-if="course.mode === 'edit'" :items="modelsMenu">
          <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-bookmark" trailing-icon="i-heroicons-chevron-down-20-solid" data-testid="design-models">
            {{ fr ? 'Modèles' : 'Models' }}
            <span v-if="account.mine.length > 0" class="opacity-60">({{ account.mine.length }})</span>
          </DsButton>
        </DsMenu>

        <div v-if="!watching" class="flex items-center gap-0.5 lg:border-l border-default lg:pl-1">
          <DsButton
            size="sm" variant="ghost" color="neutral" icon="i-heroicons-arrow-uturn-left" :disabled="editor.undoStack.length === 0"
            :title="fr ? 'Annuler (Ctrl/Cmd+Z)' : 'Undo (Ctrl/Cmd+Z)'" data-testid="design-undo" @click="did('undo', editor.undo)"
          />
          <DsButton
            size="sm" variant="ghost" color="neutral" icon="i-heroicons-arrow-uturn-right" :disabled="editor.redoStack.length === 0"
            :title="fr ? 'Rétablir (Ctrl/Cmd+Maj+Z)' : 'Redo (Ctrl/Cmd+Shift+Z)'" data-testid="design-redo" @click="did('redo', editor.redo)"
          />
        </div>
      </div>

      <div v-if="account.current || account.foreign || course.mode !== 'recording'" :class="WORKSHOP_BAR">
        <span v-if="account.current" class="max-w-48 truncate pl-2.5 text-xs text-muted" :title="fr ? 'Enregistré dans Mes créations' : 'Saved in My creations'">
          <Icon :name="account.saving ? 'i-heroicons-arrow-path' : 'i-heroicons-cloud'" class="size-3.5 align-text-bottom" :class="{ 'animate-spin': account.saving }" />
          {{ account.current.title }}
        </span>
        <span v-else-if="account.foreign" class="max-w-48 truncate pl-2.5 text-xs text-muted">
          {{ fr ? 'Modèle de' : 'Model by' }} {{ account.foreign.owner.username }}
        </span>
        <DsMenu v-if="course.mode !== 'recording'" :items="exportMenu" align="end">
          <DsButton size="sm" icon="i-heroicons-arrow-down-tray" trailing-icon="i-heroicons-chevron-down-20-solid" data-testid="design-export">
            {{ fr ? 'Exporter' : 'Export' }}
          </DsButton>
        </DsMenu>
      </div>
    </header>

    <div class="relative flex-1 min-h-0 flex">
      <!-- The view -->
      <main class="relative isolate flex-1 min-w-0">
        <DesignViewport
          v-if="kernel"
          ref="viewport"
          :model="editor.model" :kernel="kernel" :selection="editor.selection" :tool="tool" :snap="snap" :angle-snap="snap >= 1 ? 15 : 5"
          :dark="dark" :draft="draft" :measure="tool === 'measure' ? ruler : null" :readonly="course.frozen()"
          :peers="scenePeers" :inset="layout.inset"
          :cursor="course.ghostPointer && 'p' in course.ghostPointer ? { at: course.ghostPointer.p, click: course.ghostClick } : null"
          @select="editor.select($event)" @change="editor.applyChanges" @measure="onMeasure"
          @camera="course.onCamera" @pointer="course.onPointer($event ? { p: $event } : null)" @press="course.onPress({ p: $event })"
        />
        <div v-else class="absolute inset-0 flex items-center justify-center text-sm text-gray-500">
          <template v-if="kernelError">
            {{ fr ? 'Impossible de démarrer la 3D dans ce navigateur.' : 'Could not start 3D in this browser.' }}
          </template>
          <template v-else>
            <Icon name="i-heroicons-arrow-path" class="size-5 mr-2 animate-spin" />{{ fr ? 'Chargement de l’atelier…' : 'Loading the workshop…' }}
          </template>
        </div>

        <!-- The view: from where, and how close -->
        <div v-if="!smallScreen" :inert="watching" class="absolute bottom-4 z-10 flex justify-center pointer-events-none" :style="{ left: `${layout.inset.left}px`, right: `${layout.inset.right}px` }">
          <div :class="WORKSHOP_TOOLS" data-pointer="view-tools">
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-home-4-line" :title="fr ? 'Vue de départ' : 'Home view'" data-testid="design-view-home" @click="viewport?.lookFrom('home')" />
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-layout-top-2-line" :title="fr ? 'Vue de dessus' : 'Top view'" @click="viewport?.lookFrom('top')" />
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-layout-bottom-2-line" :title="fr ? 'Vue de face' : 'Front view'" @click="viewport?.lookFrom('front')" />
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-layout-right-2-line" :title="fr ? 'Vue de côté' : 'Side view'" @click="viewport?.lookFrom('right')" />
            <span class="w-px h-5 shrink-0 bg-elevated mx-0.5" />
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-heroicons-arrows-pointing-out" :title="fr ? 'Tout voir, ou la sélection (F)' : 'See everything, or the selection (F)'" data-testid="design-fit" @click="viewport?.fit(editor.selection)" />
            <DsSelect v-model="desk.snap" :items="SNAPS" size="sm" class="w-24 shrink-0 ml-1" :title="fr ? 'Pas des déplacements et des tailles' : 'Step of the moves and sizes'" data-testid="design-snap" />
          </div>
        </div>

        <!-- What can be done to the selection, above the tools of the view -->
        <div class="absolute z-10 flex justify-center pointer-events-none" :style="{ left: `${layout.inset.left}px`, right: `${layout.inset.right}px`, bottom: `${layout.inset.bottom}px` }">
          <div v-if="editor.selection.length > 0 && !smallScreen" :inert="watching" data-pointer="actions" class="flex items-center gap-0.5 p-1 rounded-pill border border-default bg-default shadow-pop pointer-events-auto" data-testid="design-actions">
            <DsButton v-if="canGroup" size="sm" variant="soft" icon="i-ri-stack-line" :title="fr ? 'Grouper : les trous creusent les solides (Ctrl/Cmd+G)' : 'Group: holes dig into solids (Ctrl/Cmd+G)'" data-testid="design-group" @click="did('group', editor.group)">
              {{ fr ? 'Grouper' : 'Group' }}
            </DsButton>
            <DsButton v-if="canUngroup" size="sm" variant="soft" color="neutral" icon="i-ri-stack-fill" :title="fr ? 'Dégrouper (Ctrl/Cmd+Maj+G)' : 'Ungroup (Ctrl/Cmd+Shift+G)'" data-testid="design-ungroup" @click="did('ungroup', editor.ungroup)">
              {{ fr ? 'Dégrouper' : 'Ungroup' }}
            </DsButton>
            <div v-if="editor.selection.length > 1" class="relative">
              <!-- A replay shows the choices without opening them: nothing of the viewer's is taken. -->
              <DesignAlign v-if="watching && desk.align" :locale="uiLocale" class="absolute left-0 bottom-full mb-3" :class="DS_POPUP" />
              <DsPopover :open="!watching && desk.align" @update:open="setAlign">
                <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-align-left" data-testid="design-align">{{ fr ? 'Aligner' : 'Align' }}</DsButton>
                <template #content>
                  <DesignAlign :locale="uiLocale" @align="(axis, mode) => did('align', () => editor.align(axis, mode))" />
                </template>
              </DsPopover>
            </div>
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-download-line" :title="fr ? 'Poser sur le plan (D)' : 'Drop on the plane (D)'" data-testid="design-drop" @click="did('drop', editor.drop)" />
            <DsButton size="sm" variant="ghost" color="neutral" icon="i-ri-file-copy-line" :title="fr ? 'Dupliquer (Ctrl/Cmd+D)' : 'Duplicate (Ctrl/Cmd+D)'" data-testid="design-duplicate" @click="did('duplicate', editor.duplicate)" />
            <DsButton size="sm" variant="ghost" color="error" icon="i-heroicons-trash" :title="fr ? 'Supprimer (Suppr)' : 'Delete (Del)'" data-testid="design-delete" @click="did('delete', editor.remove)" />
          </div>
        </div>

        <DesignSketchPanel
          v-if="editor.single?.kind === 'sketch' && (watching ? desk.sketch : !course.frozen())" :key="`${watching}${editor.single.id}`"
          :shown="watching ? desk.sketch : null" :item="editor.single" :snap="snap" :locale="uiLocale" class="absolute z-20 max-lg:hidden"
          :style="{ left: `${layout.inset.left}px`, bottom: `${layout.inset.bottom}px` }"
          :apply="points => editor.sketch(editor.single!.id, points)" @desk="desk.sketch = $event"
        />

        <!-- What the instructor just did, when the change alone does not tell. -->
        <div
          v-if="watching && course.ghostIntent" class="absolute top-20 left-1/2 -translate-x-1/2 z-40 pointer-events-none rounded-pill bg-inverted text-inverted px-3 py-2 text-sm font-semibold shadow-pop whitespace-nowrap"
          data-testid="design-intent"
        >
          {{ intentLabel(course.ghostIntent) }}
        </div>

        <div v-if="tool === 'measure' && !smallScreen" class="absolute flex justify-center pointer-events-none" :style="{ left: `${layout.inset.left}px`, right: `${layout.inset.right}px`, top: `${layout.inset.top}px` }">
          <p class="px-4 py-2 rounded-pill bg-amber-500 text-white text-xs font-semibold shadow-card">
            <span v-if="ruler?.b" data-testid="design-distance">{{ fr ? 'Distance' : 'Distance' }} : {{ distance }} mm</span>
            <template v-else>{{ fr ? 'Règle : cliquez deux points pour mesurer leur distance.' : 'Ruler: click two points to measure their distance.' }}</template>
          </p>
        </div>
      </main>

      <!-- The recording is paused: the workshop waits. -->
      <div v-if="course.mode === 'recording' && course.recPaused" class="absolute inset-0 z-30 flex items-center justify-center bg-black/35">
        <div class="rounded-card border border-default bg-default shadow-pop px-5 py-4 text-center text-sm space-y-2 max-w-sm">
          <p class="font-semibold">
            {{ course.retakeReady
              ? (fr ? `Prêt à refaire « ${course.retake?.title} »` : `Ready to redo “${course.retake?.title}”`)
              : (fr ? 'Enregistrement en pause' : 'Recording paused') }}
          </p>
          <p class="text-xs text-muted">
            {{ course.retakeReady
              ? (fr ? 'L’atelier est dans l’état du début du chapitre. La voix et les gestes démarrent ensemble.' : 'The workshop is as the chapter starts. The voice and the gestures start together.')
              : (fr ? 'Rien n’est capté, ni la voix ni les gestes.' : 'Nothing is captured, neither the voice nor the gestures.') }}
          </p>
          <DsButton size="sm" icon="i-heroicons-play" @click="course.resumeRecording()">{{ course.retakeReady ? (fr ? 'Démarrer la prise' : 'Start the take') : (fr ? 'Reprendre' : 'Resume') }}</DsButton>
        </div>
      </div>

      <arduino-checkpoint-panel
        v-if="course.activeCheckpoint && inCourse"
        v-model:folded="course.checkpointFolded"
        :style="smallScreen ? undefined : { top: `${layout.inset.top}px`, right: `${layout.inset.right}px`, maxHeight: `calc(100% - ${layout.inset.top + layout.inset.bottom}px)` }"
        :checkpoint="course.activeCheckpoint"
        :state="activeCheckpointState"
        :result="course.checkpointResult"
        :planned="plannedChecks"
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

      <workshop-course-end
        v-if="course.courseEnd"
        :style="smallScreen ? undefined : { top: `${layout.inset.top}px`, right: `${layout.inset.right}px`, maxHeight: `calc(100% - ${layout.inset.top + layout.inset.bottom}px)` }"
        :end="course.courseEnd"
        :watch-only="smallScreen"
        @exercise="course.seek($event)"
      />

      <div v-if="course.previewReached && course.mode === 'watch'" class="absolute inset-x-0 bottom-24 z-40 flex justify-center pointer-events-none" :style="{ paddingRight: `${layout.inset.right}px` }" data-testid="course-preview-end">
        <div class="pointer-events-auto bg-default border border-primary/50 rounded-card shadow-pop px-5 py-3 text-xs text-center space-y-1 max-w-md">
          <p class="font-semibold text-sm">{{ fr ? 'Fin de l’aperçu gratuit' : 'End of the free preview' }}</p>
          <p class="text-muted">
            {{ fr ? 'La suite de ce cours est réservée aux membres premium. L’offre premium arrive bientôt.' : 'The rest of this course is for premium members. The premium offer is coming soon.' }}
          </p>
        </div>
      </div>

      <!-- The shapes at hand and the tools; every shape and template is in the tray beside it -->
      <workshop-dock
        v-model:open="trayOpen" data-pointer="dock"
        :tray="layout.tray" :right="layout.inset.right" :locked="watching" :pointed="trayPointed || (watching && desk.tray)" :carrying="carrying"
        :more-label="fr ? 'Toutes les formes et les gabarits' : 'All the shapes and templates'" :close-label="fr ? 'Fermer les formes' : 'Close the shapes'"
      >
        <!-- What the next shape does: add matter, or dig. -->
        <div class="w-[52px] shrink-0 flex flex-col p-0.5 rounded-2xl bg-elevated text-[11px] font-semibold" role="group" :aria-label="fr ? 'La prochaine forme' : 'The next shape'">
          <button
            v-for="choice in [false, true]" :key="String(choice)" type="button" :aria-pressed="desk.hole === choice" :data-testid="choice ? 'design-add-hole' : 'design-add-solid'"
            class="h-6 rounded-[14px] cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-primary/35" :class="desk.hole === choice ? 'bg-inverted text-inverted' : 'text-muted hover:text-default'"
            @click="desk.hole = choice"
          >
            {{ choice ? (fr ? 'Trou' : 'Hole') : (fr ? 'Solide' : 'Solid') }}
          </button>
        </div>
        <workshop-dock-piece
          v-for="shape in dockShapes" :key="shape.kind" class="touch-none border-2" :class="desk.hole ? 'border-dashed border-field text-muted' : 'border-transparent bg-primary/12 text-primary-ink'"
          :title="fr ? shape.nameFr : shape.nameEn" :data-pointer="`shape-${shape.kind}`" @pointerdown="startPlacing($event, shape.kind)"
        >
          <Icon :name="shape.icon" class="size-6" />
        </workshop-dock-piece>
        <template #end>
          <div class="flex flex-col items-center gap-1" data-pointer="tools">
            <DsButton
              v-for="entry in TOOLS" :key="entry.tool" class="size-10" :icon="entry.icon"
              :variant="tool === entry.tool ? 'solid' : 'ghost'" :color="tool === entry.tool ? 'primary' : 'neutral'"
              :title="`${fr ? entry.fr : entry.en} (${entry.key})`" :aria-label="fr ? entry.fr : entry.en" :aria-pressed="tool === entry.tool" :data-testid="`design-tool-${entry.tool}`"
              @click="setTool(entry.tool)"
            />
          </div>
        </template>
        <template #tray>
          <div data-pointer="shapes" class="min-h-0 flex flex-col">
            <div :ref="el => { lists.trayTop = el as HTMLElement | null; }" class="flex-1 min-h-0 overflow-y-auto p-3 space-y-2" @scroll.passive="onListScroll('trayTop')">
              <div class="flex items-center justify-between pl-2">
                <h2 class="font-bold text-sm">{{ fr ? 'Formes' : 'Shapes' }}</h2>
                <DsButton
                  size="sm" variant="soft" color="neutral" icon="i-heroicons-arrow-up-tray" :loading="bringing" data-pointer="bring-stl" data-testid="design-import-stl"
                  :title="fr ? 'Un fichier STL, en millimètres' : 'An STL file, in millimetres'" @click="stlInput?.click()"
                >
                  {{ fr ? 'Importer un STL' : 'Import an STL' }}
                </DsButton>
              </div>
              <div class="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-1">
                <button
                  v-for="shape in SHAPES" :key="shape.kind" type="button"
                  class="flex items-center gap-2 p-1.5 rounded-2xl text-left text-xs font-semibold touch-none cursor-grab hover:bg-elevated outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35"
                  :data-testid="`design-shape-${shape.kind}`" :data-pointer="`shape-${shape.kind}`" @pointerdown="startPlacing($event, shape.kind)"
                >
                  <span class="size-10 shrink-0 grid place-items-center rounded-[14px] border-2" :class="desk.hole ? 'border-dashed border-field text-muted' : 'border-transparent bg-primary/12 text-primary-ink'"><Icon :name="shape.icon" class="size-5" /></span>
                  <span class="min-w-0">{{ fr ? shape.nameFr : shape.nameEn }}</span>
                </button>
              </div>
              <h2 class="pl-2 pt-1 font-bold text-sm" :title="fr ? 'Des pièces électroniques à leur vraie taille, pour concevoir autour. Elles ne sont pas imprimées.' : 'Electronic parts at their real size, to design around. They are not printed.'">
                {{ fr ? 'Gabarits' : 'Templates' }}
              </h2>
              <div class="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-1">
                <button
                  v-for="template in TEMPLATES" :key="template.ref" type="button"
                  class="flex items-center gap-2.5 p-1.5 rounded-2xl text-left text-xs touch-none cursor-grab hover:bg-elevated outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-primary/35"
                  :data-testid="`design-template-${template.ref}`" :data-pointer="`template-${template.ref}`" @pointerdown="startPlacing($event, 'template', template.ref)"
                >
                  <span class="size-10 shrink-0 grid place-items-center rounded-[14px] bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"><Icon name="i-ri-cpu-line" class="size-5" /></span>
                  <span class="min-w-0">
                    <span class="block truncate font-semibold">{{ fr ? template.nameFr : template.nameEn }}</span>
                    <span class="block text-[11px] tabular-nums text-muted">{{ template.size.map(short).join(' × ') }} mm</span>
                  </span>
                </button>
              </div>
            </div>
            <div data-pointer="shapes-help" class="shrink-0 px-5 py-2.5 border-t border-default text-[11px] leading-relaxed text-muted">
              <p>
                {{ fr ? 'Glissez une forme sur le plan, ou cliquez-la.' : 'Drag a shape onto the plane, or click it.' }}
                <b>{{ fr ? 'Clic gauche' : 'Left button' }}</b> : {{ fr ? 'tourner la vue' : 'turn the view' }} ·
                <b>{{ fr ? 'Clic droit' : 'Right button' }}</b> : {{ fr ? 'glisser la vue' : 'slide the view' }} ·
                <b>{{ fr ? 'Molette' : 'Wheel' }}</b> : zoom
              </p>
              <p>
                <b>D</b> : {{ fr ? 'poser' : 'drop' }} · <b>←↑↓→</b> : {{ fr ? 'pousser' : 'nudge' }} ·
                {{ fr ? 'Unité : mm · Plateau' : 'Unit: mm · Plate' }} 220 × 220 mm
              </p>
            </div>
          </div>
        </template>
      </workshop-dock>
      <input ref="stlInput" type="file" accept=".stl,model/stl" class="hidden" @change="onStlChosen">

      <aside
        v-if="showComments && course.publishedId"
        class="absolute inset-y-0 lg:inset-y-4 right-0 lg:right-4 z-50 w-full sm:w-[460px] overflow-y-auto max-lg:border-l lg:border lg:rounded-card border-default bg-default p-5 shadow-pop"
      >
        <DsButton
          class="absolute top-4 right-4 size-9" variant="ghost" color="neutral" icon="i-heroicons-x-mark-20-solid"
          :aria-label="fr ? 'Fermer les commentaires' : 'Close the comments'" @click="showComments = false"
        />
        <CatalogComments :key="course.publishedId" :course-id="course.publishedId" />
      </aside>

      <!-- The panels on the right: the objects and their dimensions, then the questions of a live -->
      <div :ref="el => { layout.zone = el as HTMLElement | null; }" class="max-lg:contents absolute right-4 top-19 bottom-4 flex flex-col gap-3 pointer-events-none">
      <aside data-pointer="panel" class="max-lg:hidden w-[264px] flex flex-col gap-3 min-h-0" :class="!liveShown ? 'flex-1' : layout.folded.first && layout.folded.second ? 'flex-none' : 'flex-[3]'">
        <workshop-island
          v-model:folded="layout.folded.first" class="pointer-events-auto max-h-[40%] shrink-0" :title="fr ? 'Objets' : 'Objects'" :count="objects.length"
        >
          <div :ref="el => { lists.objectsTop = el as HTMLElement | null; }" class="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5" :inert="watching" data-testid="design-objects" @scroll.passive="onListScroll('objectsTop')">
            <button
              v-for="object in objects" :key="object.id" type="button"
              class="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs text-left"
              :class="editor.selection.includes(object.id) ? 'bg-primary/12 text-primary-ink' : 'hover:bg-elevated'"
              :data-testid="`design-object-${object.id}`"
              @click="pickFromList($event, object.id)"
            >
              <span class="size-3 shrink-0 rounded-sm border border-gray-300 dark:border-gray-600" :style="{ background: object.hole ? 'transparent' : object.color }" :class="{ 'border-dashed': object.hole }" />
              <span class="flex-1 truncate">{{ object.label }}</span>
              <Icon v-if="object.locked" name="i-ri-lock-line" class="size-3 opacity-60" />
              <span class="font-mono text-[10px] opacity-60">{{ object.size }}</span>
            </button>
            <p v-if="objects.length === 0" class="px-2 py-4 text-center text-xs text-gray-400">
              {{ fr ? 'Le plan est vide : ajoutez une forme.' : 'The plane is empty: add a shape.' }}
            </p>
          </div>
        </workshop-island>
        <workshop-island v-model:folded="layout.folded.second" class="pointer-events-auto" :title="fr ? 'Propriétés' : 'Properties'">
          <div :ref="el => { lists.propsTop = el as HTMLElement | null; }" class="overflow-y-auto" :inert="watching" @scroll.passive="onListScroll('propsTop')">
            <DesignInspector :item="editor.single" :count="editor.selection.length" :locale="uiLocale" @edit="editor.edit" @opening="did('opening', () => editor.addOpenings(uiLocale, $event))" />
          </div>
        </workshop-island>
      </aside>
      <!-- A live: the questions and who is there. Outside the panels above, which are locked while the live is paused. -->
      <arduino-live-panel
        v-if="course.live.role" v-model:folded="liveFolded" thing="model"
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

    <arduino-live-bar
      v-if="course.live.role === 'guest'" class="lg:z-40" thing="model"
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
      @panel="showLivePanel = !showLivePanel"
      @leave="leaveLive"
      @report="reportingLive = true"
      @end="endLive"
    />
    <arduino-course-player-bar
      v-else-if="inCourse"
      :title="course.courseTitle"
      :time="course.time"
      :duration="course.duration"
      :status="course.status"
      :rate="course.rate"
      :sim-behind="false"
      :voice-loading="course.voiceLoading"
      :simulates="false"
      :chapters="course.chapters"
      :attempts="course.attempts"
      :can-edit-chapters="course.canEditChapters && !smallScreen"
      :can-retake="course.canEditChapters && !smallScreen"
      :watch-only="smallScreen"
      :can-take-control="course.canTakeControl"
      :preparing="false"
      :prepare-progress="0"
      :trying="course.mode === 'try'"
      :try-at="course.tryAt"
      :checkpoints="course.checkpointMarkers"
      :preview-until="course.previewUntil"
      :has-comments="course.publishedId !== null"
      :take-control-title="fr ? 'Recevoir une copie du modèle à cet instant' : 'Get a copy of the model at this instant'"
      :locale="uiLocale"
      @comments="showComments = !showComments"
      @toggle="course.togglePlay()"
      @seek="course.seek"
      @skip="course.skip"
      @rate="course.setRate"
      @take-control="course.takeControl()"
      @return="course.returnToCourse()"
      @open-attempt="course.openAttempt"
      @remove-attempt="course.removeAttempt"
      @keep-attempt="keepAttempt"
      @keep-current="keepAttempt(null)"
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

    <DsModal v-model:open="showSave" :title="fr ? 'Enregistrer dans Mes créations' : 'Save to My creations'">
      <template #body>
        <form class="flex items-center gap-2" @submit.prevent="confirmSave">
          <DsInput v-model="saveName" size="xs" class="flex-1" :maxlength="120" :placeholder="fr ? 'Nom du modèle' : 'Model name'" autofocus data-testid="design-save-name" />
          <DsButton size="xs" type="submit" icon="i-heroicons-bookmark" :loading="account.saving" data-testid="design-save-confirm">{{ fr ? 'Enregistrer' : 'Save' }}</DsButton>
        </form>
      </template>
    </DsModal>
    <CatalogReportModal v-if="course.live.liveId" v-model:open="reportingLive" target-type="live" :target-id="course.live.liveId" />

    <!-- The instructor asks to show this learner's model -->
    <!-- What a learner made during a live that is over, or that they left -->
    <workshop-live-copy-modal
      thing="model" :title="course.live.kept.left?.title ?? null" :locale="uiLocale" @save="saveLeftCopy" @drop="course.live.kept.forget(course.live.kept.left?.liveId ?? '')" @later="course.live.kept.left = null"
    />
    <DsModal :open="askedToShare" :dismissible="false" :title="fr ? 'Partager votre modèle ?' : 'Share your model?'">
      <template #body>
        <div class="space-y-4 text-sm">
          <p>
            {{ fr
              ? 'L’instructeur aimerait montrer votre modèle à tous et pouvoir le modifier avec vous. Votre nom et votre pointeur seront visibles, dans le live et dans sa rediffusion.'
              : 'The instructor would like to show your model to everyone and change it with you. Your name and pointer will be visible, in the live and in its replay.' }}
          </p>
          <div class="flex justify-end gap-2">
            <DsButton variant="ghost" color="neutral" data-testid="live-share-no" @click="course.live.refuseShare()">{{ fr ? 'Non merci' : 'No thanks' }}</DsButton>
            <DsButton data-testid="live-share-yes" @click="course.live.acceptShare(course.ownModel())">{{ fr ? 'Partager' : 'Share' }}</DsButton>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- The pointers of those who take part in a live, when they are on the lists -->
    <arduino-ghost-pointer
      v-for="peer in pagePeers" :key="peer.id" :pointer="peer.pointer" :click="0" :container="root ?? null" :name="peer.name" :colour="peer.colour" still
    />

    <!-- The instructor's pointer when it is on the lists and panels around the view -->
    <arduino-ghost-pointer
      v-if="course.ghostPointer" :still="!watching" :pointer="course.ghostPointer && 'on' in course.ghostPointer ? course.ghostPointer : null" :click="course.ghostClick" :container="root ?? null"
    />

    <design-checkpoint-editor
      v-if="course.editingCheckpoint"
      :key="course.editingCheckpoint.id"
      :checkpoint="course.editingCheckpoint"
      :measured="course.measuredAt(course.editingCheckpoint.t)"
      :locale="uiLocale"
      @save="course.saveCheckpoint"
      @remove="course.removeCheckpoint"
      @cancel="course.editingCheckpoint = null"
    />

    <!-- A finished recording: its title, then it is kept in this browser -->
    <DsModal :open="course.pending !== null && !course.pending.retake" :dismissible="false" :title="fr ? 'Garder cet enregistrement' : 'Keep this recording'">
      <template #body>
        <form class="space-y-3 text-sm" @submit.prevent="keepRecording">
          <p class="text-xs text-gray-500">
            {{ clock(course.pending?.recording.duration ?? 0) }} ·
            {{ pendingTarget === 'none'
              ? (fr ? 'Il est gardé seulement dans ce navigateur. Vous le relisez, ajoutez des points de contrôle, puis le publiez.' : 'It is kept in this browser only. You review it, add checkpoints, then publish it.')
              : (fr ? 'Il est envoyé à ce cours et s’ouvre aussitôt, pour que vous le relisiez. Rien n’est mis en ligne sans vous, sauf si ce cours est déjà publié.' : 'It is sent to this course and opens right away, so you can review it. Nothing goes online without you, unless this course is already published.') }}
          </p>
          <DsField :label="fr ? 'Titre du cours' : 'Title of the course'">
            <DsInput v-model="pendingTitle" class="w-full" maxlength="80" autofocus data-testid="design-pending-title" />
          </DsField>
          <DsField v-if="myCourses.length || canCreate" :label="fr ? 'Relier au cours' : 'Link to the course'">
            <DsSelect v-model="pendingTarget" :items="targetItems" class="w-full" data-testid="design-pending-target" />
          </DsField>
          <div class="flex justify-end gap-2">
            <DsButton type="button" variant="ghost" color="error" @click="discardRecording">{{ fr ? 'Jeter' : 'Discard' }}</DsButton>
            <DsButton type="submit" icon="i-heroicons-check" data-testid="design-pending-save">{{ fr ? 'Garder' : 'Keep' }}</DsButton>
          </div>
        </form>
      </template>
    </DsModal>

    <!-- A chapter recorded again: the old take is replaced for good -->
    <DsModal :open="!!course.pending?.retake" :dismissible="false" :title="fr ? `Remplacer « ${course.pending?.retake?.title} » ?` : `Replace “${course.pending?.retake?.title}”?`">
      <template #body>
        <div class="space-y-3 text-sm">
          <p class="text-xs text-gray-500">
            {{ fr
              ? `La nouvelle prise dure ${clock(course.pending?.recording.duration ?? 0)}, l’ancienne ${clock(course.pending?.retake?.length ?? 0)}. L’ancienne ne pourra pas être retrouvée.`
              : `The new take lasts ${clock(course.pending?.recording.duration ?? 0)}, the old one ${clock(course.pending?.retake?.length ?? 0)}. The old one cannot be recovered.` }}
          </p>
          <div class="flex justify-end gap-2">
            <DsButton variant="ghost" color="neutral" @click="course.discardPending()">{{ fr ? 'Garder l’ancienne' : 'Keep the old one' }}</DsButton>
            <DsButton icon="i-heroicons-check" data-testid="design-retake-save" @click="course.saveRetake()">{{ fr ? 'Remplacer' : 'Replace' }}</DsButton>
          </div>
        </div>
      </template>
    </DsModal>

    <!-- Recording a chapter again: with or without the voice -->
    <DsModal :open="retakeAsked !== null" :title="fr ? 'Refaire ce chapitre' : 'Record this chapter again'" @update:open="retakeAsked = null">
      <template #body>
        <div class="space-y-3 text-sm">
          <p class="text-xs text-gray-500">
            {{ fr
              ? 'L’atelier reprend l’état du début du chapitre. La nouvelle prise remplace l’ancienne ; les chapitres suivants restent.'
              : 'The workshop takes the state the chapter starts in. The new take replaces the old one; the next chapters stay.' }}
          </p>
          <div class="flex justify-end gap-2">
            <DsButton variant="soft" color="neutral" icon="i-heroicons-video-camera" @click="startRetake(false)">{{ fr ? 'Sans la voix' : 'Without the voice' }}</DsButton>
            <DsButton color="error" icon="i-heroicons-microphone" @click="startRetake(true)">{{ fr ? 'Avec la voix' : 'With the voice' }}</DsButton>
          </div>
        </div>
      </template>
    </DsModal>
  </div>
</template>

<script setup lang="ts">
import type { LiveCard } from '#shared/types/live';
import type { DesignItem, DesignModel, DesignShapeKind, Vec3 } from '~/types/design';
import type { DsMenuItem, DsOption } from '~/utils/ds';
import { checkModel, rowOfTemplates, SHAPES, shapeOf, topLevel } from '~/lib/design/model';
import { TEMPLATE_REFS, TEMPLATES, templateOf } from '~/lib/design/templates';
import { to3mf, toStl } from '~/lib/design/export';
import { MAX_STL_BYTES, readStl } from '~/lib/design/mesh';
import type { DesignDraft, DesignTool } from '~/components/design/DesignViewport.vue';
import { peerColour } from '~/lib/arduino/live/colours';
import type { DesignCheck } from '~/lib/design/course/checkpoints';
import { DEFAULT_DESIGN_DESK, type DesignDesk } from '~/lib/design/course/desk';
import type { DesignIntent } from '~/lib/design/course/types';
import DesignSketchPanel from '~/components/design/DesignSketchPanel.vue';
import DesignViewport from '~/components/design/DesignViewport.vue';

/** The 3D workshop: a part to print is built from shapes that add up or dig into one another. */

definePageMeta({ layout: false });

const { locale } = useI18n();
const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();
const toast = useToast();
const colorMode = useColorMode();

const uiLocale = computed<'fr' | 'en'>(() => (locale.value === 'fr' ? 'fr' : 'en'));
const fr = computed(() => uiLocale.value === 'fr');
const dark = computed(() => colorMode.value === 'dark');
useHead({ title: () => (fr.value ? 'rOOm · Atelier 3D' : 'rOOm · 3D workshop') });

const STORAGE_KEY = 'room_design_v1';

const { kernel, failed: kernelError, ready: kernelReady } = useDesignKernel();
const viewport = ref<InstanceType<typeof DesignViewport>>();

const root = ref<HTMLElement>();
const smallScreen = ref(false);

const editor = useDesignEditor(kernel, () => course.frozen(), (reason) => {
  toast.add({
    title: reason === 'too-deep'
      ? (fr.value ? 'Trop de groupes les uns dans les autres' : 'Too many groups inside one another')
      : reason === 'too-large'
        ? (fr.value ? 'Ces objets sont trop éloignés pour former un groupe (1 m au plus)' : 'These objects are too far apart to make a group (1 m at most)')
        : reason === 'too-heavy'
          ? (fr.value ? 'Trop d’objets importés dans ce modèle' : 'Too many imported objects in this model')
        : (fr.value ? 'Limite atteinte (500 objets)' : 'Limit reached (500 objects)'),
    color: 'warning',
  });
});
const model = toRef(editor, 'model');

/** The path after the logo: the workshop, then the course open, after the learning path it is kept for. */
const trail = computed(() => {
  const workshop = { label: fr.value ? 'atelier 3D' : '3D workshop' };
  if (!inCourse.value) return [workshop];
  const path = course.onlyPath ? [{ label: course.onlyPath.title, to: localePath(`/catalog/path/${course.onlyPath.slug}`) }] : [];
  return [workshop, ...path, { label: course.courseTitle || (fr.value ? 'cours' : 'course') }];
});

// ------------------------------------------------------------------ Tools

const tool = ref<DesignTool>('move');
const ruler = ref<{ a: Vec3; b?: Vec3 } | null>(null);
const draft = ref<DesignDraft | null>(null);

/** How the panels are set: recorded in a course, and shown again by its replay (lib/design/course/desk.ts). */
const desk = reactive<DesignDesk>({ ...DEFAULT_DESIGN_DESK });

// ------------------------------------------------------------------ Courses

const course = useDesignCourse({
  model,
  selection: toRef(editor, 'selection'),
  open: next => editor.open(next),
  merge: (next, patch) => editor.merge(next, patch),
  patchHistory: patch => editor.patchHistory(patch),
  tool,
  ruler,
  draft,
  desk,
  camera: () => viewport.value?.cameraNow() ?? null,
  setCamera: view => viewport.value?.setCamera(view),
  fit: () => viewport.value?.fit(),
  kernel: () => kernel.value,
  locale: uiLocale,
  notify: (title, description, color) => toast.add({ title, description, color }),
  watchOnly: () => smallScreen.value,
});

/** A course is on screen, watched or taken over. */
const inCourse = computed(() => course.mode === 'watch' || course.mode === 'try');
/** The workshop shows the course: nothing is the viewer's to change. */
const watching = computed(() => course.mode === 'watch');

/** A course is watched: what the instructor points at is shown, even if it is put away here. */
const pointedAt = computed(() => (watching.value && course.ghostPointer && 'on' in course.ghostPointer ? course.ghostPointer.on ?? '' : ''));

// Where the floating panels are.
const layout = reactive(useWorkshopLayout({
  small: () => smallScreen.value,
  aside: () => liveShown.value,
  watching: () => watching.value,
  folds: { first: toRef(desk, 'foldObjects'), second: toRef(desk, 'foldProps') },
  pointed: () => pointedAt.value === 'panel',
}));
/** The shapes of the dock: as many as there is room for. */
const dockShapes = computed(() => SHAPES.slice(0, layout.piecesFor(330)));
/** In a course being watched, the tray opens when the instructor's does (`pointed`). */
const trayOpen = computed({
  get: () => !watching.value && desk.tray,
  set: (open) => { if (!watching.value) desk.tray = open; },
});
function setAlign(open: boolean) {
  if (!watching.value) desk.align = open;
}
type ScrolledList = 'trayTop' | 'objectsTop' | 'propsTop';
const lists: Record<ScrolledList, HTMLElement | null> = { trayTop: null, objectsTop: null, propsTop: null };
function onListScroll(list: ScrolledList) {
  // Out of sight, a list has no height and says nothing of where it was.
  if (!watching.value && lists[list]?.clientHeight) desk[list] = Math.round(lists[list].scrollTop);
}
watch(() => [desk.trayTop, desk.objectsTop, desk.propsTop, desk.tray, desk.foldObjects, desk.foldProps, watching.value], () => {
  if (!watching.value) return;
  for (const list of ['trayTop', 'objectsTop', 'propsTop'] as const) if (lists[list]) lists[list].scrollTop = desk[list];
}, { flush: 'post' });
/** A shape is on its way to the view: the tray leaves it the room. */
const carrying = ref(false);
const trayPointed = computed(() => /^(shapes|template-|bring-stl)/.test(pointedAt.value)
  || (pointedAt.value.startsWith('shape-') && !dockShapes.value.some(shape => `shape-${shape.kind}` === pointedAt.value)));
const showCourses = ref(false);
const courseFileInput = ref<HTMLInputElement | null>(null);
const showComments = ref(false);
const retakeAsked = ref<number | null>(null);
const pendingTitle = ref('');
const publishing = ref<string | null>(null);
const authorApi = useAuthorContents();
const authUser = useAuthUser();
const canCreate = computed(() => !!authUser.value?.verified);
const myCourses = ref<Array<{ id: string; title: string }>>([]);
/** Where a finished recording goes: a course of the author, "new" for a draft made on the spot, or "none". */
const pendingTarget = ref('none');
const targetItems = computed(() => [
  ...(canCreate.value ? [{ value: 'new', label: fr.value ? 'Nouveau cours (brouillon)' : 'New course (draft)' }] : []),
  ...myCourses.value.map(mine => ({ value: mine.id, label: mine.title })),
  { value: 'none', label: fr.value ? 'Aucun : garder dans ce navigateur' : 'None: keep in this browser' },
]);
/** Drafts made for a recording, so that sending again after a failure does not make a second one. */
const draftsMade = new Map<string, string>();

const clock = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

// Lives: teaching one, following one (see useDesignLive).
const showLivePanel = ref(false);
const liveShown = computed(() => !!course.live.role && !smallScreen.value && showLivePanel.value);
const liveFolded = computed({ get: () => !showLivePanel.value, set: (folded) => { showLivePanel.value = !folded; } });
const canEndLive = ref(false);
const reportingLive = ref(false);
const raisedHands = computed(() => course.live.room?.people.filter(person => person.hand).length ?? 0);
const askedToShare = computed(() => course.live.role === 'guest' && !smallScreen.value && course.live.me !== null && course.live.room?.asked === course.live.me);

/** The pointers of the others: in the scene, and on the lists around it. */
const scenePeers = computed(() => Object.entries(course.peers).flatMap(([id, peer]) =>
  (peer.pointer && 'p' in peer.pointer ? [{ id, name: peer.name, colour: peerColour(peer.n), at: peer.pointer.p }] : [])));
const pagePeers = computed(() => Object.entries(course.peers).flatMap(([id, peer]) =>
  (peer.pointer && 'on' in peer.pointer ? [{ id, name: peer.name, colour: peerColour(peer.n), pointer: peer.pointer }] : [])));

async function beginLive(title: string, withVoice: boolean, planned?: string) {
  showCourses.value = false;
  showLivePanel.value = true;
  await course.live.start(title, withVoice, planned);
}

/** From the page "Create" (`?teach=1`), or from the card of one's own announced live: the panel where a live starts. */
function openTeaching() {
  const { teach: _teach, live: _live, ...rest } = route.query;
  void router.replace({ query: rest });
  if (smallScreen.value) {
    toast.add({ title: fr.value ? 'Un live se fait depuis un ordinateur' : 'A live is made from a computer', color: 'warning' });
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
  if (live.author.id === authUser.value?.id) return openTeaching();
  const date = liveDate(live.starts, uiLocale.value);
  toast.add({
    title: live.title,
    description: fr.value ? `Ce live est prévu ${date}. Revenez à ce moment-là avec le même lien.` : `This live is planned for ${date}. Come back then with the same link.`,
    color: 'info',
  });
}

async function openLive(id: string) {
  try {
    const live = await $fetch<LiveCard & { canEnd: boolean }>(`/api/live/${encodeURIComponent(id)}`);
    if (live.workshop !== 'design') {
      await router.replace(localePath({ path: '/arduino', query: { live: id } }));
      return;
    }
    if (live.starts) return tellPlanned({ ...live, starts: live.starts });
    canEndLive.value = live.canEnd;
    course.live.join(id);
  } catch {
    course.live.kept.offer();
    toast.add({
      title: fr.value ? 'Ce live est terminé' : 'This live is over',
      description: fr.value ? 'S’il est publié, sa rediffusion est dans le catalogue.' : 'If it is published, its replay is in the catalog.',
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
  if (await keepAttempt(null)) course.live.copySaved();
}

async function saveLeftCopy() {
  const { left } = course.live.kept;
  if (left && await keepInMontages(left.work, `${fr.value ? 'Essai' : 'Attempt'} · ${left.title}`)) course.live.kept.forget(left.liveId);
}

async function endLive() {
  await $fetch(`/api/live/${course.live.liveId}/end`, { method: 'POST' }).catch(() => { /* over already */ });
}

async function copyLiveLink() {
  const link = new URL(localePath({ path: '/design', query: { live: course.live.liveId } }), window.location.origin).href;
  const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  toast.add({ title: copied ? (fr.value ? 'Lien copié' : 'Link copied') : link, color: 'success' });
}

/** Does something, and names it for the recording. */
function did(intent: DesignIntent, action: () => void) {
  action();
  course.onIntent(intent);
}

const INTENTS: Record<DesignIntent, [string, string]> = {
  add: ['Ajouter', 'Add'],
  delete: ['Supprimer', 'Delete'],
  duplicate: ['Dupliquer', 'Duplicate'],
  group: ['Grouper', 'Group'],
  ungroup: ['Dégrouper', 'Ungroup'],
  align: ['Aligner', 'Align'],
  drop: ['Poser sur le plan', 'Drop on the plane'],
  undo: ['Annuler', 'Undo'],
  redo: ['Rétablir', 'Redo'],
  hole: ['Transformer en trou', 'Turn into a hole'],
  solid: ['Transformer en solide', 'Turn into a solid'],
  opening: ['Ajouter une ouverture', 'Add an opening'],
  export: ['Exporter pour l’impression', 'Export to print'],
};
const intentLabel = (intent: DesignIntent) => INTENTS[intent][fr.value ? 0 : 1];

async function record(withVoice: boolean) {
  showCourses.value = false;
  await course.startRecording(withVoice);
}

watch(() => course.pending, (pending) => {
  if (!pending || pending.retake) return;
  const day = new Date().toLocaleDateString(fr.value ? 'fr-FR' : 'en-US');
  pendingTitle.value = course.live.ended?.title ?? (fr.value ? `Cours 3D du ${day}` : `3D course of ${day}`);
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

async function keepRecording() {
  const target = pendingTarget.value;
  const id = await course.savePending(pendingTitle.value);
  if (id && target !== 'none') await publish(id, target);
}

function discardRecording() {
  if (window.confirm(fr.value ? 'Jeter cet enregistrement ? Il ne pourra pas être retrouvé.' : 'Discard this recording? It cannot be recovered.')) course.discardPending();
}

async function openSavedCourse(id: string) {
  showCourses.value = false;
  await course.openLocalCourse(id);
}

async function removeSavedCourse(id: string, title: string) {
  if (window.confirm(fr.value ? `Supprimer « ${title} » de ce navigateur ?` : `Delete “${title}” from this browser?`)) await course.removeCourse(id);
}

function closeCourse() {
  course.closeCourse();
  showComments.value = false;
  const { course: _course, t: _t, ...rest } = route.query;
  void router.replace({ query: rest });
}

function onCourseFileChosen(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  showCourses.value = false;
  void course.importCourse(file);
}

async function startRetake(withVoice: boolean) {
  const index = retakeAsked.value;
  retakeAsked.value = null;
  if (index !== null) await course.recordChapterAgain(index, withVoice);
}

/**
 * Sends a recording of this browser to rOOm: to the draft named by `?record=`,
 * to the course it was already sent to, or to a new draft of tutorial.
 * `target`, chosen when the recording ended, comes first: a course, or "new".
 */
async function publish(id: string, target?: string) {
  const saved = course.courses.find(one => one.id === id);
  if (!saved || publishing.value) return;
  publishing.value = id;
  try {
    const wanted = target ?? (typeof route.query.record === 'string' ? route.query.record : '');
    await loadMyCourses();
    const known = (one?: string) => myCourses.value.find(mine => mine.id === one)?.id;
    let courseId = known(wanted) ?? (target === 'new' ? undefined : known(saved.remote?.courseId)) ?? known(draftsMade.get(id));
    if (!courseId) {
      courseId = (await authorApi.create({ kind: 'tutorial', title: saved.title, type: saved.live ? 'live' : 'single' })).id;
      draftsMade.set(id, courseId);
    }
    if (!await course.publishCourse(id, courseId)) throw new Error('not sent');
    const to = localePath({ path: '/publish', query: { id: courseId } });
    toast.add({
      title: fr.value ? 'Enregistrement relié au cours' : 'Recording linked to the course',
      description: fr.value ? 'Relisez-le, puis terminez la publication.' : 'Review it, then finish publishing.',
      color: 'success',
      actions: [{ label: fr.value ? 'Terminer la publication' : 'Finish publishing', onClick: () => { void navigateTo(to); } }],
    });
  } catch (error) {
    console.error('[Design Course] Could not publish', error);
    toast.add({
      title: fr.value ? 'Envoi impossible' : 'Could not send',
      description: fr.value
        ? 'Il faut un compte dont l’adresse est vérifiée. L’enregistrement reste dans ce navigateur.'
        : 'It takes an account with a verified address. The recording stays in this browser.',
      color: 'error',
    });
  } finally {
    publishing.value = null;
  }
}

/** Copies an attempt (or the model in hand) into My montages, where it lives on without the course. */
async function keepAttempt(id: string | null): Promise<boolean> {
  const attempt = id ? course.attempts.find(one => one.id === id) : null;
  const data = attempt?.model ?? model.value;
  const name = `${fr.value ? 'Essai' : 'Attempt'} · ${course.live.title || course.courseTitle || (fr.value ? 'cours' : 'course')} · ${clock(attempt?.t ?? course.tryAt)}`;
  return await keepInMontages(data, name);
}

async function keepInMontages(data: DesignModel, title: string): Promise<boolean> {
  const name = title.slice(0, 60);
  const ok = account.signedIn && await account.keepCopy(name, JSON.parse(JSON.stringify(data)) as DesignModel);
  toast.add(ok
    ? { title: fr.value ? 'Copié dans Mes créations' : 'Copied to My creations', description: name, color: 'success' }
    : { title: fr.value ? 'Copie impossible' : 'Could not copy', description: account.signedIn ? undefined : (fr.value ? 'Connectez-vous pour garder une copie.' : 'Sign in to keep a copy.'), color: 'error' });
  return ok;
}

const activeCheckpointState = computed(() => course.checkpointMarkers.find(cp => cp.id === course.activeCheckpoint?.id)?.state ?? 'open');

function describeCheck(check: DesignCheck): string {
  const f = fr.value;
  switch (check.kind) {
    case 'shape': {
      const shape = check.shape === 'group' ? null : shapeOf(check.shape);
      const name = shape ? (f ? shape.nameFr : shape.nameEn) : (f ? 'Groupe' : 'Group');
      return `${f ? 'Forme' : 'Shape'} : ${check.min > 1 ? `${check.min} × ` : ''}${name}${check.hole ? (f ? ' (trou)' : ' (hole)') : ''}`;
    }
    case 'hole': return f ? `Pièce creusée (${check.min} trou${check.min > 1 ? 's' : ''})` : `Part dug (${check.min} hole${check.min > 1 ? 's' : ''})`;
    case 'size': return `${f ? 'Dimensions' : 'Dimensions'} : ${check.size.map(side => side ?? '…').join(' × ')} mm ± ${check.tolerance}`;
    case 'volume': return `Volume : ${Math.round(check.min / 100) / 10} – ${Math.round(check.max / 100) / 10} cm³`;
    case 'fits': {
      const template = templateOf(check.ref);
      return `${f ? 'Rentre' : 'Fits'} : ${(f ? template?.nameFr : template?.nameEn) ?? check.ref}`;
    }
  }
}
const plannedChecks = computed(() => (course.activeCheckpoint?.checks ?? []).map(describeCheck));

/** The pointer over a named part of the page (the lists, the panel): a course shows it there. */
function onPagePointer(event: PointerEvent) {
  if (course.mode !== 'recording' && course.live.role !== 'guest') return;
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-pointer]');
  if (!target) return;
  const box = target.getBoundingClientRect();
  course.onPointer({ on: target.dataset.pointer!, x: Math.round(event.clientX - box.left), y: Math.round(event.clientY - box.top) });
}

function onPagePress(event: PointerEvent) {
  if (course.mode !== 'recording' && course.live.role !== 'guest') return;
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-pointer]');
  if (!target) return;
  const box = target.getBoundingClientRect();
  course.onPress({ on: target.dataset.pointer!, x: Math.round(event.clientX - box.left), y: Math.round(event.clientY - box.top) });
}

function onResize() {
  smallScreen.value = window.innerWidth < 1024;
}

const TOOLS: Array<{ tool: DesignTool; icon: string; fr: string; en: string; key: string }> = [
  { tool: 'move', icon: 'i-ri-drag-move-2-line', fr: 'Déplacer', en: 'Move', key: 'M' },
  { tool: 'rotate', icon: 'i-ri-refresh-line', fr: 'Tourner', en: 'Turn', key: 'R' },
  { tool: 'size', icon: 'i-ri-expand-diagonal-line', fr: 'Taille', en: 'Size', key: 'S' },
  { tool: 'measure', icon: 'i-ri-ruler-line', fr: 'Règle', en: 'Ruler', key: 'L' },
];
function setTool(next: DesignTool) {
  tool.value = next;
  ruler.value = null;
}

function onMeasure(at: Vec3) {
  ruler.value = !ruler.value || ruler.value.b ? { a: at } : { a: ruler.value.a, b: at };
}

const distance = computed(() => {
  const r = ruler.value;
  return r?.b ? Math.round(Math.hypot(r.a[0] - r.b[0], r.a[1] - r.b[1], r.a[2] - r.b[2]) * 100) / 100 : 0;
});

const SNAPS: DsOption[] = [
  { label: '5 mm', value: '5' },
  { label: '1 mm', value: '1' },
  { label: '0,5 mm', value: '0.5' },
  { label: '0,1 mm', value: '0.1' },
];
const snap = computed(() => Number(desk.snap));

const canGroup = computed(() => editor.selected.filter(item => item.kind !== 'template' && !item.locked).length > 1);
const canUngroup = computed(() => editor.selected.some(item => item.kind === 'group' && !item.locked));

// ------------------------------------------------------------------ The list of objects

function labelOf(item: DesignItem): string {
  if (item.name) return item.name;
  if (item.kind === 'group') return fr.value ? 'Groupe' : 'Group';
  if (item.kind === 'template') {
    const template = templateOf(item.props?.ref);
    return (fr.value ? template?.nameFr : template?.nameEn) ?? (fr.value ? 'Gabarit' : 'Template');
  }
  const shape = shapeOf(item.kind);
  return (fr.value ? shape?.nameFr : shape?.nameEn) ?? item.kind;
}

const short = (value: number) => String(Math.round(value * 10) / 10);
const objects = computed(() => topLevel(editor.model).map(item => ({
  id: item.id,
  label: labelOf(item),
  hole: !!item.hole,
  locked: !!item.locked,
  color: item.kind === 'template' ? '#10b981' : item.color ?? '#3b82f6',
  size: item.size.map(short).join('×'),
})));

function pickFromList(event: MouseEvent, id: string) {
  if (event.shiftKey || event.metaKey || event.ctrlKey) {
    editor.select(editor.selection.includes(id) ? editor.selection.filter(other => other !== id) : [...editor.selection, id]);
  } else {
    editor.select([id]);
  }
}

// ------------------------------------------------------------------ Bringing a shape

let placing: { kind: DesignShapeKind | 'template'; ref?: string; x: number; y: number; moved: boolean } | null = null;

function startPlacing(event: PointerEvent, kind: DesignShapeKind | 'template', ref?: string) {
  if (event.button !== 0 || course.frozen()) return;
  placing = { kind, ref, x: event.clientX, y: event.clientY, moved: false };
  window.addEventListener('pointermove', onPlacingMove);
  window.addEventListener('pointerup', onPlacingEnd, { once: true });
  event.preventDefault();
}

function onPlacingMove(event: PointerEvent) {
  if (!placing) return;
  if (!placing.moved && Math.hypot(event.clientX - placing.x, event.clientY - placing.y) < 5) return;
  placing.moved = true;
  carrying.value = true;
  const at = viewport.value?.planePoint(event.clientX, event.clientY) ?? null;
  draft.value = at ? { kind: placing.kind, ref: placing.ref, at, hole: desk.hole } : null;
}

function onPlacingEnd(event: PointerEvent) {
  window.removeEventListener('pointermove', onPlacingMove);
  const was = placing;
  placing = null;
  draft.value = null;
  carrying.value = false;
  if (!was) return;
  // A click: the shape arrives in the middle of the view.
  const at = was.moved ? viewport.value?.planePoint(event.clientX, event.clientY) : viewport.value?.centre() ?? [0, 0];
  if (!at) return;
  if (was.kind === 'template') editor.addPart(was.ref ?? '', at, was.moved);
  else editor.add(was.kind, at, desk.hole, was.moved);
  course.onIntent('add');
}

// ------------------------------------------------------------------ Bringing a file

const stlInput = ref<HTMLInputElement | null>(null);
const bringing = ref(false);

const STL_PROBLEMS: Record<string, [string, string]> = {
  unreadable: ['Ce n’est pas un fichier STL lisible.', 'This is not an STL file that can be read.'],
  heavy: ['Le fichier dépasse 50 Mo.', 'The file is over 50 MB.'],
  open: ['Sa surface n’est pas fermée : réparez-le dans un slicer, puis exportez-le à nouveau.', 'Its surface is not closed: repair it in a slicer, then export it again.'],
  'too-large': ['Il dépasse 1 m : vérifiez que son unité est le millimètre.', 'It is over 1 m: check that its unit is the millimetre.'],
  'too-fine': ['Il est trop détaillé pour être allégé sans le déformer.', 'It has too many details to be made lighter without spoiling it.'],
};

async function onStlChosen(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !kernel.value || course.frozen()) return;
  bringing.value = true;
  try {
    // Lets the button show that it works: a large file takes a second or two.
    await new Promise(resolve => setTimeout(resolve, 30));
    const corners = file.size > MAX_STL_BYTES ? null : readStl(new Uint8Array(await file.arrayBuffer()));
    const made = corners ? kernel.value.bring(corners) : { problem: file.size > MAX_STL_BYTES ? 'heavy' : 'unreadable' };
    if ('problem' in made) {
      toast.add({ title: fr.value ? 'Import impossible' : 'Could not import', description: STL_PROBLEMS[made.problem]?.[fr.value ? 0 : 1], color: 'error' });
      return;
    }
    if (course.frozen() || !editor.bring(made, file.name.replace(/\.stl$/i, ''), viewport.value?.centre() ?? [0, 0], desk.hole)) return;
    course.onIntent('add');
    if (made.off > 0.05) {
      toast.add({
        title: fr.value ? 'Objet allégé' : 'Object made lighter',
        description: fr.value ? `Il avait trop de triangles : il s’écarte du fichier de ${short(made.off)} mm au plus.` : `It had too many triangles: it is within ${short(made.off)} mm of the file.`,
        color: 'warning',
      });
    }
  } finally {
    bringing.value = false;
  }
}

// ------------------------------------------------------------------ Files

function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function fileName(): string {
  const title = account.current?.title ?? account.foreign?.title ?? (fr.value ? 'modele' : 'model');
  return title.normalize('NFD').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'model';
}

function exportAs(format: 'stl' | '3mf') {
  const mesh = kernel.value?.printable(editor.model);
  if (!mesh) {
    toast.add({
      title: fr.value ? 'Rien à imprimer' : 'Nothing to print',
      description: fr.value ? 'Le modèle n’a aucun solide. Un trou seul ne s’imprime pas : groupez-le avec un solide.' : 'The model has no solid. A hole alone is not printed: group it with a solid.',
      color: 'warning',
    });
    return;
  }
  if (format === 'stl') download(toStl(mesh, fileName()), `${fileName()}.stl`, 'model/stl');
  else download(to3mf(mesh), `${fileName()}.3mf`, 'model/3mf');
  const size = [0, 1, 2].map(axis => short(mesh.box.max[axis]! - mesh.box.min[axis]!)).join(' × ');
  toast.add({
    title: fr.value ? 'Fichier prêt pour l’impression' : 'File ready to print',
    description: `${size} mm · ${short(mesh.volume / 1000)} cm³`,
    color: 'success',
  });
}

const exportMenu = computed<DsMenuItem[][]>(() => [[
  { label: fr.value ? 'STL (tous les slicers)' : 'STL (every slicer)', icon: 'i-ri-printer-line', onSelect: () => exportAs('stl') },
  { label: fr.value ? '3MF (avec l’unité)' : '3MF (with the unit)', icon: 'i-ri-printer-cloud-line', onSelect: () => exportAs('3mf') },
]]);

// ------------------------------------------------------------------ My montages

const account = reactive(useWorkshopMontage<DesignModel>(model, () => course.mode !== 'edit' || course.retake !== null, 'design'));
const showSave = ref(false);
const saveName = ref('');

function openSave() {
  saveName.value = account.foreign?.title ?? (fr.value ? `Modèle du ${new Date().toLocaleDateString('fr-FR')}` : `Model of ${new Date().toLocaleDateString('en-US')}`);
  showSave.value = true;
}

async function confirmSave() {
  const name = saveName.value.trim().slice(0, 120);
  if (!name) return;
  const saved = await account.saveAs(name);
  if (!saved) {
    toast.add({ title: fr.value ? 'Enregistrement impossible' : 'Could not save', description: account.lastError ?? undefined, color: 'error' });
    return;
  }
  showSave.value = false;
  void router.replace({ query: { ...route.query, model: saved.id } });
  toast.add({ title: fr.value ? 'Enregistré dans Mes créations' : 'Saved to My creations', description: fr.value ? 'Les changements sont maintenant enregistrés tout seuls.' : 'Changes are now saved by themselves.', color: 'success' });
}

async function openFromAccount(id: string): Promise<boolean> {
  if (!(await account.open(id))) {
    toast.add({ title: fr.value ? 'Modèle introuvable' : 'Model not found', color: 'error' });
    return false;
  }
  // What the account holds is checked like any other document before it is shown.
  const checked = checkModel(model.value, TEMPLATE_REFS);
  editor.open('model' in checked ? checked.model : { format: 1, unit: 'mm', items: [] });
  void router.replace({ query: { ...route.query, model: id } });
  nextTick(() => viewport.value?.fit());
  return true;
}

function newModel() {
  account.detach();
  editor.open({ format: 1, unit: 'mm', items: [] });
  const { model: _model, ...rest } = route.query;
  void router.replace({ query: rest });
}

const modelsMenu = computed<DsMenuItem[][]>(() => {
  const head: DsMenuItem[] = [{ label: fr.value ? 'Nouveau modèle' : 'New model', icon: 'i-heroicons-plus', onSelect: newModel }];
  if (!account.signedIn) {
    return [head, [{ label: fr.value ? 'Se connecter pour enregistrer' : 'Sign in to save', icon: 'i-heroicons-arrow-right-on-rectangle', to: localePath('/login') }]];
  }
  head.push(
    { label: fr.value ? 'Enregistrer dans Mes créations…' : 'Save to My creations…', icon: 'i-heroicons-bookmark', onSelect: openSave },
    { label: fr.value ? 'Gérer Mes créations' : 'Manage My creations', icon: 'i-heroicons-squares-2x2', to: localePath('/me/creations?type=model') },
  );
  const list: DsMenuItem[] = account.mine.length === 0
    ? [{ label: fr.value ? '(aucun modèle)' : '(no model)', disabled: true }]
    : account.mine.slice(0, 30).map(item => ({
      label: item.title,
      icon: account.current?.id === item.id ? 'i-heroicons-check' : 'i-ri-box-3-line',
      onSelect: () => void openFromAccount(item.id),
    }));
  return [head, list];
});

// ------------------------------------------------------------------ Around a circuit

/** Parts of the Arduino workshop that share the template of another. */
const SAME_TEMPLATE: Record<string, string> = { 'led-rgb': 'led' };

/**
 * `?circuit=<id>` (`montage` in the links made before) or `?parts=led,servo`: starts a model with the templates of the
 * parts of a circuit, in a row, to design an enclosure around them.
 */
async function startFromCircuit() {
  const { circuit, montage: before, parts: fromParts, ...rest } = route.query;
  const fromCircuit = circuit ?? before;
  let types: string[] = [];
  if (typeof fromParts === 'string') types = fromParts.split(',');
  else if (typeof fromCircuit === 'string') {
    try {
      const detail = await $fetch<{ circuit: { parts?: Array<{ type?: unknown }> } | null }>(`/api/montages/${encodeURIComponent(fromCircuit)}`);
      types = (detail.circuit?.parts ?? []).map(part => String(part?.type ?? ''));
    } catch {
      toast.add({ title: fr.value ? 'Circuit introuvable' : 'Circuit not found', color: 'error' });
    }
  } else return;
  void router.replace({ query: rest });

  const found = types.slice(0, 60)
    .map(type => TEMPLATES.find(template => template.part === (SAME_TEMPLATE[type] ?? type)))
    .filter((template): template is NonNullable<typeof template> => !!template);
  if (found.length === 0) {
    toast.add({ title: fr.value ? 'Aucun gabarit pour ce circuit' : 'No template for this circuit', color: 'warning' });
    return;
  }
  if (editor.model.items.length > 0 && !window.confirm(fr.value
    ? 'Remplacer le modèle en cours par les gabarits de ce circuit ?'
    : 'Replace the current model with the templates of this circuit?')) return;
  account.detach();
  editor.open(rowOfTemplates(found));
  nextTick(() => viewport.value?.fit());
  toast.add({
    title: fr.value ? `${found.length} gabarits posés` : `${found.length} templates placed`,
    description: fr.value
      ? 'Ils sont à leur vraie taille. Construisez votre boîtier autour : ils ne seront pas imprimés.'
      : 'They are at their real size. Build your enclosure around them: they will not be printed.',
    color: 'success',
  });
}

// ------------------------------------------------------------------ This browser

let keepTimer: ReturnType<typeof setTimeout> | null = null;
watch(model, () => {
  if (keepTimer) clearTimeout(keepTimer);
  keepTimer = setTimeout(() => {
    // The model of a course, or of an attempt, is not the visitor's own work in progress.
    if (course.mode !== 'edit' || course.retake) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(model.value));
    } catch {
      // A full or closed storage: the model stays on screen.
    }
  }, 500);
}, { deep: true });

function restore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const checked = raw ? checkModel(JSON.parse(raw), TEMPLATE_REFS) : null;
    if (checked && 'model' in checked) editor.open(checked.model);
  } catch {
    // Not a model: start empty.
  }
}

// ------------------------------------------------------------------ Keyboard

function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]')) return;
  if (watching.value) {
    // A course is shown: the keyboard drives the player.
    if (event.key === ' ') course.togglePlay();
    else if (event.key === 'ArrowLeft') course.skip(-1);
    else if (event.key === 'ArrowRight') course.skip(1);
    else return;
    event.preventDefault();
    return;
  }
  if (course.frozen()) return;
  const mod = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  const done = () => event.preventDefault();
  if (mod && key === 'z') {
    if (event.shiftKey) did('redo', editor.redo);
    else did('undo', editor.undo);
    return done();
  }
  if (mod && key === 'y') {
    did('redo', editor.redo);
    return done();
  }
  if (mod && key === 'd') {
    did('duplicate', editor.duplicate);
    return done();
  }
  if (mod && key === 'g') {
    if (event.shiftKey) did('ungroup', editor.ungroup);
    else did('group', editor.group);
    return done();
  }
  if (mod && key === 'a') {
    editor.selectAll();
    return done();
  }
  if (mod || event.altKey) return;
  const step = snap.value * (event.shiftKey ? 10 : 1);
  switch (event.key) {
    case 'Delete':
    case 'Backspace':
      did('delete', editor.remove);
      return done();
    case 'Escape':
      if (ruler.value) ruler.value = null;
      else editor.select([]);
      return done();
    case 'ArrowLeft': editor.nudge([-step, 0, 0]); return done();
    case 'ArrowRight': editor.nudge([step, 0, 0]); return done();
    case 'ArrowUp': editor.nudge([0, step, 0]); return done();
    case 'ArrowDown': editor.nudge([0, -step, 0]); return done();
    case 'PageUp': editor.nudge([0, 0, step]); return done();
    case 'PageDown': editor.nudge([0, 0, -step]); return done();
  }
  switch (key) {
    case 'm': setTool('move'); return done();
    case 'r': setTool('rotate'); return done();
    case 's': setTool('size'); return done();
    case 'l': setTool('measure'); return done();
    case 'd': did('drop', editor.drop); return done();
    case 'f': viewport.value?.fit(editor.selection); return done();
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', onResize);
  onResize();
  if (!(await kernelReady)) return;
  void account.refresh();
  restore();
  // A course of the school to play, at an instant when the link gives one.
  const linked = typeof route.query.course === 'string' ? route.query.course : '';
  const wanted = typeof route.query.model === 'string' ? route.query.model : '';
  await nextTick();
  // The language just changed: back to the course that was open, where it was.
  if (!wanted && await course.reopenCourse()) return;
  if (linked) {
    const startAt = Number(route.query.t);
    await course.openPublishedCourse(linked, Number.isFinite(startAt) && startAt > 0 ? startAt : undefined);
    return;
  }
  if (typeof route.query.live === 'string' && route.query.live) {
    await openLive(route.query.live);
    return;
  }
  course.live.kept.offer();
  if (typeof route.query.record === 'string' && route.query.record) showCourses.value = true;
  if (route.query.teach) openTeaching();
  if (wanted && await openFromAccount(wanted)) {
    await course.reopenCourse();
    return;
  }
  await startFromCircuit();
  nextTick(() => viewport.value?.fit());
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  window.removeEventListener('resize', onResize);
  window.removeEventListener('pointermove', onPlacingMove);
  if (keepTimer) clearTimeout(keepTimer);
});
</script>
