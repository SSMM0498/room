import type { VoicePiece } from './types';

/**
 * The voice of a course. The file is usually one recording; after a chapter was
 * recorded again it holds several, each heard at its own time.
 *
 * Positions are those of the course, in milliseconds.
 */
export class CourseVoice {
  private readonly tracks: Array<{ piece: VoicePiece; audio: HTMLAudioElement; url: string }>;
  private current: { piece: VoicePiece; audio: HTMLAudioElement } | null = null;

  constructor(file: Blob, pieces: VoicePiece[]) {
    this.tracks = pieces.map((piece) => {
      const url = URL.createObjectURL(file.slice(piece.o, piece.o + piece.l, file.type));
      const audio = new Audio(url);
      audio.preload = 'auto';
      if (piece.from > 0) audio.currentTime = piece.from / 1000;
      return { piece, audio, url };
    });
  }

  /** Plays from this instant of the course, or stays silent when nothing was said there. */
  play(at: number, rate: number): void {
    const track = this.trackAt(at);
    if (this.current && this.current !== track) this.current.audio.pause();
    this.current = track;
    if (!track) return;
    const { audio, piece } = track;
    const wanted = piece.from + at - piece.at;
    audio.playbackRate = rate;
    if (Math.abs(audio.currentTime * 1000 - wanted) > 80) audio.currentTime = wanted / 1000;
    if (audio.ended) return;
    void audio.play().catch(() => {
      // The browser refused to start the sound (no gesture yet): the course plays on without it.
    });
  }

  /** To call on every frame while the course plays: goes from one piece to the next. */
  follow(at: number, rate: number): void {
    if (this.trackAt(at) !== this.current) this.play(at, rate);
  }

  pause(): void {
    this.current?.audio.pause();
  }

  /** Where the voice is, or null when there is none to follow. */
  position(): number | null {
    if (!this.current) return null;
    const { audio, piece } = this.current;
    if (audio.paused || audio.ended || audio.readyState < 2) return null;
    const at = audio.currentTime * 1000 - piece.from + piece.at;
    return at < piece.at + piece.d ? at : null;
  }

  dispose(): void {
    this.pause();
    this.current = null;
    for (const track of this.tracks) URL.revokeObjectURL(track.url);
  }

  private trackAt(at: number) {
    return this.tracks.find(({ piece }) => at >= piece.at && at < piece.at + piece.d) ?? null;
  }
}
