/** Keeps the cart in the browser. Read once the page is mounted: the server does not know it. */
export default defineNuxtPlugin((nuxt) => {
  const KEY = 'room-cart';
  const lines = useState<{ slug: string; count: number }[]>('cart', () => []);
  const read = () => {
    try {
      lines.value = cleanLines(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
    } catch {
      lines.value = [];
    }
  };
  nuxt.hook('app:mounted', () => {
    read();
    watch(lines, (value) => { localStorage.setItem(KEY, JSON.stringify(value)); });
    // Another tab changed it.
    window.addEventListener('storage', (event) => { if (event.key === KEY) read(); });
  });
});
