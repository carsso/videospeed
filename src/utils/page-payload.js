/**
 * Make a CustomEvent payload readable by MAIN-world (page) scripts.
 *
 * Firefox gives content scripts Xray vision. An object created in the ISOLATED
 * world is opaque to the MAIN world: reading a property off it from a page
 * script throws, it does not merely come back undefined. inject.js reads
 * `event.detail` inside listeners that have already cleared their handshake
 * timeout, so that throw leaves the settings promise unsettled forever and no
 * controller ever attaches — the extension dies silently rather than visibly.
 *
 * cloneInto() re-creates the payload in the page compartment, where page
 * scripts can read it. It is a Firefox-only sandbox global; on Chrome the
 * payload is handed back untouched and this is a no-op.
 *
 * Only the ISOLATED -> MAIN direction needs this. The reverse (page scripts
 * dispatching VSC_WRITE_STORAGE) is fine as-is: Xray exposes own data
 * properties of plain page objects to content scripts.
 *
 * Verified on Firefox 140 ESR — see scripts/firefox/smoke.mjs, which fails if
 * this helper regresses.
 *
 * @param {unknown} detail payload built in the ISOLATED world
 * @returns {unknown} the same payload, readable from the MAIN world
 */
export function toPagePayload(detail) {
  return typeof globalThis.cloneInto === 'function' ? globalThis.cloneInto(detail, window) : detail;
}
