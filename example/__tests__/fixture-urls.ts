/**
 * URLs for the images the harness suites load.
 *
 * These are served by `scripts/fixture-server.ts` on the host rather than
 * fetched from a third party, so an outage elsewhere cannot fail the build.
 * `nitro-ui test` starts the server itself — it is listed under
 * `harness.servers` in `app.json` — and forwards the port on Android, so
 * `127.0.0.1` reaches it on both platforms.
 */
const HOST = 'http://127.0.0.1:8082';

/** 200×200 diagonal gradient. Smooth, so blurring visibly changes it. */
export const GRADIENT_URL = `${HOST}/gradient-200.png`;

/** 200×200 checkerboard. High-frequency — the hard case for a resize kernel. */
export const CHECKER_URL = `${HOST}/checker-200.png`;

/**
 * The checkerboard, held back by the server for `ms` milliseconds — for a
 * load that must finish after another one. Each delay is its own URL, so
 * its own cache entry.
 */
export const slowCheckerUrl = (ms: number): string =>
  `${CHECKER_URL}?delay=${ms}`;

/**
 * The gradient, at a URL the server answers only once: a second load can only
 * succeed from a cache. Every call returns a new URL.
 */
export const gradientOnceUrl = (): string =>
  `${GRADIENT_URL}?once=${Date.now()}-${Math.random()}`;

/** A file the server doesn't have: it answers with status 404. */
export const MISSING_URL = `${HOST}/missing.png`;

/**
 * `.invalid` is reserved by RFC 2606 and can never resolve, so this fails
 * without touching the network at all.
 */
export const INVALID_URL = 'https://not-a-real-url.invalid/image.jpg';
