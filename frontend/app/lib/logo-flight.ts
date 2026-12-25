/**
 * The pieces of the logo that cross the page when someone signs in or out: its cursor,
 * which opens into the tile of their avatar, then its two "O" and its cursor, which
 * make the face on it (ds/Avatar.vue).
 */
export interface Spot { x: number; y: number; w: number; h: number }

export const spotOf = (el: Element): Spot => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left, y: top, w: width, h: height };
};

/** The two "O" and the cursor of the logo. */
export interface LogoPieces { rings: [Spot, Spot]; stroke: Spot }

/** The stroke of the "_", inside the box of its letter. */
export const strokeOf = (cursor: Element): Spot => {
  const { x, y, w, h } = spotOf(cursor);
  return { x, y: y + h * 0.78, w, h: 3 };
};

/** The ring of an "O", inside the box of its letter. */
export const ringOf = (letter: Element): Spot => {
  const { x, y, w, h } = spotOf(letter);
  return { x: x + 1, y: y + (h - w) / 2 + 2, w: w - 2, h: w - 2 };
};

/** Where the eyes and the mouth of a face are; its drawing is 40 units wide. */
export const partsOf = (face: Spot): { eyes: [Spot, Spot]; mouth: Spot } => {
  const unit = face.w / 40;
  const eye = (x: number): Spot => ({ x: face.x + (x - 7) * unit, y: face.y + 10 * unit, w: 14 * unit, h: 14 * unit });
  return { eyes: [eye(12.5), eye(27.5)], mouth: { x: face.x + 14 * unit, y: face.y + 28 * unit, w: 12 * unit, h: 3 } };
};

async function fly(from: Spot, to: Spot, look: Partial<CSSStyleDeclaration>, edges: [Keyframe, Keyframe], delay = 0) {
  const piece = document.createElement('div');
  piece.dataset.flight = '';
  Object.assign(piece.style, { position: 'fixed', zIndex: '60', pointerEvents: 'none', boxSizing: 'border-box' }, look);
  document.body.append(piece);
  const at = ({ x, y, w, h }: Spot): Keyframe => ({ left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  const middle: Spot = { x: (from.x + to.x) / 2, y: Math.max(from.y, to.y) + 14, w: (from.w + to.w) / 2, h: (from.h + to.h) / 2 };
  try {
    await piece.animate(
      [{ ...at(from), ...edges[0] }, { ...at(middle), offset: 0.5 }, { ...at(to), ...edges[1] }],
      { duration: 750, delay, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'both' },
    ).finished;
  } finally {
    piece.remove();
  }
}

const BLUE = { background: 'var(--ds-primary)' };
const FLAT: Keyframe = { borderRadius: '2px' };

/** The cursor becomes the tile of an avatar, in its colour. */
export const flyCursor = (stroke: Spot, tile: Spot, color: string) =>
  fly(stroke, tile, {}, [{ ...FLAT, background: 'var(--ds-primary)' }, { borderRadius: '32%', background: color }]);

/** The two "O" and the cursor become the face, or the face goes back to them. */
export async function flyFace({ rings, stroke }: LogoPieces, face: Spot, back = false) {
  const { eyes, mouth } = partsOf(face);
  const ring = { border: '3px solid var(--ds-text)', borderRadius: '50%' };
  const go = (logo: Spot, part: Spot, look: Partial<CSSStyleDeclaration>, delay: number) =>
    back ? fly(part, logo, look, [{}, {}], delay) : fly(logo, part, look, [{}, {}], delay);
  await Promise.all([
    go(rings[0], eyes[0], ring, 0),
    go(rings[1], eyes[1], ring, 90),
    go(stroke, mouth, { ...BLUE, borderRadius: '2px' }, 180),
  ]);
}
