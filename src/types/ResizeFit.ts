/**
 * How the source is fitted into the `ResizeOptions` box. Mirrors
 * the renderer's `ResizeMode`, so a view's `resizeMode` and the bitmap it
 * displays can be derived from one value. With a `w` × `h` source and a
 * `W` × `H` box, the produced bitmap is:
 *
 * - `cover`: scale by `max(W/w, H/h)`, center-crop → exactly `W` × `H`
 *   (CSS `object-fit: cover`).
 * - `contain`: scale by `min(W/w, H/h)` → `round(w·s)` × `round(h·s)`, the
 *   largest size with the source's aspect ratio that fits the box. The
 *   bitmap is *not* padded to the box.
 * - `stretch`: scale each axis independently → exactly `W` × `H`, aspect
 *   ratio ignored.
 * - `center`: no scaling; center-crop to `min(w, W)` × `min(h, H)`. A source
 *   smaller than the box is left untouched.
 */
export type ResizeFit = 'cover' | 'contain' | 'stretch' | 'center';
