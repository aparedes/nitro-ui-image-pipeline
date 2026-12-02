import type { ResizeOptions } from './types/ResizeOptions';

/**
 * Converts a layout size in points to the pipeline's `resize` option in
 * whole bitmap pixels for a display with `displayScale` pixels per point
 * (`window.screen.displayScale`). Returns `undefined` unless the result is a
 * positive size. Spread a `fit` into the result for the other resize modes —
 * under `contain` and `center` the size is the box the bitmap fits in, not
 * necessarily its final size.
 * ```ts
 * useImage({ url, resize: resizeForLayout(240, 160, screen.displayScale) });
 * ```
 * `<PipelineImage>` needs none of this: it measures itself.
 */
export function resizeForLayout(
  width: number,
  height: number,
  displayScale: number,
): ResizeOptions | undefined {
  const pixelWidth = Math.round(width * displayScale);
  const pixelHeight = Math.round(height * displayScale);
  return pixelWidth > 0 && pixelHeight > 0
    ? { width: pixelWidth, height: pixelHeight }
    : undefined;
}
