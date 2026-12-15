import { Router } from "express";

/** A flat, high-contrast mark: no gradients, no glow, readable at 24 px. */
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="GeckoPulse safety guard">
  <rect width="64" height="64" rx="14" fill="#12130f"/>
  <path d="M14 40h8l5-13 6 20 5-13h12" fill="none" stroke="#8ec9a4" stroke-width="4" stroke-linecap="square" stroke-linejoin="miter"/>
  <circle cx="46" cy="34" r="4" fill="#d8a03c"/>
</svg>
`;

export function iconRouter(): Router {
  const router = Router();

  router.get("/icon.svg", (_req, res) => {
    res.setHeader("content-type", "image/svg+xml; charset=utf-8");
    res.setHeader("cache-control", "public, max-age=3600");
    res.send(ICON_SVG);
  });

  return router;
}
