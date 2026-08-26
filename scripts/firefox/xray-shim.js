/**
 * Prepended to dist/content-bridge.js by scripts/firefox/build.mjs.
 *
 * Firefox gives content scripts Xray vision. An object created in the ISOLATED
 * world is opaque to the MAIN world: when inject.js reads `event.detail`, it
 * throws rather than getting undefined. That throw happens inside listeners
 * that have already cleared their handshake timeout, so config.load() never
 * settles, no controller ever attaches, and nothing is logged anywhere — the
 * extension dies silently rather than visibly.
 *
 * cloneInto() re-creates the payload in the page compartment, where page
 * scripts can read it. Rather than editing each dispatch site in upstream's
 * bridge, this wraps the CustomEvent constructor once. That choice is about
 * upstream drift: a per-call-site patch applies cleanly even when upstream adds
 * a *new* dispatch site, leaving it silently unfixed. Wrapping the constructor
 * covers every site, including ones that do not exist yet.
 *
 * Only the ISOLATED -> MAIN direction needs this. The reverse (page scripts
 * dispatching VSC_WRITE_STORAGE) is fine as-is: Xray exposes own data
 * properties of plain page objects to content scripts.
 *
 * cloneInto is a Firefox-only sandbox global, so on Chrome this is inert.
 * Prepended rather than bundled because upstream owns the esbuild config.
 */
(() => {
  if (typeof cloneInto !== 'function') {
    return;
  }

  const Native = CustomEvent;

  const Wrapped = function (type, init) {
    if (init && typeof init.detail === 'object' && init.detail !== null) {
      init = { ...init, detail: cloneInto(init.detail, window) };
    }
    return new Native(type, init);
  };
  Wrapped.prototype = Native.prototype;

  CustomEvent = Wrapped;
})();
