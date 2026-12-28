import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Slide } from '~/lib/slides/format';

/** Who may do what with the slide on show: its author, one who watches, one who has taken control. */
const slide: Slide = { id: 's12345', title: 'Ohm', html: '<section><input type="range" name="R" min="1" max="9" value="5"></section>', css: '' };

let useSlideShow: typeof import('~/composables/useSlideShow').useSlideShow;
beforeAll(async () => {
  for (const [name, value] of Object.entries({ computed, ref, shallowRef, watch })) vi.stubGlobal(name, value);
  ({ useSlideShow } = await import('~/composables/useSlideShow'));
});

function open(large = true, bench = false) {
  const mode = ref<'edit' | 'recording' | 'watch' | 'try'>('watch');
  const desk = reactive({ slide: { id: slide.id, step: 0, large } as { id: string; step: number; large: boolean } | null, slideVars: { R: 5 } as Record<string, number> });
  const show = useSlideShow({ desk, deck: { slides: ref([]) } as never, mode: () => mode.value, courseSlides: () => ({ [slide.id]: slide }), benchNeeded: () => bench });
  return { mode, desk, show };
}

describe('the slide on show', () => {
  it('does not let the settings move while the course is watched', async () => {
    const { desk, show } = open();
    show.set({ R: 9 });
    await nextTick();
    expect(show.vars.value).toEqual({ R: 5 });
    expect(desk.slideVars).toEqual({ R: 5 });
  });

  it('lets them move once control is taken, on the slide as it was shown', () => {
    const { mode, desk, show } = open();
    mode.value = 'try';
    expect(desk.slide?.large).toBe(true);
    show.set({ R: 9 });
    expect(show.vars.value).toEqual({ R: 9 });
  });

  it('lets its size change only once control is taken', () => {
    const { mode, desk, show } = open();
    show.setLarge(false);
    expect(desk.slide?.large).toBe(true);
    mode.value = 'try';
    show.setLarge(false);
    expect(desk.slide?.large).toBe(false);
  });

  it('leaves the workbench free for an exercise on the circuit', () => {
    const { mode, desk } = open(true, true);
    mode.value = 'try';
    expect(desk.slide?.large).toBe(false);
  });
});
