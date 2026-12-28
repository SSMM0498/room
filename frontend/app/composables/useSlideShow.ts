import type { SlideScope } from '~/lib/slides/expression';
import { type ShownSlide, type Slide, stepCount } from '~/lib/slides/format';
import type { SlideDeck } from './useSlideDeck';

/** What is on screen of the slides, in the `desk` of the workshop: a course records it, and its replay shows it. */
interface SlideDesk { slide: ShownSlide | null; slideVars: SlideScope }

/**
 * The slide shown in the workshop. Its author chooses it, goes through its
 * steps and moves its settings; those who watch see the same. Like the circuit
 * and the program, it is theirs only once they have taken control.
 */
export function useSlideShow(page: {
  desk: SlideDesk;
  deck: SlideDeck;
  mode: () => 'edit' | 'recording' | 'watch' | 'try';
  /** The slides of the course on screen. */
  courseSlides: () => Record<string, Slide>;
  /** Control is taken for an exercise on the workbench, which the slide must leave free. */
  benchNeeded: () => boolean;
}) {
  const { desk, deck } = page;
  const watching = () => page.mode() === 'watch';

  const slide = computed<Slide | null>(() => {
    const id = desk.slide?.id;
    if (!id) return null;
    return page.courseSlides()[id] ?? deck.slides.value.find(known => known.id === id) ?? null;
  });
  const steps = computed(() => (slide.value ? stepCount(slide.value) : 0));

  // Taking control: the slide stays as it was shown, to be tried, unless the workbench is what they need.
  watch(page.mode, (mode) => {
    if (mode === 'try' && desk.slide?.large && page.benchNeeded()) desk.slide = { ...desk.slide, large: false };
  }, { flush: 'sync' });

  const vars = computed(() => desk.slideVars);
  const large = computed(() => desk.slide?.large ?? false);

  function set(next: SlideScope) {
    if (!watching()) desk.slideVars = next;
  }

  function setLarge(next: boolean) {
    if (!watching() && desk.slide) desk.slide = { ...desk.slide, large: next };
  }

  function open(id: string, step = 0) {
    if (watching()) return;
    if (desk.slide?.id !== id) desk.slideVars = {};
    desk.slide = { id, step, large: desk.slide?.large ?? true };
  }

  function close() {
    if (watching()) return;
    desk.slide = null;
    desk.slideVars = {};
  }

  /** The place of the slide in the list of its author; -1 when it is not there. */
  const place = computed(() => deck.slides.value.findIndex(known => known.id === desk.slide?.id));

  /** A step further, then the next slide. */
  function go(by: 1 | -1) {
    if (watching() || !desk.slide) return;
    const step = desk.slide.step + by;
    if (step >= 0 && step <= steps.value) {
      desk.slide = { ...desk.slide, step };
      return;
    }
    const other = place.value < 0 ? undefined : deck.slides.value[place.value + by];
    if (other) open(other.id, by > 0 ? 0 : stepCount(other));
  }
  const canGo = (by: 1 | -1) => !!desk.slide && ((by > 0 ? desk.slide.step < steps.value : desk.slide.step > 0) || (place.value >= 0 && !!deck.slides.value[place.value + by]));

  /** The keys of a presenter's remote, and the arrows when the slide covers the workbench. Returns true when the key was for the slide. */
  function key(name: string): boolean {
    if (!desk.slide || watching() || page.mode() === 'try') return false;
    const by = name === 'PageDown' || (large.value && name === 'ArrowRight') ? 1 : name === 'PageUp' || (large.value && name === 'ArrowLeft') ? -1 : 0;
    if (by === 0) return false;
    go(by);
    return true;
  }

  return { slide, steps, vars, large, place, set, setLarge, open, close, go, canGo, key };
}
