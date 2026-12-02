import { ImageLoader } from 'nitro-ui-renderer/hybrids';

import { NitroImagePipeline } from './specs/NitroImagePipeline.nitro';
import type { Options } from './types/Options';

/**
 * An {@linkcode ImageLoader} for the renderer's own `<Image>` that loads
 * `url` through the pipeline, for the places that take a loader rather than a
 * view — a tab bar image, a shared element:
 * ```tsx
 * const loader = createPipelineImageLoader(url, { cornerRadius: 24 });
 * <Image image={loader} layout={{ width: 80, height: 80 }} />
 * ```
 * The image is requested when a view showing it becomes visible and dropped
 * when it goes off screen. The loader keeps no copy of its own — the
 * pipeline's memory and disk caches make the next request cheap.
 *
 * A loader is not told the size of the view it loads for, so `options` are
 * in bitmap **pixels** and the image is decoded at its source size unless
 * {@linkcode Options.resize} says otherwise. Prefer `<PipelineImage>`, which
 * measures itself, wherever a view will do.
 */
export function createPipelineImageLoader(
  url: string,
  options?: Options,
): ImageLoader {
  return new ImageLoader(() => NitroImagePipeline.loadImage(url, options), {
    // The pipeline is the cache, and it has already decoded the bitmap.
    allowCaching: false,
    decodeOnLoad: false,
  });
}
