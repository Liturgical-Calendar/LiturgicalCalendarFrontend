/**
 * Headers for the specs' own reads of the API: requests made from the test process
 * (`page.request`, `request`, Node's `fetch`), not by a page.
 *
 * With the API's key switch on (REQUIRE_API_KEY) a keyless read is 401, and a client key is
 * refused outside a web page, so these send the system key the stack registers
 * (LITCAL_API_KEY, which litcal-keys registers as `local-frontend`). With the switch off an
 * unregistered key is let through, so they change nothing there.
 *
 * Test-process only: the system key must never reach a browser, so never pass these to a
 * page, a route handler or a browser context's extraHTTPHeaders.
 */
export const API_KEY_HEADERS: Record<string, string> = process.env.LITCAL_API_KEY ? { 'X-Api-Key': process.env.LITCAL_API_KEY } : {};
