/**
 * Where the attempts stand on the line of a course, in pixels: several can be made
 * at one instant, or close to a checkpoint. Each mark goes to the nearest free place
 * instead of covering another one.
 */
export function placeMarks(wanted: number[], taken: number[], width: number, gap: number): number[] {
  const used = [...taken];
  return wanted.map((x) => {
    const free = (at: number) => at >= 0 && at <= width && used.every(other => Math.abs(other - at) >= gap - 0.01);
    const places = [x, ...used.flatMap(other => [other + gap, other - gap])].filter(free);
    // At the same distance, after rather than before.
    const place = places.sort((a, b) => Math.abs(a - x) - Math.abs(b - x) || b - a)[0] ?? x;
    used.push(place);
    return place;
  });
}
