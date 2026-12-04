/**
 * A card for when the 3D view cannot run, so the page is never blank. It stands apart from the HUD's
 * own cards, so it can cover a story card without cancelling it.
 */
export interface Fault {
  title: string;
  body: string[];
  /** The browser's own reason, shown small. */
  why?: string;
  button: string;
}

/** Show the fault card in `root`; the button reloads the page. Returns the card so it can be taken away. */
export function showFault(root: HTMLElement, f: Fault): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'card-wrap fault';
  const card = document.createElement('div');
  card.className = 'card';
  const h1 = document.createElement('h1');
  h1.textContent = f.title;
  card.append(h1);
  for (const line of f.body) {
    const p = document.createElement('p');
    p.textContent = line;
    card.append(p);
  }
  if (f.why) {
    const why = document.createElement('p');
    why.className = 'why';
    why.textContent = f.why;
    card.append(why);
  }
  const b = document.createElement('button');
  b.textContent = f.button;
  b.addEventListener('click', () => location.reload());
  card.append(b);
  wrap.append(card);
  root.append(wrap);
  return wrap;
}

/** What went wrong, in the browser's words, without a stack. */
export function reasonOf(err: unknown): string {
  const msg = (err instanceof Error ? err.message : String(err)).replace(/^THREE\.WebGLRenderer:\s*/, '');
  return msg.length > 300 ? `${msg.slice(0, 299)}…` : msg;
}
