// Minimal WebDriver BiDi client on Node's built-in WebSocket.
export class BidiError extends Error {
  constructor(code, message) { super(`${code}: ${message}`); this.code = code; }
}

export class Bidi {
  #ws; #id = 0; #pending = new Map(); #handlers = new Set(); closed = false;

  static connect(url, timeout = 5000) {
    return new Promise((ok, no) => {
      const b = new Bidi();
      const ws = (b.#ws = new WebSocket(url));
      const timer = setTimeout(() => { ws.close(); no(new Error(`no answer from ${url}`)); }, timeout);
      ws.onopen = () => { clearTimeout(timer); ok(b); };
      ws.onerror = () => { clearTimeout(timer); no(new Error(`can't connect to ${url}`)); };
      ws.onclose = () => b.#drop();
      ws.onmessage = (e) => b.#receive(JSON.parse(e.data));
    });
  }

  #drop() {
    this.closed = true;
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(new BidiError('session lost', 'the connection to Zen closed'));
    }
    this.#pending.clear();
  }

  #receive(m) {
    if (m.type === 'event') { for (const h of this.#handlers) h(m.method, m.params); return; }
    const p = this.#pending.get(m.id);
    if (!p) return;
    this.#pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.type === 'error') p.reject(new BidiError(m.error, m.message));
    else p.resolve(m.result);
  }

  on(handler) { this.#handlers.add(handler); return () => this.#handlers.delete(handler); }

  send(method, params = {}, timeout = 30000) {
    if (this.closed) return Promise.reject(new BidiError('session lost', 'not connected to Zen'));
    return new Promise((resolve, reject) => {
      const id = ++this.#id;
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new BidiError('timeout', `${method} took over ${timeout / 1000}s`));
      }, timeout);
      this.#pending.set(id, { resolve, reject, timer });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() { this.#ws.close(); }
}

// BiDi RemoteValue -> plain JS. Nodes become {node: sharedId}, windows {context}.
export function unwrap(v) {
  if (!v) return undefined;
  switch (v.type) {
    case 'undefined': return undefined;
    case 'null': return null;
    case 'number': return typeof v.value === 'string' ? Number(v.value) : v.value;
    case 'array': return (v.value ?? []).map(unwrap);
    case 'object': return Object.fromEntries((v.value ?? []).map(([k, x]) => [typeof k === 'string' ? k : unwrap(k), unwrap(x)]));
    case 'node': return { node: v.sharedId };
    case 'window': return { context: v.value.context };
    default: return v.value;
  }
}

// Plain JS -> BiDi LocalValue. {node: id} passes an element.
export function wrap(v) {
  if (v === undefined) return { type: 'undefined' };
  if (v === null) return { type: 'null' };
  if (Array.isArray(v)) return { type: 'array', value: v.map(wrap) };
  if (typeof v === 'object') return { sharedId: v.node };
  return { type: typeof v, value: v };
}
