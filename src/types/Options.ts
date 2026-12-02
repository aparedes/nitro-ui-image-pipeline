import type { CacheOption } from './CacheOption';
import type { CornerRadii } from './CornerRadii';
import type { ResizeOptions } from './ResizeOptions';

/**
 * What the pipeline does to an image it loads. Every value is in **pixels of
 * the bitmap** it applies to — see `PipelineImage` for the point-based
 * equivalent a view uses.
 */
export interface Options {
  /**
   * Gaussian blur strength, given as the standard deviation (sigma) of the
   * blur in **source-image pixels**. The same value on the same source image
   * produces the same result on iOS and Android.
   *
   * When {@linkcode resize} is set, the blur runs after resizing, so sigma is
   * in pixels of the resized bitmap instead.
   *
   * @default 0 (no blur)
   */
  blur?: number;
  /**
   * Which caches the request may use — see {@linkcode CacheOption}.
   * @default undefined (memory and disk)
   */
  cache?: CacheOption;
  /**
   * Corner radius baked into the loaded bitmap, in **pixels of that bitmap**.
   * Pass a single number to round all four corners uniformly, or a
   * {@linkcode CornerRadii} object to round each corner independently (e.g. a
   * "ticket" shape with larger bottom corners).
   *
   * Without {@linkcode resize} the radius applies to the full-resolution
   * source image, so on a large photo displayed small the rounding shrinks
   * along with it. To get corners sized for your layout, pass `resize` with
   * your display size in pixels (points × screen scale) — the radii then
   * apply to that final bitmap, 1:1 with what you see.
   *
   * @default 0 (square corners)
   */
  cornerRadius?: number | CornerRadii;
  /**
   * Resize the image into this box in pixels — aspect-fill + center-crop by
   * default, or another `ResizeFit` — before `blur` and
   * `cornerRadius` are applied. Besides making `cornerRadius` predictable,
   * this avoids decoding and processing full-resolution bitmaps you only
   * display small.
   *
   * @default undefined (keep the source size)
   */
  resize?: ResizeOptions;
}
