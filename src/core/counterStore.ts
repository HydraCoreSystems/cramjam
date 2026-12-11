import { Counter, EMPTY_COUNTER, counterNow, mergeCounters, readCounter } from "./counter";

/** One of the two homes for the counter: the Keychain copy or the app storage copy. */
export interface StringKV {
  get(key: string): Promise<string | null | undefined>;
  set(key: string, value: string): Promise<void>;
}

export const COUNTER_KEY = "cj.counter.v1";

async function readCopy(kv: StringKV): Promise<Counter> {
  try {
    const raw = await kv.get(COUNTER_KEY);
    return raw ? readCounter(JSON.parse(raw)) : EMPTY_COUNTER;
  } catch {
    return EMPTY_COUNTER;
  }
}

/** Writes both copies. One failing never blocks the other. */
export async function saveCounter(keychain: StringKV, app: StringKV, c: Counter): Promise<{ keychain: boolean; app: boolean }> {
  const body = JSON.stringify(c);
  const [k, a] = await Promise.allSettled([keychain.set(COUNTER_KEY, body), app.set(COUNTER_KEY, body)]);
  return { keychain: k.status === "fulfilled", app: a.status === "fulfilled" };
}

/**
 * Read at launch: the two copies are merged, normalized to the current month (an old shape counter is stamped
 * with it, counts carried), and both copies are healed to the result.
 */
export async function loadCounter(keychain: StringKV, app: StringKV, now: number = Date.now()): Promise<Counter> {
  const [a, b] = await Promise.all([readCopy(keychain), readCopy(app)]);
  const merged = counterNow(mergeCounters(a, b), now);
  await saveCounter(keychain, app, merged);
  return merged;
}

/** In memory counter that writes through to both copies on every change. */
export class CounterStore {
  value: Counter = EMPTY_COUNTER;
  constructor(private keychain: StringKV, private app: StringKV, private now: () => number = Date.now) {}
  async load(): Promise<Counter> {
    this.value = await loadCounter(this.keychain, this.app, this.now());
    return this.value;
  }
  async saveBuildSpend(next: Counter): Promise<boolean> {
    this.value = next;
    for (let attempt = 0; attempt < 2; attempt++) {
      await saveCounter(this.keychain, this.app, next);
      const copies = await Promise.all([readCopy(this.keychain), readCopy(this.app)]);
      if (copies.some(copy => copy.month === next.month && copy.builds >= next.builds)) return true;
    }
    return false;
  }

  /** Normalizes to the current month first, so the first use of a new month starts from zero, then adds one. */
  async bump(field: "builds" | "courses" | "mocks"): Promise<Counter> {
    const cur = counterNow(this.value, this.now());
    this.value = { ...cur, [field]: cur[field] + 1 };
    await saveCounter(this.keychain, this.app, this.value);
    return this.value;
  }
}
