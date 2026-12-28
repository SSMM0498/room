import type { Slide } from '~/lib/slides/format';
import { MAX_SLIDES } from '~/lib/slides/format';
import type { ImportNotice } from '~/lib/slides/import';
import { readDeck, writeDeck } from '~/lib/slides/deck';

/** An image heavier than this is made lighter: it is drawn on 1280 pixels at most. */
const LIGHT_IMAGE_CHARS = 250_000;
const IMAGE_WIDTH = 1280;

const readAs = (file: File, how: 'readAsText' | 'readAsDataURL') => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader[how](file);
});

async function readImage(file: File): Promise<string> {
  const data = await readAs(file, 'readAsDataURL');
  if (data.length < LIGHT_IMAGE_CHARS || file.type === 'image/svg+xml') return data;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_WIDTH / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const lighter = canvas.toDataURL('image/webp', 0.82);
    return lighter.length < data.length ? lighter : data;
  } catch {
    return data;
  }
}

/** The slides an author prepared: imported from HTML files, kept in this browser. */
export function useSlideDeck() {
  const slides = shallowRef<Slide[]>([]);
  const loaded = readDeck().then((kept) => {
    // What was imported before the list was read stays.
    slides.value = [...kept, ...slides.value.filter(slide => !kept.some(known => known.id === slide.id))];
  }).catch(error => console.error('[Slides] Could not read the slides', error));

  /** Resolves to false when the browser refused to keep them. */
  async function change(next: Slide[]): Promise<boolean> {
    slides.value = next;
    try {
      await loaded;
      await writeDeck(slides.value);
      return true;
    } catch (error) {
      console.error('[Slides] Could not keep the slides', error);
      return false;
    }
  }

  /** Adds those that are not there yet, up to what a course can hold. */
  async function bring(added: Slide[]): Promise<{ left: number; kept: boolean }> {
    await loaded;
    const fresh = added.filter((slide, index) => added.findIndex(other => other.id === slide.id) === index && !slides.value.some(known => known.id === slide.id));
    const room = Math.max(0, MAX_SLIDES - slides.value.length);
    const kept = fresh.length === 0 || await change([...slides.value, ...fresh.slice(0, room)]);
    return { left: Math.max(0, fresh.length - room), kept };
  }

  async function importFiles(files: File[]): Promise<{ added: Slide[]; notices: ImportNotice[]; left: number; kept: boolean }> {
    const byName = (a: File, b: File) => a.name.localeCompare(b.name, undefined, { numeric: true });
    const pages = files.filter(file => /\.html?$/i.test(file.name) || file.type === 'text/html').sort(byName);
    const pictures = files.filter(file => file.type.startsWith('image/'));
    const images = new Map(await Promise.all(pictures.map(async file => [file.name.toLowerCase(), await readImage(file)] as const)));
    const { importPages } = await import('~/lib/slides/import');
    const { slides: added, notices } = importPages(await Promise.all(pages.map(async file => ({ name: file.name, text: await readAs(file, 'readAsText') }))), images);
    return { added, notices, ...await bring(added) };
  }

  const remove = (id: string) => change(slides.value.filter(slide => slide.id !== id));
  const clear = () => change([]);

  function move(id: string, by: 1 | -1) {
    const from = slides.value.findIndex(slide => slide.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= slides.value.length) return;
    const next = slides.value.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    void change(next);
  }

  /** The slides as one HTML page, which `importFiles` takes back. */
  async function exportPage(title: string) {
    const { slidesToPage } = await import('~/lib/slides/import');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([slidesToPage(slides.value, title)], { type: 'text/html' }));
    link.download = 'slides.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }

  return { slides, bring, importFiles, remove, clear, move, exportPage };
}

export type SlideDeck = ReturnType<typeof useSlideDeck>;
