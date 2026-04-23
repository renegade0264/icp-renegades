# Design Brief: Downhill Marble Racing Game

## Visual Direction
**Tone:** Arcade-y, vibrant, fast-paced 3D racing. Neon track glows against dark void. Glass marble player with colorful AI opponents. Inspired by Marble Run 3D — pure physics play, minimal chrome, full immersion.

## Palette
| Token | OKLCH | Purpose |
|-------|-------|---------|
| Primary | `0.75 0.25 55` | Neon yellow-orange track, vibrant glow |
| Secondary | `0.35 0.12 250` | Cool teal/blue accents, AI marble color |
| Accent | `0.90 0.20 50` | Bright highlight, bloom bloom glow edges |
| Background | `0.08 0 0` | Deep dark void, immersive racing space |
| Foreground | `0.95 0 0` | Near-white HUD text, minimal overlay |
| Card | `0.12 0.01 40` | Rare UI panels, very subtle |
| Border | `0.20 0.05 40` | Minimal UI separators |

## Typography
- **Display:** SpaceGrotesk (bold race timer, lap counter)
- **Body:** GeneralSans (stat labels, minimal control hints)
- **Mono:** JetBrainsMono (speed/distance metrics if visible)

## Structural Zones
| Zone | Treatment |
|------|-----------|
| Viewport | Full-screen 3D canvas, dark void background `0.08 0 0`, bloom post-processing |
| Track | Neon yellow-orange ramp `0.75 0.25 55`, glowing edges, bumpers and ramps |
| Player Marble | Transparent glass, center frame, smooth rolling physics, reflective surface |
| AI Marbles | Colorful (teal `0.35 0.12 250`, pink `0.80 0.22 15`, purple `0.55 0.20 280`), realistic collisions |
| HUD Overlay | Bottom-right: lap count + timer in mono font, white text, no background |

## Shape Language
- **Track:** Sharp geometric ramps and curves, no soft shadows
- **Marbles:** Smooth spheres, realistic reflections and shadows
- **UI:** No border-radius, minimal presence, alignment to bottom-right corner

## Component Patterns
- **Lap Counter:** Mono font, white text, updates on track completion
- **Race Timer:** Bold SpaceGrotesk, real-time countdown or elapsed
- **Collision FX:** Subtle bloom flash on marble-to-marble impact

## Motion Choreography
- **Rolling:** Marbles respond to gravity and collisions, smooth acceleration/deceleration
- **Camera Follow:** Smooth lerp behind player marble, maintains third-person perspective
- **Glow:** Track edges pulse subtly, intensifies during collision events
- **Bloom:** Post-processing bloom adds radiance to neon track

## Differentiation
Full-viewport 3D racing with transparent player marble allows unobstructed gameplay. Neon track stands out against dark void. AI marbles in contrasting colors create visual rhythm. Zero menu UI — game launches directly into race mode.

## Constraints
- Dark mode only, full-screen viewport
- Game canvas 100%, minimal HUD overlay
- No wallet, NFT, or login UI
- Keyboard (WASD) + mouse controls for marble steering
- Realistic Cannon-es physics, marble knockback on collision

## Signature Detail
As player marble accelerates, the neon glow intensifies. On collision with AI marbles, bloom flash and knockback physics create arcade-y impact feedback. Track remains the visual centerpiece throughout the race.

## Assets
- Preview: `.platform/design/preview-1776228113465.jpg`
- Fonts: `/public/assets/fonts/SpaceGrotesk.woff2`, `/public/assets/fonts/GeneralSans.woff2`, `/public/assets/fonts/JetBrainsMono.woff2`
