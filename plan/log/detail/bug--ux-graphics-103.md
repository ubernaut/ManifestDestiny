# UX and graphics audit

Request — “use icc to perform a full ux and graphics audit on this game. then fix it and deploy”

ICC task `ux-graphics-release-103`, baseline `504b10c`. The Pages source is
`master:/docs`. Used headless WebGPU Chromium, separate room sessions, the
existing screenshot suite and phone, tablet and desktop layout probes.
Reproduced the Workshop → Cosmic Web exception, opening zoom from 24.35 to
17.2 after a single wheel gesture, hidden primary actions at 320×568 and
an obscured nebula in landscape. Checked part picking against the Workshop
projection in the read-only engine worktree.

## Findings and corrections

| Priority | Reproduction or observation | Change and regression check |
| --- | --- | --- |
| High | Leaving the Workshop via Cosmic Web threw an illegal transition. Interrupted landings could resume after departure. | Exit through flight, stop the active Workshop simulation and reject stale landing callbacks. Repeat the trip from the touch HUD. |
| High | A room restart shared destructive reset behavior with the default game. Invite links could carry private session options. | Confirm resets, isolate room restarts, consume the fresh flag once and share only the destination and room. Exercise a denied clipboard and verify the original save survives. |
| High | At 320×568, primary actions fell outside the drawer. At 667×375 the panel covered the forming star. | Put primary actions within reach, reserve space for short landscape panels and provide a 3D View tab. Check panel bounds and compare the star and ship in both orientations. |
| High | Pad contacts overwrote one another. Key repeats toggled actions and controls leaked through overlays. | Track each pointer, clear held state on focus and viewport changes and isolate modal controls. Hold thrust and boost together, release each separately and press B during Help. |
| High | Workshop selection used different camera inputs from the rendered craft, especially on a surface. | Reuse the rendered camera for picking and compare projected wing positions against ULG in portrait and landscape. |
| Medium | A small opening zoom crossed several orders of magnitude. Landing and returning could leave objective progress behind. | Apply phase-specific zoom limits, preserve completed steps and check navigation through the scale ladder. |
| Medium | Distant targets disappeared behind panels, radar and labels. Repeated nearby outpost names hid the terrain. | Measure visible HUD bounds on layout changes, reserve radar space and group matching beacon labels while retaining all contacts. |
| Medium | Faint particles, reversed shader ramps, soft instrument canvases and flat close terrain reduced clarity. | Apply particle opacity once, correct shader interpolation, add distance-sensitive terrain detail and render sharper charts. Inspect galaxy, nebula, system, eclipse, landing and fabrication frames. |
| Medium | Loading and graphics failures lacked recovery. Help, audio, invites and form controls were difficult to use from a keyboard. | Add startup status, a focused retry action, labeled controls, a modal Help dialog and focus restoration. Preserve comms drafts across HUD rebuilds and respect reduced motion during idle orbit. |

## Verification and scope

Compared the original build with the production preview using headless Chromium
and Vulkan WebGPU. The preview completed both the full game loop and the
geology lander refit, touchdown and drill flow. The first responsive pass exposed
a resize loop and a cropped landscape camera. Deferring canvas changes until
the next frame and measuring the drawer independently corrected both.

The release task binds the model, unit tests, Pages build and browser suite to
the candidate revision. Live checks compare the published assets to that build.
The automated phone checks emulate touch and screen dimensions. Physical devices,
screen-reader combinations and cross-browser GPU drivers remain untested.

## Release preparation

The initial combined diff hit the configured deletion limits. Split the changes
by responsibility and reviewed each staged diff with the existing policy.
The two functions reported as removed from the main loop moved to
`graphicsStartup.js` and `gameViewport.js`. The HUD browser tests cover each.
Keep the previous fingerprinted entry points and referenced chunks for cached
Pages HTML while deploying the rebuilt bundle. Check repeated builds for
byte stability and verify both HTML versions can resolve their assets.

The first architecture trace contained six static references and no runtime
observations, so ICC correctly withheld completion. Preserved the six original
wiring checks in a required companion model and added a real Chromium coverage
test. It observes the renderer, terrain sampling, steering, motion dust, viewport
and touch pad during a flight and landing. The release requires both checks.
