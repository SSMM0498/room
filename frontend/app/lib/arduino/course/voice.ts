import type { VoicePiece } from './types';
import type { VoiceDownload } from './voice-download';

interface Track {
  piece: VoicePiece;
  audio: HTMLAudioElement;
  url: string;
  /** Bytes of the piece this element was given: fewer than its length while the voice is arriving. */
  bytes: number;
}

/**
 * The voice of a course. The file is usually one recording; after a chapter was
 * recorded again it holds several, each heard at its own time. It may still be
 * on its way: an element then plays what had arrived, and is given more when it
 * needs it.
 *
 * Positions are those of the course, in milliseconds.
 */
export class CourseVoice {
  private readonly tracks: Track[];
  private current: Track | null = null;

  constructor(private readonly file: Blob | VoiceDownload, pieces: VoicePiece[]) {
    this.tracks = pieces.map((piece) => {
      const track: Track = { piece, audio: new Audio(), url: '', bytes: 0 };
      if (file instanceof Blob) this.fill(track);
      return track;
    });
  }

  /** False while what is said at this instant is still on its way. */
  ready(at: number): boolean {
    const piece = this.trackAt(at)?.piece;
    if (!piece || this.file instanceof Blob) return true;
    return this.file.ready(piece.o, piece.l, piece.from + at - piece.at, piece.from + piece.d);
  }

  /** Plays from this instant of the course, or stays silent when nothing was said there. */
  play(at: number, rate: number): void {
    const track = this.trackAt(at);
    if (this.current && this.current !== track) this.current.audio.pause();
    this.current = track;
    if (!track) return;
    this.fill(track);
    if (track.bytes === 0) return;
    const { audio, piece } = track;
    const wanted = piece.from + at - piece.at;
    audio.playbackRate = rate;
    if (Math.abs(audio.currentTime * 1000 - wanted) > 80) audio.currentTime = wanted / 1000;
    if (audio.ended) return;
    void audio.play().catch(() => {
      // The browser refused to start the sound (no gesture yet): the course plays on without it.
    });
  }

  /** To call on every frame while the course plays: goes from one piece to the next, and on to what arrived since. */
  follow(at: number, rate: number): void {
    const track = this.trackAt(at);
    if (track !== this.current || (track?.audio.ended && this.arrived(track) > track.bytes)) this.play(at, rate);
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
    if (!(this.file instanceof Blob)) this.file.stop();
    for (const track of this.tracks) if (track.url) URL.revokeObjectURL(track.url);
  }

  private arrived({ piece }: Track): number {
    return this.file instanceof Blob ? Math.max(0, Math.min(piece.l, this.file.size - piece.o)) : this.file.arrived(piece.o, piece.l);
  }

  /** Gives the element all that has arrived of its piece. */
  private fill(track: Track): void {
    const bytes = this.arrived(track);
    if (bytes <= track.bytes) return;
    const { piece } = track;
    const sound = this.file instanceof Blob ? this.file.slice(piece.o, piece.o + piece.l, this.file.type) : this.file.slice(piece.o, piece.l);
    const before = track.url;
    track.bytes = bytes;
    track.url = URL.createObjectURL(sound);
    // The same element: some browsers only let the one started by a click play.
    track.audio.preload = 'auto';
    track.audio.src = track.url;
    if (before) URL.revokeObjectURL(before);
    if (piece.from > 0) track.audio.currentTime = piece.from / 1000;
  }

  private trackAt(at: number): Track | null {
    return this.tracks.find(({ piece }) => at >= piece.at && at < piece.at + piece.d) ?? null;
  }
}
