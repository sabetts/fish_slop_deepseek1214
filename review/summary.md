# Visual review log â€” The Drowned Light

Each round used a fresh critical subagent that opened all 14 current screenshots (`title`, `spawn`, `wreck`, `fish`, `shark`, `kelp`, `cavemouth`, `cave`, `cavepool`, `overview`, `surface`, `cave-discovery`, `mobile-title`, `mobile-spawn`) and returned severity-tagged findings (`blocker` / `major` / `minor`) against the brief: recognizable wreck, fish school, shark, kelp forest and dark bioluminescent cave; elegant non-obstructive UI; readable desktop and mobile HUD. Fixes were implemented and all screenshots regenerated with `tools/shoot.mjs` before the next round.

| Round | Blockers | Majors (instances) | Minors | Main outcome |
| --- | ---: | ---: | ---: | --- |
| 1 | 3 | 25 | 38 | Initial world; cave blown out, flat teal portal, shark reads as a blimp, flat sails, illegible POI panel |
| 2 | 0 | 12 | 41 | Exposure/bloom/cave lighting fixed; cave haze added; no blockers. Shark on wreck, tiny wreck scale, wreck lacked wreck cues, shark shot "sky over desert", colonies floating in black |
| 3 | 0 | 4 | 47 | 1.28Ã— heeled, broken-masted wreck with torn sails; shark re-routed lower and re-scaled; richer shark portrait; cave HUD/marker polish. Left: unrooted kelp + flat foreground blades, flat cave-mouth portal, mobile-title wordmark over shark |
| 4 | 0 | 10 | 19 | Rooted kelp with wider aisle; world-space cave darkening; rim glow colonies; mobile-title re-staged; top HUD/compass contrast. Left: pitch-black voids behind cave boulders, shark tail joint, cave circular backplate, mobile-title eyebrow collision |
| 5 | 0 | 3 | 46 | Split cave interior/exterior meshes with `uCaveZone`; rebuilt shark tail onto the tail stock; cave camera moved inside chamber; concentric pool rings; top HUD scrim started. Left: black voids (exterior massif was still being emitted into the interior builder), cave-mouth framing |
| 6 | 1 | 5 | 24 | Exterior boulders/fillers moved fully outside the tunnel shell; throne-like crown boulder reduced; cave-mouth apron framed wider. Left: throat still punctured by rocks poking through the shell, oversized mouth/crown boulders, cave HUD/glow collisions |
| 7 | 0 | 6 | 29 | Chamber rock buttresses + cool fill light + new cave/cavepool cameras; global top HUD scrim and more opaque POI glass; smaller upper-arc approach rocks, cleared apron, extra jagged rim teeth, skirt-rock filter, cavepool reframed |
| **8** | **0** | **0** | **32** | **Stated bar met: only minor polish notes remain** |

## Representative fixes driven by review

- **Lighting / exposure:** sun, ambient and caustic multipliers rebalanced; bloom threshold raised; bloom strength, vignette and cave exposure tuned; fog and sky colours separated so the horizon reads as water; tree shadows/speculars kept subtle.
- **Cave authenticity:** interior/exterior mesh split (`buildCave` returns `{ interior, exterior }`), shared lighting pass applies an `uCaveZone` + world-space cave mask only to front-facing interior surfaces; exterior boulders and filler rocks are emitted through `mbOut` and kept clear of the shell; faceted buttresses, entrance mist sprites, cool fill light and re-aimed cameras make the chamber read as enclosed rock; narrower fluorescent palette with lower peak emission and smaller halos avoids white clipping.
- **Wreck:** scaled 1.28Ã—, moved clear of the cave massif, heeled 0.4 rad; planking seams and banded strakes; curved transom with moldings, pilasters, plaque and glowing stern windows; single bowsprit; main and fore masts broken with jagged splinters, lower yards, tattered sails with vertical rips, losses and weathered canvas tones; debris field pruned from the larger hull footprint.
- **Shark:** slimmer torso, countershading/highlight sheen, open jaw line with pale lower edge, moved-back eye, cleaned dorsal fin, smaller pelvic fins, tail lobes grown directly from a visible tail stock with shared root vertices; body scaled 0.74; patrol lowered so it crosses cleanly below the spawn sightline; waterfall stage/portrait cameras switched so the hero shot sits against wreck, fish and cave rather than empty sand.
- **Kelp:** base geometry rebuilt as four ribbons per plant (main blade, two yawed side fronds, dark stipe) sharing a flared root at the seabed; per-frond phase and sway; wider aisle following a gentle lane function; forest count and widths tuned; camera raised and aimed along the aisle.
- **Fish:** per-instance heading wobble, banking, larger size classes and warm/dark tint variants; breaker individuals weaken cohesion; stronger hull exclusion.
- **HUD & mobile:** dark glass POI card, top + compass scrims, stronger kicker/tick/label contrast, CSS-chevron waypoint labels with glass pills, on-screen marker diamonds removed, POI labels collapse when overlapping, compass markers clamped inside the mask, shortened copy ("A cave lit from within"), hidden brand on narrow phones, safe two-row mobile compass, labelled frosted RISE/SINK buttons and joystick, shorter hint, larger top pills, portrait-specific title pitch, feathered title gradients.
- **Cameras:** dedicated capture poses for wreck (wide 74Â° bow-quarter), kelp aisle, shark portrait, cave-mouth approach, in-chamber cave views, overview and upward kelp-canopy surface view; portrait projection widens horizontal FOV so phones see the bay rather than a cropped hull.

## Round 8 verdict (quoted)

> "The remaining issues are only minor â€” 32 polish nits, zero blockers and zero majors against the stated bar. The weakest images are the cave interior close-ups â€¦ and kelp â€¦, which is where any future round should start, but none of these stop the experience from meeting every requirement as it stands."

Round 8 findings were all polish-level (edge-cropped foreground/glow flora, flat target-like pool rings, a boxy distant ridge in the kelp corridor, fish/hull tangles, mobile pill height, reticle dot over the shark, etc.). A final small polish pass was applied afterwards â€” reticle hidden in debug captures, shorter touch hint, rippled and glinted pool, slightly weathered canvas palette, more bottom spacing on mobile title â€” and the full harness re-run green (`functionalPass: true`, 0 errors, 0 external requests).

## Functional verification (final `shots/report.json`)

- Start flow, swim forward, rise, mouse look, reset, sound toggle, POI discovery, Shift surge + bubbles: pass
- Collision probes: seabed, cave corridor (`0.62 R`), ship hull (0.000 m penetration), surface, world radius: pass
- Shark route: 252.35 m loop, 87/87 in-cave samples inside the corridor, max radial offset 0.233 R, min clearance 3.79 m: pass
- WebGL error check: 0; browser console errors: 0; network requests beyond the single `file://` document: 0; warnings: 0

