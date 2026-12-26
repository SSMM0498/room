import type { TutorEvent, TutorRequest } from '#shared/types/tutor';
import { runModel } from '../../utils/tutor-model';

/**
 * Asks the tutor. The answer is a stream of `TutorEvent`, one JSON per
 * `data:` line. Refusals carry a code: `quota`, `help`, `rate_limited`, `off`, `down`.
 */
export default defineEventHandler(async (event) => {
  const user = await requireVerified(event);
  if (!tutorMode()) throw createError({ statusCode: 503, statusMessage: 'No tutor', data: { code: 'off' } });
  accountRateLimit(`tutor:${user.id}`, 40, 60 * 60 * 1000);
  const ask = readTutorRequest(await readBody<TutorRequest>(event));
  if (!ask) throw createError({ statusCode: 400, statusMessage: 'Invalid question' });

  const pb = await adminPb();
  const exchanges = pb.collection('tutor_exchanges');
  const { exchange, remaining } = await reserveExchange(pb, user.id, ask);
  /** Nothing was answered: the question is given back. */
  const giveBack = async () => {
    await exchanges.delete(exchange.id).catch(() => {});
    return exchange.root ? remaining : remaining + 1;
  };

  const gone = new AbortController();
  let context: Awaited<ReturnType<typeof tutorContext>>;
  let history: Array<{ question: string; answer: string }>;
  try {
    [context, history] = await Promise.all([
      tutorContext(pb, ask, exchange.question),
      exchanges.getList(1, 4, {
        filter: pb.filter('user = {:user} && thread = {:thread} && id != {:id} && answer != ""', { user: user.id, thread: exchange.thread, id: exchange.id }),
        sort: '-created',
      }).then(page => page.items.reverse().map(one => ({ question: one.question as string, answer: one.answer as string }))),
    ]);
  } catch (error) {
    await giveBack();
    throw error;
  }

  setResponseHeaders(event, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (value: TutorEvent) => { if (!gone.signal.aborted) controller.enqueue(encoder.encode(`data: ${JSON.stringify(value)}\n\n`)); };
      let answer = '';
      // Not awaited: the stream has to be handed over first.
      void (async () => {
        let whole = false;
        try {
          send({ type: 'start', id: exchange.id, level: ask.level, remaining });
          whole = await runModel(
            tutorModel(user.id, context, gone.signal),
            { input: tutorInput(context, history), tools: tutorTools(context, ask.montage?.code.mode === 'blocks') },
            {
              text: (delta) => { answer += delta; send({ type: 'text', delta }); },
              call: async (name, args) => {
                const action = await tutorAction(name, args, context, ask.montage);
                if (action) send(action);
              },
            },
          );
        } catch (error) {
          if (!gone.signal.aborted) console.error('[tutor] no answer:', error instanceof Error ? error.message : error);
        }
        // Someone who leaves in the middle has read what was written: it counts.
        if (whole || (gone.signal.aborted && answer)) {
          await exchanges.update(exchange.id, { answer: answer.slice(0, 10_000) }).catch(() => {});
          send({ type: 'done' });
        } else {
          send({ type: 'cut', remaining: await giveBack() });
        }
        if (!gone.signal.aborted) controller.close();
      })();
    },
    cancel() { gone.abort(); },
  });
});
