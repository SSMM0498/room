import { MAX_GUEST_BYTES, VOICE_BYTES } from '../../../../app/lib/arduino/live/protocol';
import type { LiveRoom, LiveConnection } from '../../../utils/live-room';

/** What may wait to be sent to one person. Beyond, their network cannot follow: they connect again and get the current state. */
const MAX_BUFFERED = 4_000_000;

/** The last text sent, as bytes: what goes to everyone is then held once in memory, not once per person. */
let encoded: { text: string; bytes: Buffer } | null = null;
function toBytes(text: string): Buffer {
  if (encoded?.text !== text) encoded = { text, bytes: Buffer.from(text) };
  return encoded.bytes;
}

interface Seat { room: LiveRoom; connection: LiveConnection }
const seats = new Map<string, Promise<Seat | null>>();

/** The WebSocket of a live (app/lib/arduino/live/protocol.ts). Anyone may watch; the room decides on the rest. */
export default defineWebSocketHandler({
  async open(peer) {
    const url = new URL(peer.request?.url ?? '', 'http://localhost');
    const id = url.pathname.split('/').at(-2) ?? '';
    const taken = (async (): Promise<Seat | null> => {
      const ticket = url.searchParams.get('ticket');
      const user = ticket ? await userOfTicket(id, ticket) : await userOfCookies(peer.request?.headers.get('cookie') ?? null);
      const room = getLive(id);
      if (!room) {
        peer.send(JSON.stringify({ m: 'end', reason: 'finished' }));
        peer.close();
        return null;
      }
      const connection: LiveConnection = {
        user: user ? toPublicUser(user) : null,
        send: (data) => {
          if ((peer.websocket.bufferedAmount ?? 0) > MAX_BUFFERED) peer.terminate();
          // `binary` is not in the adapter's types, but it hands every option to the socket.
          else if (typeof data === 'string') peer.send(toBytes(data), { binary: false } as object);
          else peer.send(data);
        },
        close: () => peer.close(),
      };
      room.join(connection, url.searchParams.get('host') === '1');
      return { room, connection };
    })();
    seats.set(peer.id, taken);
    await taken;
  },

  async message(peer, message) {
    const seat = await seats.get(peer.id);
    if (!seat) return;
    // Text and binary arrive the same way here. A voice packet has a fixed size and a zero as its fourth byte, which JSON never has.
    const bytes = message.uint8Array();
    if (bytes.byteLength > MAX_GUEST_BYTES && !seat.room.isHost(seat.connection)) return peer.terminate();
    const isVoice = bytes.byteLength === VOICE_BYTES && bytes[3] === 0;
    seat.room.receive(seat.connection, isVoice ? bytes : message.text());
  },

  async close(peer) {
    const seat = await seats.get(peer.id);
    seats.delete(peer.id);
    seat?.room.leave(seat.connection);
  },

  error(peer) {
    peer.terminate();
  },
});
