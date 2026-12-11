/**
 * Basic analytics and crash reports, kept to what is needed to count first build completion, return visits and
 * what a build costs. Nothing a student typed, no file, no name, no email and no account id ever goes in an event.
 * An event is a fixed name, a day, and at most one short lowercase tag such as the allowance a build was drawn from.
 * The install id is a random value made on the device. It is not linked to an account.
 */
export const EVENT_NAMES = [
  "app_open", "tour_done", "sample_opened", "needs_signin", "signin_ok", "build_started", "build_ok", "build_failed",
  "paywall_shown", "purchase_ok", "course_saved", "mock_started", "document_read", "audio_read",
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export interface TelemetryEvent { name: EventName; day: string; tag?: string }
export interface CrashReport { message: string; stack: string; fatal: boolean; version: string; platform: string; day: string }
export interface TelemetryPayload { install: string; version: string; platform: string; events: TelemetryEvent[]; crashes: CrashReport[] }

export interface TelemetrySink { send(payload: TelemetryPayload): Promise<boolean> }

const TAG = /^[a-z0-9_-]{1,24}$/;
const MAX_QUEUE = 100;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

/** Takes the first lines of a stack and drops anything that looks like a file path from the device or a long id. */
export function cleanStack(stack: string): string {
  return clip(stack.split("\n").slice(0, 12).map(l => l.replace(/\(?(file|content):\/\/[^)\s]*\)?/g, "(app)").replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "(email)").trim()).join("\n"), 2000);
}

/**
 * A crash message can quote the data that broke it: a bit of a note, a name, an email. Paths, emails, long numbers,
 * quoted text and JSON fragments are removed, and what is left is cut short. The kind of error stays readable.
 */
export function scrubMessage(message: string): string {
  return clip(
    message
      .replace(/(file|content|https?):\/\/[^\s)]*/g, "(link)")
      .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "(email)")
      .replace(/"[^"]{12,}"|'[^']{12,}'|`[^`]{12,}`/g, "(text)")
      .replace(/[{\[][^}\]]{12,}[}\]]/g, "(data)")
      .replace(/\d{6,}/g, "(number)")
      .replace(/\s+/g, " ")
      .trim(),
    160,
  );
}

export class Telemetry {
  private events: TelemetryEvent[] = [];
  private crashes: CrashReport[] = [];
  private sending = false;
  constructor(
    private sink: TelemetrySink,
    private env: { install: string; version: string; platform: string; day: () => string },
  ) {}

  track(name: EventName, tag?: string): void {
    if (!(EVENT_NAMES as readonly string[]).includes(name)) return;
    const e: TelemetryEvent = { name, day: this.env.day() };
    if (tag && TAG.test(tag)) e.tag = tag;
    this.events.push(e);
    if (this.events.length > MAX_QUEUE) this.events.shift();
  }

  crash(error: unknown, fatal: boolean): void {
    const err = error as { message?: unknown; stack?: unknown } | null;
    this.crashes.push({
      message: scrubMessage(String(err?.message ?? error ?? "unknown")),
      stack: cleanStack(String(err?.stack ?? "")),
      fatal, version: this.env.version, platform: this.env.platform, day: this.env.day(),
    });
    if (this.crashes.length > 10) this.crashes.shift();
  }

  pending(): number { return this.events.length + this.crashes.length; }

  /** Sends what is queued. A failed send keeps the queue for the next try. Never throws. */
  async flush(): Promise<void> {
    if (this.sending || !this.pending()) return;
    this.sending = true;
    const events = this.events.splice(0, 50);
    const crashes = this.crashes.splice(0, 10);
    try {
      const ok = await this.sink.send({ install: this.env.install, version: this.env.version, platform: this.env.platform, events, crashes }).catch(() => false);
      if (!ok) { this.events.unshift(...events); this.crashes.unshift(...crashes); }
    } finally {
      this.sending = false;
    }
  }
}
