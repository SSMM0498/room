/** The pointers of those who take part in a live. The instructor's stays blue. Also in CodeEditor.vue, for the carets. */
export const PEER_COLOURS = ['#c2410c', '#047857', '#be185d', '#7e22ce', '#a16207', '#0e7490'] as const;

export const peerColourIndex = (n: number): number => Math.max(0, n - 1) % PEER_COLOURS.length;
export const peerColour = (n: number): string => PEER_COLOURS[peerColourIndex(n)]!;
