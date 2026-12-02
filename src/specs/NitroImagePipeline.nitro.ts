import { Android, iOS, type HybridObject } from 'nitro-core';
import type { Image } from 'nitro-ui-renderer/hybrids';

import type { Options } from '../types/Options';

export * from '#nitro/NitroImagePipeline';

/**
 * Loads, caches and processes images through one shared native pipeline
 * (Nuke on iOS, Coil on Android). Every member is static — there is nothing
 * to construct:
 * ```ts
 * const image = await NitroImagePipeline.loadImage(url, { blur: 8 });
 * ```
 *
 * @see {@linkcode NitroImagePipeline.loadImage}
 */
@iOS({
  language: 'swift',
  implementation: { className: 'HybridNitroImagePipeline' },
})
@Android({
  language: 'kotlin',
  implementation: { className: 'HybridNitroImagePipeline' },
})
export declare class NitroImagePipeline extends HybridObject {
  /**
   * Loads `url` through the pipeline. Besides `http(s)://`, `url` may be a
   * `file://` URL or a plain absolute path (read from the file system, cached
   * in memory only), a `data:` URL, or — on Android — a `content://` URI or
   * the name of a drawable resource.
   *
   * The result is the renderer's own {@linkcode Image}, so it can be passed
   * straight to `<Image image={…} />` or processed further.
   */
  static loadImage(url: string, options?: Options): Promise<Image>;
  /**
   * Warms the disk cache with the download for `url`, without decoding it.
   * Local sources (`file://`, paths, resources) have no download to warm it
   * with and are a no-op.
   */
  static preLoadImage(url: string): Promise<void>;
  /**
   * {@linkcode NitroImagePipeline.preLoadImage} for several URLs at once.
   */
  static preLoadImages(urls: string[]): Promise<void>;
  /**
   * Blurs an already-loaded image. `radius` is the standard deviation (sigma)
   * of the Gaussian in **source-image pixels**, the same unit as
   * {@linkcode Options.blur}.
   */
  static gaussianBlur(image: Image, radius: number): Promise<Image>;
  /**
   * Caps the in-memory cache of decoded bitmaps at `bytes`, evicting
   * least-recently-used entries immediately if it is currently larger. Pass
   * `0` to disable in-memory caching entirely (the disk cache still works).
   *
   * Defaults: 128 MB on iOS, 25% of the app's memory class on Android. The
   * cache trades RAM for instant re-display; lower it (or use
   * `cache: 'disk'` per request) in memory-constrained apps.
   */
  static setMemoryCacheLimit(bytes: number): void;
  /**
   * Empties the memory and disk caches.
   */
  static clearCache(): Promise<void>;
}
