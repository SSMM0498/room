import PatternWorker from './pattern.worker?worker';

const TIME_LIMIT_MS = 2000;

/** Looks for a regular expression in a text, without ever blocking the page. Null when it takes too long. */
export function matchesPattern(pattern: string, text: string): Promise<boolean | null> {
  return new Promise((resolve, reject) => {
    const worker = new PatternWorker();
    const timer = setTimeout(() => finish(() => resolve(null)), TIME_LIMIT_MS);
    function finish(then: () => void) {
      clearTimeout(timer);
      worker.terminate();
      then();
    }
    worker.onmessage = (event: MessageEvent<boolean>) => finish(() => resolve(event.data));
    worker.onerror = () => finish(() => reject(new Error('The expression could not be checked')));
    worker.postMessage({ pattern, text });
  });
}
