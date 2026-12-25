<script setup lang="ts">
/**
 * Playground — the same board as a model catalog.
 *
 * The third filling of the shell, after the shop and the news site. What changed
 * is only the items, the definition and the card markup; the rail, the expansion
 * and the filter bar are the same components.
 *
 * The data is a snapshot of Anthropic's published model line as of 2026-10-06.
 * A real catalog would read it from the Models API (`GET /v1/models`) rather than
 * hold it in the page — prices and capabilities move.
 */
import type { BoardDefinition, BoardItem } from '#board/types'

definePageMeta({ layout: false })

interface Model extends BoardItem {
  /** Display name, e.g. "Claude Opus 5.5". */
  name: string
  /** The exact string an API request carries. */
  modelId: string
  family: 'Fable' | 'Opus' | 'Sonnet' | 'Haiku'
  /** Context window in tokens. */
  context: number
  /** Dollars per million tokens. */
  inputPrice: number
  outputPrice: number
  /**
   * How thinking is configured: `always` cannot be turned off at all,
   * `switchable` accepts a disabled mode, `budget` still takes `budget_tokens`.
   */
  thinking: 'always' | 'switchable' | 'budget'
  access: 'general' | 'restricted'
  /** Rank in its family, newest first — drives the "Current" column and the sort. */
  generation: number
  note: string
}

const MB = 1_000_000

const MODELS: Model[] = [
  { id: 'fable-5-1', name: 'Claude Fable 5.1', modelId: 'claude-fable-5-1', family: 'Fable', context: MB, inputPrice: 10, outputPrice: 50, thinking: 'always', access: 'general', generation: 1, note: 'Most capable widely released model. Thinking is always on — sending any explicit <code>thinking</code> config returns a 400. Raw chain of thought is never returned. Requires 30-day data retention.' },
  { id: 'mythos-5-1', name: 'Claude Mythos 5.1', modelId: 'claude-mythos-5-1', family: 'Fable', context: MB, inputPrice: 10, outputPrice: 50, thinking: 'always', access: 'restricted', generation: 2, note: 'Project Glasswing only — same capabilities, pricing and API surface as Fable 5.1. Does not run the preserved-thinking history check.' },
  { id: 'fable-5', name: 'Claude Fable 5', modelId: 'claude-fable-5', family: 'Fable', context: MB, inputPrice: 10, outputPrice: 50, thinking: 'always', access: 'general', generation: 3, note: 'Predecessor to Fable 5.1 in the same tier, at the same per-token price. Still served.' },

  { id: 'opus-5-5', name: 'Claude Opus 5.5', modelId: 'claude-opus-5-5', family: 'Opus', context: MB, inputPrice: 4, outputPrice: 20, thinking: 'always', access: 'general', generation: 1, note: 'The current Opus and the default model. Thinking cannot be disabled at any effort level; <b>effort defaults to <code>medium</code></b>, one level below Opus 5 — set it explicitly. Forced <code>tool_choice</code> returns a 400. Fast mode is $8 / $40.' },
  { id: 'opus-5', name: 'Claude Opus 5', modelId: 'claude-opus-5', family: 'Opus', context: MB, inputPrice: 5, outputPrice: 25, thinking: 'switchable', access: 'general', generation: 2, note: 'Thinking can be disabled, but only at effort <code>high</code> or below. Fast mode is $10 / $50.' },
  { id: 'opus-4-8', name: 'Claude Opus 4.8', modelId: 'claude-opus-4-8', family: 'Opus', context: MB, inputPrice: 5, outputPrice: 25, thinking: 'switchable', access: 'general', generation: 3, note: 'Omitting <code>thinking</code> runs <em>without</em> it — set <code>{ type: "adaptive" }</code> explicitly. Supports fast mode.' },
  { id: 'opus-4-7', name: 'Claude Opus 4.7', modelId: 'claude-opus-4-7', family: 'Opus', context: MB, inputPrice: 5, outputPrice: 25, thinking: 'switchable', access: 'general', generation: 4, note: 'Introduced the <code>xhigh</code> effort level and the current tokenizer. Fast mode has been removed — <code>speed: "fast"</code> errors here.' },
  { id: 'opus-4-6', name: 'Claude Opus 4.6', modelId: 'claude-opus-4-6', family: 'Opus', context: MB, inputPrice: 5, outputPrice: 25, thinking: 'budget', access: 'general', generation: 5, note: 'One of the last two models where <code>budget_tokens</code> still works, as a transitional escape hatch. Effort tops out at <code>max</code> — no <code>xhigh</code>.' },

  { id: 'sonnet-5-5', name: 'Claude Sonnet 5.5', modelId: 'claude-sonnet-5-5', family: 'Sonnet', context: MB, inputPrice: 2, outputPrice: 10, thinking: 'always', access: 'general', generation: 1, note: 'The current Sonnet. <code>thinking: { type: "disabled" }</code> is a 400 — send <code>{ type: "between_tools" }</code> instead, at effort <code>high</code> or below. Effort defaults to <code>high</code> but the levels are recalibrated: re-run your sweep.' },
  { id: 'sonnet-5', name: 'Claude Sonnet 5', modelId: 'claude-sonnet-5', family: 'Sonnet', context: MB, inputPrice: 2, outputPrice: 10, thinking: 'switchable', access: 'general', generation: 2, note: 'Adaptive is the only on-mode; <code>disabled</code> is accepted. The one current model with no mid-conversation system messages.' },
  { id: 'sonnet-4-6', name: 'Claude Sonnet 4.6', modelId: 'claude-sonnet-4-6', family: 'Sonnet', context: MB, inputPrice: 3, outputPrice: 15, thinking: 'budget', access: 'general', generation: 3, note: 'Pricier than the two Sonnets that followed it. Still accepts <code>budget_tokens</code> as a transitional escape hatch.' },

  { id: 'haiku-5-5', name: 'Claude Haiku 5.5', modelId: 'claude-haiku-5-5', family: 'Haiku', context: MB, inputPrice: 0.1, outputPrice: 0.5, thinking: 'always', access: 'general', generation: 1, note: 'The cheapest current model by a wide margin. The listed prices hold for prompts up to 100K tokens — $0.50 / $2.50 beyond. Effort defaults to <code>medium</code>. Refusals have no server-side fallback.' },
  { id: 'haiku-4-5', name: 'Claude Haiku 4.5', modelId: 'claude-haiku-4-5', family: 'Haiku', context: 200_000, inputPrice: 1, outputPrice: 5, thinking: 'budget', access: 'general', generation: 2, note: 'The only current model with a 200K context rather than 1M, and the only one that still <em>requires</em> <code>budget_tokens</code> for thinking. <code>effort</code> errors here.' },
]

