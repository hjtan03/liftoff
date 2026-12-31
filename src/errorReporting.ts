import { CLIENT_ERROR_LIMITS, type ClientErrorReport } from "./api/contract";

/**
 * Tells the server about errors in the page, which otherwise only the
 * player would see. Fire and forget: it never throws, never waits, and
 * stops after a few so a page failing on every frame can't flood the API.
 */

const MAX_REPORTS_PER_PAGE_LOAD = 5;
/** Browsers raise this as an error, but it only means a resize was handled a frame late. */
const HARMLESS_MESSAGE = /^ResizeObserver loop/;

let reportsSent = 0;
const messagesSent = new Set<string>();

/** Sends one error to the server; the same message only once a page load, since a page that breaks tends to break the same way again and again. */
export function reportError(
  error: unknown,
  fetchImpl: typeof fetch = fetch,
): void {
  try {
    const { message, stack } = describe(error);
    if (HARMLESS_MESSAGE.test(message) || messagesSent.has(message)) return;
    if (reportsSent >= MAX_REPORTS_PER_PAGE_LOAD) return;
    reportsSent += 1;
    messagesSent.add(message);
    const { pathname, search } = window.location;
    const report: ClientErrorReport = {
      message: message.slice(0, CLIENT_ERROR_LIMITS.message),
      stack: stack.slice(0, CLIENT_ERROR_LIMITS.stack),
      route: (pathname + search).slice(0, CLIENT_ERROR_LIMITS.route),
      userAgent: navigator.userAgent.slice(0, CLIENT_ERROR_LIMITS.userAgent),
      appVersion: __APP_VERSION__,
    };
    void fetchImpl("/api/error", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(report),
    }).catch(() => {});
  } catch {
    // Reporting an error must never cause another.
  }
}

/** The message and stack of anything thrown: usually an Error, but a promise can reject with whatever it likes. */
function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error)
    return {
      message: `${error.name}: ${error.message}`,
      stack: error.stack ?? "",
    };
  return { message: String(error), stack: "" };
}

/** Reports whatever nothing else catches, from here until the page closes. */
export function watchForErrors(): void {
  window.addEventListener("error", (event) =>
    reportError(event.error ?? event.message),
  );
  window.addEventListener("unhandledrejection", (event) =>
    reportError(event.reason),
  );
}
