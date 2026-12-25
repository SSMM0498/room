import { MAX_HOST_BYTES } from '../../app/lib/arduino/live/protocol';

/** A WebSocket message larger than an instructor may send closes the connection before it is held in memory. */
export default defineNitroPlugin((nitro) => {
  const options = nitro.h3App.options as { websocket?: object };
  options.websocket = { ...options.websocket, serverOptions: { maxPayload: MAX_HOST_BYTES } };
});
