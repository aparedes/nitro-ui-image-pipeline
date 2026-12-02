import { Android, iOS } from 'nitro-core';
import type { View } from 'nitro-ui-renderer/hybrids';

import type { CacheOption } from '../types/CacheOption';
import type { CornerRadii } from '../types/CornerRadii';
import type { ResizeFit } from '../types/ResizeFit';
import type { ResizeOptions } from '../types/ResizeOptions';

export * from '#nitro/PipelineImageView';

/**
 * The native view behind `PipelineImage`: an image view that loads its own
 * image through the pipeline. The request starts when the view is in a
 * window and has a size — at that size, in device pixels — and is cancelled,
 * and the bitmap released, when the view leaves the window. Property changes
 * are applied together in `afterUpdate()`.
 *
 * Unlike {@linkcode ResizeOptions}, which is in bitmap pixels, `blur` and
 * `cornerRadius` here are in **points**: the view converts them with its
 * display scale.
 */
@iOS({
  language: 'swift',
  implementation: { className: 'HybridPipelineImageView' },
})
@Android({
  language: 'kotlin',
  implementation: { className: 'HybridPipelineImageView' },
})
export declare class PipelineImageView extends View {
  public constructor();

  /** The image to load, or `undefined` to show nothing. */
  url: string | undefined;
  /** Gaussian blur sigma in points. `0` disables the blur. */
  blur: number;
  /** Corner radius in points, uniform or per corner, baked into the bitmap. */
  bitmapCornerRadius: number | CornerRadii | undefined;
  /** Which caches the load may use — see {@linkcode CacheOption}. */
  cache: CacheOption | undefined;
  /**
   * How the bitmap is fitted to the view, and how the view draws it — see
   * {@linkcode ResizeFit}.
   */
  resizeMode: ResizeFit;
  /** `false` never produces a bitmap larger than the source. */
  allowUpscale: boolean;
  /**
   * An explicit bitmap size in pixels, instead of the view's measured size.
   * Its own `fit`/`allowUpscale`, when set, win over the view's.
   */
  resize: ResizeOptions | undefined;

  /**
   * Sets the one callback told when the view displays a loaded image, with
   * that bitmap's size in pixels. Replaces the previous callback; `undefined`
   * removes it.
   */
  setOnLoad(
    callback: ((width: number, height: number) => void) | undefined,
  ): void;
  /**
   * Sets the one callback told when a load fails, with the error's message.
   * A load cancelled by the view leaving the window is not a failure.
   * Replaces the previous callback; `undefined` removes it.
   */
  setOnError(callback: ((message: string) => void) | undefined): void;
}
