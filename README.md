# Video Speed Controller — Firefox build

[Video Speed Controller](https://github.com/igrigorik/videospeed) gives you fine-grained control
over any HTML5 `<video>` or `<audio>` element, on any site — YouTube, Netflix, Prime Video,
Coursera, podcasts, local files. It adds a small draggable overlay on the player and a set of
keyboard shortcuts.

This repository is not the extension itself. It is the machinery that **rebuilds each upstream
release for Firefox and publishes it to addons.mozilla.org**, because upstream ships Chrome only.

## Install

The add-on is published on [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/video-speed-controller/)
as **Video Speed Controller**, and requires **Firefox 140 or later**.

Every [release here](../../releases) also carries the signed `.xpi` if you would rather install it
by hand.

## Default keyboard shortcuts

| Key | Action                                       |
| --- | -------------------------------------------- |
| `S` | decrease playback speed                      |
| `D` | increase playback speed                      |
| `R` | reset playback speed to 1.0x                 |
| `Z` | rewind 10 seconds                            |
| `X` | advance 10 seconds                           |
| `G` | toggle between current and preferred speed   |
| `V` | show/hide the controller                     |
| `M` | set a marker at the current position         |
| `J` | jump back to the marker                      |

Every binding is remappable in the settings page, including modifier combos and multiple
preferred-speed toggles. Speed range is 0.07x to 16x, with per-site speed rules, per-site disable,
and automatic re-application when a player tries to reset your speed.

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

| Branch                            | Contents                                                                      |
| --------------------------------- | ----------------------------------------------------------------------------- |
| **`main`** (this one)             | Build tooling, the release workflow, and documentation. No extension source.   |
| [**`source`**](../../tree/source) | An untouched mirror of `igrigorik/videospeed`, refreshed on each release. Diff it against upstream and it comes back empty. |

A workflow on `main` watches upstream, checks out the new release tag, builds it with the tooling
from `main`, verifies it against a real Firefox, and submits it to AMO. Each release is tagged
`firefox-vX.Y.Z` and carries the signed `.xpi`. See [`FIREFOX.md`](FIREFOX.md).

## Credit

All extension code is Ilya Grigorik's, under the original MIT licence. This repository packages it;
it does not author it, and it is not affiliated with or endorsed by upstream.

Bugs in speed behaviour belong [upstream](https://github.com/igrigorik/videospeed/issues). Report
packaging, Firefox-specific, or release problems [here](../../issues).
