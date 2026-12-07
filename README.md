# veloprene.com

Static site for ASN VeloPrene™ F1G, the cycle time reduction additive from ASN Technologies.

- Pages and assets live in `client/` and are mirrored byte-for-byte in `client/public/` (Manus serves `dist/public`).
- Build: `pnpm build` (Vite copies `client/public` to `dist/public`).
- Media budget: all images ≤ 1 MB; animation is canvas code, not video.