/** "1M" / "200K", the way a spec sheet writes a context window. */
const formatContext = (tokens: number) =>
  tokens >= MB ? `${tokens / MB}M` : `${tokens / 1000}K`

const formatPrice = (dollars: number) =>
  dollars < 1 ? `$${dollars.toFixed(2)}` : `$${dollars}`

const THINKING_LABEL: Record<Model['thinking'], string> = {
  always: 'Always on',
  switchable: 'Can be disabled',
  budget: 'budget_tokens',
}

const modelBoard: BoardDefinition<Model> = {
  columnPrefix: '',
  filtersLabel: 'Filters',
  searchLabel: 'Search models…',
  emptyLabel: 'No model matches your filters.',
  allLabel: 'Compare',

  // A query has to match every term; where it matched decides the ranking, so
  // typing an exact model id beats a word buried in a caveat.
  searchFields: [
    { weight: 8, text: model => model.name },
    { weight: 6, text: model => model.modelId },
    { weight: 4, text: model => model.family },
    { weight: 1, text: model => model.note, html: true },
  ],

  facets: [
    {
      key: 'price',
      label: 'Input price / MTok',
      options: [
        { value: 'all', label: 'Any' },
        { value: 'under1', label: '< $1' },
        { value: 'under5', label: '< $5' },
        { value: 'under10', label: '< $10' },
      ],
      matches: (model, value) =>
        model.inputPrice < { under1: 1, under5: 5, under10: 10 }[value]!,
    },
    {
      key: 'context',
      label: 'Context',
      options: [
        { value: 'all', label: 'Any' },
        { value: 'million', label: '1M' },
        { value: 'smaller', label: '< 1M' },
      ],
      matches: (model, value) =>
        value === 'million' ? model.context >= MB : model.context < MB,
    },
    {
      key: 'thinking',
      label: 'Thinking',
      options: [
        { value: 'all', label: 'Any' },
        { value: 'always', label: 'Always on' },
        { value: 'switchable', label: 'Switchable' },
        { value: 'budget', label: 'budget_tokens' },
      ],
      matches: (model, value) => model.thinking === value,
    },
    {
      key: 'access',
      label: 'Access',
      options: [
        { value: 'all', label: 'Any' },
        { value: 'general', label: 'Generally available' },
        { value: 'restricted', label: 'Restricted' },
      ],
      matches: (model, value) => model.access === value,
    },
  ],

  sorts: [
    { value: 'relevance', label: 'Relevance' },
    { value: 'cheapest', label: 'Cheapest input', compare: (a, b) => a.inputPrice - b.inputPrice },
    { value: 'output', label: 'Cheapest output', compare: (a, b) => a.outputPrice - b.outputPrice },
    { value: 'newest', label: 'Newest first', compare: (a, b) => a.generation - b.generation },
  ],

  tieBreak: (a, b) => a.generation - b.generation,
}

const board = useBoard<Model>({ definition: modelBoard })
// Destructured so the template reads an unwrapped, correctly-typed `BoardColumn<Model>[]`.
const { visibleColumns } = board

const FAMILY_ORDER = ['Opus', 'Sonnet', 'Haiku', 'Fable']

