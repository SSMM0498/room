/* eslint-disable @typescript-eslint/no-explicit-any -- what the model sends is checked where it is used */

/**
 * Talks to the model, in the format of the Responses API of Grok
 * (https://docs.grok.com), streamed. The demonstration (tutor-demo.ts) answers
 * in the same format, so that everything after the call is the same code.
 */

export interface ModelTool { type: 'function'; name: string; description: string; parameters: object }
export interface ModelRequest { input: any[]; tools: ModelTool[] }
/** Sends a request and gives the stream of the answer. Throws when the model refuses or cannot be reached. */
export type OpenModel = (request: ModelRequest) => Promise<ReadableStream<Uint8Array>>;

/** The events of a stream of server-sent events, parsed. */
export async function* serverEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<any> {
  const decoder = new TextDecoder();
  let rest = '';
  const reader = stream.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      rest += done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true });
      const frames = rest.split(/\r?\n\r?\n/);
      rest = frames.pop() ?? '';
      for (const frame of frames) {
        const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data || data === '[DONE]') continue;
        yield JSON.parse(data);
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/**
 * Asks, and passes on the text and the calls as they come. False when the
 * answer stopped before its end. A model that only calls its tools is asked
 * once more for the sentence that goes with them.
 */
export async function runModel(open: OpenModel, request: ModelRequest, on: {
  text: (delta: string) => void;
  call: (name: string, args: Record<string, any>) => Promise<void>;
}): Promise<boolean> {
  let input = request.input;
  for (let turn = 0; turn < 2; turn++) {
    const calls: any[] = [];
    let spoke = false;
    let ended = false;
    for await (const event of serverEvents(await open({ input, tools: turn === 0 ? request.tools : [] }))) {
      if (event?.type === 'response.output_text.delta' && typeof event.delta === 'string') {
        spoke = true;
        on.text(event.delta);
      } else if (event?.type === 'response.output_item.done' && event.item?.type === 'function_call') {
        calls.push(event.item);
      } else if (event?.type === 'response.completed' || event?.type === 'response.incomplete') {
        ended = true;
      }
    }
    if (!ended) return false;
    for (const { name, arguments: args } of calls) {
      let read: unknown;
      try {
        read = JSON.parse(args);
      } catch { continue; }
      if (typeof read === 'object' && read !== null) await on.call(String(name), read);
    }
    if (spoke) return true;
    if (!calls.length) return false;
    input = [...input, ...calls.flatMap(item => [
      { type: 'function_call', call_id: item.call_id, name: item.name, arguments: item.arguments },
      { type: 'function_call_output', call_id: item.call_id, output: 'Montré à l’apprenant. Écris maintenant ta réponse.' },
    ])];
  }
  return false;
}
