# Face Glasses (Next.js, Farsi RTL, Mobile-first)

A mobile-first Next.js web app (client-side) that opens the selfie camera and overlays transparent PNG glasses on the user’s face in real time using TF.js Face Landmarks.

- Framework: Next.js (client-side pipeline)
- Language/UI: Persian (Farsi), RTL, Vazirmatn font
- Camera: Front camera (mirrored), device switching, helpful error states
- Landmarks: `@tensorflow-models/face-landmarks-detection` (MediaPipe FaceMesh, maxFaces=1)
- Overlay: Glasses aligned by eye landmarks with rotation and scale
- Performance: WebGL backend, rAF loop with throttled inference
- UX: Gallery (3+ glasses), fine-tune sliders (scale, vertical offset), snapshot download

## Quick Start

```bash
npm install
npm run dev
```

Then open `http://localhost:3000` over HTTPS (see below).

## HTTPS Requirement and iOS

- Browsers require HTTPS for camera access on mobile.
- For iOS Safari, you must serve over HTTPS and allow camera permissions.
- Options:
  - Use a tunnel (`npm i -g local-ssl-proxy` or `mkcert`) to serve HTTPS locally.
  - Or deploy to Vercel (recommended) which provides HTTPS by default.

## How It Works

- Uses TF.js WebGL backend for fast inference.
- MediaPipe FaceMesh via `face-landmarks-detection` with `flipHorizontal: true` so the detected landmarks match the mirrored selfie view.
- The `<video>` and `<canvas>` overlay are both mirrored with `transform: scaleX(-1)` for a natural selfie experience.
- Glasses placement math (simplified):
  - Pick outer eye corners (indices 33 and 263) → compute midpoint (anchor) and vector between them.
  - Rotation = `atan2(dy, dx)` so the overlay aligns with the eye line.
  - Scale is proportional to eye distance vs a baseline (`BASE_EYE_DIST`). A width factor (~2.2× eye distance) helps sit the frame naturally across eyes.
  - Draw with `ctx.save(); ctx.translate(anchorX, anchorY + offset); ctx.rotate(angle); ctx.drawImage(...); ctx.restore();` to position around the anchor.

## Tuning

- In UI sliders:
  - Size (scale multiplier)
  - Vertical offset (pixels)
  - Inference interval (ms) – larger values lighten CPU/GPU load
- In code (`pages/index.js`):
  - `BASE_EYE_DIST`, `RELATIVE_WIDTH`, `RELATIVE_HEIGHT` as coarse defaults per PNG proportions.

## Adding Glasses Images

- Put transparent PNGs in `public/`:
  - `public/glasses.png`
  - `public/glasses-2.png`
  - `public/glasses-3.png`
- Recommended: centered horizontally, transparent background, ~1000–1500px width.
- If files are missing, the app falls back to a transparent 1×1 PNG so it still runs.

## Accessibility

- All interactive controls and important regions include Farsi `aria-label`s.
- Helpful Farsi error message if camera permission denied/unavailable.

## Production

- Deploy to Vercel for easy HTTPS and CDN.
- Set caching headers for static assets.
- Consider enabling a Web Worker for model inference to keep UI smooth (optional enhancement).

## Optional Enhancements

- 3D glasses (GLTF) via Three.js + PnP head pose (separate scene/canvas)
- Web Worker for inference to avoid blocking UI

## Development Notes / Trade-offs

- Chosen TF.js + FaceMesh for reliability and browser support. Alternatives (e.g., MediaPipe Tasks Vision, face-api.js) can work but TF.js is battle-tested and configurable.
- Landmarks are throttled by `inferenceMs` to balance FPS and CPU/GPU usage.

---

## خلاصه فارسی

- اپلیکیشن وب (Next.js) با زبان فارسی و چینش راست‌به‌چپ.
- دوربین سلفی را باز می‌کند و عینک PNG شفاف را روی صورت قرار می‌دهد.
- جابه‌جایی، چرخش و اندازه عینک با چشم‌ها هماهنگ است.
- امکان انتخاب بین چند عینک، تنظیم اندازه و ارتفاع، و ذخیره عکس وجود دارد.
- برای iOS باید سایت با HTTPS باز شود و دسترسی دوربین داده شود.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/pages/api-reference/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `pages/index.js`. The page auto-updates as you edit the file.

[API routes](https://nextjs.org/docs/pages/building-your-application/routing/api-routes) can be accessed on [http://localhost:3000/api/hello](http://localhost:3000/api/hello). This endpoint can be edited in `pages/api/hello.js`.

The `pages/api` directory is mapped to `/api/*`. Files in this directory are treated as [API routes](https://nextjs.org/docs/pages/building-your-application/routing/api-routes) instead of React pages.

This project uses [`next/font`](https://nextjs.org/docs/pages/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn-pages-router) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/pages/building-your-application/deploying) for more details.