board.columns.value = [
  // An editorial column: what you should actually reach for today, one per family.
  boardColumn('current', MODELS.filter(model => model.generation === 1), {
    title: 'Current',
  }),
  ...boardColumnsFrom(MODELS, {
    groupsOf: model => ({ key: model.family.toLowerCase(), title: model.family }),
    order: FAMILY_ORDER.map(family => family.toLowerCase()),
  }),
]
</script>

<template>
  <div class="models">
    <header class="models__header">
      <strong class="models__wordmark">models</strong>
      <board-toolbar />
    </header>

    <board-root height="calc(100dvh - 60px)" pinned-width="19rem" column-width="25rem">
      <board-pinned>
        <div class="models__intro">
          <h1>Claude model line</h1>
          <p>
            {{ MODELS.length }} models across {{ FAMILY_ORDER.length }} families.
            Pick a card to open its spec sheet — the column widens and the rest
            step back.
          </p>
          <p class="models__caveat">
            Snapshot of 2026-10-06. A live catalog would read this from
            <code>GET /v1/models</code>.
          </p>
        </div>
      </board-pinned>

      <board-column v-for="column in visibleColumns" :key="column.key" :column="column">
        <board-card
          v-for="model in column.items"
          :key="model.id"
          :item="model"
          media-height="150px"
          expanded-media-height="200px"
        >
          <template #media>
            <div class="models__plate" :data-family="model.family">
              <code>{{ model.modelId }}</code>
              <span v-if="model.access === 'restricted'" class="models__badge">restricted</span>
            </div>
          </template>

          <template #collapsed>
            <h3 class="models__name">
              {{ model.name }}
            </h3>
            <p class="models__figures">
              {{ formatContext(model.context) }} ctx ·
              {{ formatPrice(model.inputPrice) }} in ·
              {{ formatPrice(model.outputPrice) }} out
            </p>
          </template>

          <template #expanded>
            <h3 class="models__name models__name--big">
              {{ model.name }}
            </h3>
            <dl class="models__spec">
              <div><dt>Model ID</dt><dd><code>{{ model.modelId }}</code></dd></div>
              <div><dt>Context window</dt><dd>{{ formatContext(model.context) }} tokens</dd></div>
              <div><dt>Input</dt><dd>{{ formatPrice(model.inputPrice) }} / MTok</dd></div>
              <div><dt>Output</dt><dd>{{ formatPrice(model.outputPrice) }} / MTok</dd></div>
              <div><dt>Thinking</dt><dd>{{ THINKING_LABEL[model.thinking] }}</dd></div>
              <div><dt>Access</dt><dd>{{ model.access === 'general' ? 'Generally available' : 'Restricted program' }}</dd></div>
            </dl>
            <!-- The caveat is rich text, which is why the search field strips its markup. -->
            <p class="models__note" v-html="model.note" />
          </template>
        </board-card>
      </board-column>
    </board-root>
  </div>
</template>

<style scoped lang="css">
.models__header {
  display: flex;
  height: 60px;
  align-items: center;
  gap: 1rem;
  padding-inline: 1rem;
  border-bottom: 1px solid var(--board-border, #e5e7eb);
}

.models__wordmark {
  font-size: 1.5rem;
  letter-spacing: -0.02em;
}

.models__intro {
  padding: 1.5rem;
}

.models__intro h1 {
  margin-bottom: 0.75rem;
  font-size: 1.5rem;
  font-weight: 600;
}

.models__intro p {
  margin-bottom: 0.75rem;
  font-size: 0.875rem;
  color: var(--board-muted, #6b7280);
}

.models__caveat {
  font-size: 0.8125rem;
}

/* Placeholder art, themed off the board's own tokens rather than utilities. */
.models__plate {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  width: 100%;
  height: 100%;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 1rem;
  color: var(--board-accent, #4767ff);
  background: color-mix(in oklch, var(--board-accent, #4767ff) 10%, var(--board-surface, #ffffff));
}

.models__plate[data-family="Haiku"] {
  --board-accent: #0ea5e9;
}

.models__plate[data-family="Sonnet"] {
  --board-accent: #10b981;
}

.models__plate[data-family="Fable"] {
  --board-accent: #f59e0b;
}

.models__badge {
  padding: 0.0625rem 0.375rem;
  border-radius: 9999px;
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--board-surface, #ffffff);
  background: var(--board-accent, #4767ff);
}

.models__name {
  font-size: 1.375rem;
  font-weight: 500;
}

.models__name--big {
  margin-bottom: 1rem;
  font-size: 2rem;
}

.models__figures {
  color: var(--board-muted, #6b7280);
}

.models__spec {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 0.75rem 2rem;
  margin-bottom: 1.25rem;
}

.models__spec dt {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--board-muted, #6b7280);
}

.models__spec dd {
  margin: 0;
  font-size: 1.0625rem;
}

.models__note {
  max-width: 60ch;
  line-height: 1.6;
}

.models__note :deep(code),
.models__spec :deep(code),
.models__plate code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.9em;
}
</style>
