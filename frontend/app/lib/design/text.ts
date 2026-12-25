import type { DesignItem, SketchPoint } from '../../types/design';
import font from './font/jetbrains-mono-extrabold.json';
import { flatBox, flatten, type Flat } from './outline';

/**
 * Text in relief or engraved. The outlines of the letters are those of JetBrains
 * Mono ExtraBold (font/OFL.txt): strokes thick enough for a printer, and letters
 * all as wide as one another.
 */

const GLYPHS = font.glyphs as Record<string, number[][]>;

/** The glyph of a character: its own, the one of the letter without its accent, or a question mark. */
const glyphOf = (letter: string): number[][] => GLYPHS[letter] ?? GLYPHS[letter.normalize('NFD')[0] ?? ''] ?? GLYPHS['?']!;

/** The outlines of a line of text, in shares of the height of the font: solid ones turn left, those that dig turn right. */
export function textOutlines(text: string): Flat[][] {
  const lines: Flat[][] = [];
  [...text.normalize('NFC')].forEach((letter, index) => {
    for (const contour of glyphOf(letter)) {
      const points: SketchPoint[] = [];
      for (let i = 0; i < contour.length; i += 3) {
        const [x, y] = [(contour[i]! + index * font.advance) / font.unitsPerEm, contour[i + 1]! / font.unitsPerEm];
        points.push(contour[i + 2] ? [x, y, 1] : [x, y]);
      }
      lines.push(flatten(points, 6));
    }
  });
  return lines;
}

/** Writes something else in a text object: its letters keep the size they have. */
export function setText(item: DesignItem, text: string): void {
  const before = flatBox(textOutlines(item.props?.text ?? ''));
  const after = flatBox(textOutlines(text));
  if (!before || !after) return;
  for (const axis of [0, 1] as const) item.size[axis] *= (after.max[axis] - after.min[axis]) / (before.max[axis] - before.min[axis]);
  item.props = { ...item.props, text };
}
