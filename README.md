<h1 align="center">Video Speed Controller — Firefox build</h1>

<p align="center">
  Speed up, slow down, rewind and advance any HTML5 video or audio, on any site,<br>
  with keyboard shortcuts and a small overlay on the player.
</p>

<p align="center">
  <a href="https://addons.mozilla.org/firefox/addon/video-speed-controller-firefox/">
    <img src="assets/get-the-addon-firefox.svg" alt="Get the add-on for Firefox" height="60">
  </a>
</p>

<p align="center">
  <a href="https://addons.mozilla.org/firefox/addon/video-speed-controller-firefox/"><img src="https://img.shields.io/amo/v/video-speed-controller-firefox?label=version" alt="Version on addons.mozilla.org"></a>
  <a href="https://addons.mozilla.org/firefox/addon/video-speed-controller-firefox/"><img src="https://img.shields.io/amo/users/video-speed-controller-firefox?label=users" alt="Users"></a>
  <a href="https://addons.mozilla.org/firefox/addon/video-speed-controller-firefox/"><img src="https://img.shields.io/amo/stars/video-speed-controller-firefox?label=rating" alt="Rating"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue" alt="MIT licence"></a>
</p>

<p align="center">
  <img src="assets/screenshots/1-controller.png" alt="The controller overlay on a playing video, expanded to show its rewind, slower, faster and advance buttons." width="820">
</p>

[Video Speed Controller](https://github.com/igrigorik/videospeed) gives you fine-grained control
over any HTML5 `<video>` or `<audio>` element — YouTube, Netflix, Prime Video, Coursera, podcasts,
local files. Most players hide or artificially limit playback speed; this puts it a keystroke away.

**This repository is not the extension itself.** It is the machinery that rebuilds each upstream
release for Firefox and publishes it to addons.mozilla.org, because upstream ships Chrome only.
Requires **Firefox 140 or later**.

## Default keyboard shortcuts

| Key | Action                                     |
| --- | ------------------------------------------ |
| `S` | decrease playback speed                    |
| `D` | increase playback speed                    |
| `R` | reset playback speed to 1.0x               |
| `Z` | rewind 10 seconds                          |
| `X` | advance 10 seconds                         |
| `G` | toggle between current and preferred speed |
| `V` | show/hide the controller                   |
| `M` | set a marker at the current position       |
| `J` | jump back to the marker                    |

Every binding is remappable, including modifier combos and multiple preferred-speed toggles. Speed
range is 0.07x to 16x, with per-site speed rules, per-site disable, and automatic re-application
when a player tries to reset your speed.

## Screenshots

<p align="center">
  <img src="assets/screenshots/2-settings.png" alt="The settings page, listing the default keyboard shortcuts and their step values." width="820">
  <br><em>The settings page, listing the default keyboard shortcuts and their step values.</em>
</p>

<p align="center">
  <img src="assets/screenshots/3-popup.png" alt="The toolbar popup, with incremental controls, preset speeds, and the extension toggle." width="820">
  <br><em>The toolbar popup, with incremental controls, preset speeds, and the extension toggle.</em>
</p>

These are captured from the real add-on running in Firefox ESR, by
[`scripts/firefox/screenshots.mjs`](scripts/firefox/screenshots.mjs). The demo clip is generated
locally, so nothing here is anyone else's footage.

## Why this repository exists

Upstream [considered and declined a Firefox port](https://github.com/igrigorik/videospeed/issues/1547).
The reasons given were real — the port is not a manifest-only change, and it carries an ongoing
release and compatibility cost that lands on the maintainer. This repository takes that cost on
instead, without asking upstream to.

Upstream's source is consumed **exactly as published** — this repository forks nothing and patches
nothing. Firefox's Xray boundary makes object-valued `CustomEvent.detail` payloads unreadable
across the content-script boundary, so the extension's internal bridge needs `cloneInto()`; that is
applied at build time by wrapping the `CustomEvent` constructor, not by editing upstream's code.
Everything else is manifest rewriting. [`FIREFOX.md`](FIREFOX.md) has the details, including why a
lint-only check would happily publish a completely dead add-on.

## Repository layout

| Branch                            | Contents                                                                    |
| --------------------------------- | --------------------------------------------------------------------------- |
| **`main`** (this one)             | Build tooling, the release workflow, and documentation. No extension source. |
| [**`source`**](../../tree/source) | An untouched mirror of `igrigorik/videospeed`, refreshed on each release. Diff it against upstream and it comes back empty. |

A workflow on `main` watches upstream, checks out the new release tag, builds it with the tooling
from `main`, verifies it against a real Firefox, and submits it to AMO. Each release is tagged
`firefox-vX.Y.Z` and carries the signed `.xpi`. See [`FIREFOX.md`](FIREFOX.md).

## Credit

All extension code is Ilya Grigorik's, under the original MIT licence. This repository packages it;
it does not author it, and it is not affiliated with or endorsed by upstream.

Bugs in speed behaviour belong [upstream](https://github.com/igrigorik/videospeed/issues). Report
packaging, Firefox-specific, or release problems [here](../../issues).

The "Get the Add-on" badge is Mozilla's, from
[Promoting your extension](https://extensionworkshop.com/documentation/publish/promoting-your-extension/).
