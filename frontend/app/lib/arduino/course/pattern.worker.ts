/** Runs a regular expression written by an author, apart from the page: some never end. */
self.onmessage = (event: MessageEvent<{ pattern: string; text: string }>) => {
  let found = false;
  try {
    found = new RegExp(event.data.pattern, 'm').test(event.data.text);
  } catch {
    // Not a regular expression: nothing matches.
  }
  self.postMessage(found);
};
