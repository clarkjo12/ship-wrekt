# Keelwake visual and physics upgrade

This pass keeps the existing Keelwake controls, combat loop, and carrier models while improving the presentation and water response.

## Visual changes

- Enabled antialiasing, a higher adaptive pixel ratio, ACES filmic tone mapping, and real-time directional shadows.
- Reworked the sunset lighting and sky palette, with softer layered cloud forms and a better-composed chase camera.
- Expanded the sea's wave spectrum and tessellation, then improved Fresnel response, sun glints, crest foam, and speed-dependent bow/wake trails.
- Repainted the flight deck with weathering, tie-downs, catapult lanes, landing guides, and taxi markings; added island glazing and antenna detail.
- Updated the HUD panels with a translucent glass treatment and clearer contrast.

## Physics changes

- Buoyancy now uses a soft waterline, damping relative to the moving wave surface, and small hull-alignment torques based on local wave slope.
- Increased side-slip and forward drag so the carrier feels heavier and less like an arcade puck.
- Rudder authority now grows with forward speed and propeller wash, with a more subtle hull lean during turns.
- Jet controls now build and release pitch/yaw rates instead of changing attitude instantly, giving the aircraft a little more inertia.

## Controls remain

- Ship: W/S throttle, A/D rudder, J anti-air, K mine, Space launch, C bridge view, R reset.
- Jet: W dive, S climb, A/D turn/bank, J gun, K bomb, Space return.
