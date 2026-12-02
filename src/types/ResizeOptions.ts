import type { ResizeFit } from './ResizeFit';

/**
 * Target bitmap size in pixels. By default the image is scaled to fill this
 * size and center-cropped (like CSS `object-fit: cover`), upscaling if
 * needed, so the result is exactly `width` × `height` pixels; {@linkcode fit}
 * selects the other resize modes.
 */
export interface ResizeOptions {
  width: number;
  height: number;
  /**
   * How the source is fitted into `width` × `height` — see
   * {@linkcode ResizeFit} for the size each mode produces.
   * @default 'cover'
   */
  fit?: ResizeFit;
  /**
   * `false` never enlarges the source: the scale is clamped to at most 1 for
   * `cover`, `contain` and `stretch`, so a source smaller than the box keeps
   * its own size (and, under `cover`, is only cropped to the box). No effect
   * on `center`, which never scales.
   * @default true
   */
  allowUpscale?: boolean;
}
