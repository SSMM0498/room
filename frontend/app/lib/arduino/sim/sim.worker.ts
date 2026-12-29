/// <reference lib="webworker" />
import type { SimEvent, SimRequest } from './protocol';
import { RealtimeRunner } from './runner';

// The simulation runs here, off the page's main thread: the processor and the
// components never compete with the display.
const post = (event: SimEvent, transfer: Transferable[] = []) => {
  (self as DedicatedWorkerGlobalScope).postMessage(event, transfer);
};

const runner = new RealtimeRunner({
  onSnapshot: snapshot => post({ type: 'snapshot', snapshot }),
  onSerial: bytes => post({ type: 'serial', bytes }, [bytes.buffer]),
  onAction: entry => post({ type: 'action', entry }),
  onError: message => post({ type: 'error', message }),
  onStarted: eeprom => post({ type: 'started', eeprom }),
  onReset: () => post({ type: 'reset' }),
});

self.onmessage = (message: MessageEvent<SimRequest>) => {
  const request = message.data;
  switch (request.type) {
    case 'start':
      runner.start({ montage: request.montage, hex: request.hex, locale: request.locale, script: request.script, debug: request.debug });
      break;
    case 'target':
      runner.setTarget(request.epoch, request.cycles, request.gestures);
      break;
    case 'live':
      runner.goLive(request.trace);
      break;
    case 'step':
      runner.step(request.command);
      break;
    case 'stop':
      runner.stop();
      break;
    case 'reset':
      runner.reset();
      break;
    case 'pause':
      runner.pause(request.reason);
      break;
    case 'resume':
      runner.resume();
      break;
    case 'clear-eeprom':
      runner.clearEeprom();
      break;
    case 'interaction':
      runner.markInteraction();
      break;
    case 'button':
      runner.setButtonPressed(request.partId, request.pressed);
      break;
    case 'sensor':
      runner.updateSensor(request.partId, request.patch);
      break;
    case 'serial':
      runner.serialWrite(request.bytes);
      break;
  }
};
