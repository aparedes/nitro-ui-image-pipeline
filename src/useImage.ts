import type { Image } from 'nitro-ui-renderer/hybrids';
import { useEffect, useState } from 'react';

import { NitroImagePipeline } from './specs/NitroImagePipeline.nitro';
import type { CacheOption } from './types/CacheOption';
import type { CornerRadii } from './types/CornerRadii';
import type { ResizeOptions } from './types/ResizeOptions';

type Result =
  // Loading State
  | {
      image: undefined;
      error: undefined;
    }
  // Loaded state
  | {
      image: Image;
      error: undefined;
    }
  // Error state
  | {
      image: undefined;
      error: Error;
    };

const LOADING: Result = { image: undefined, error: undefined };

/**
 * A hook to asynchronously load an image from `url` through the pipeline
 * into memory.
 * @example
 * ```ts
 * const { image, error } = useImage({ url: 'https://example.com/photo.jpg' });
 * ```
 */
export function useImage({
  url,
  blur = 0,
  cornerRadius = 0,
  resize,
  cache,
  enabled = true,
}: {
  /**
   * The image to load: an `http(s)://`, `file://` or `data:` URL, or a plain
   * absolute path.
   */
  url: string;
  /**
   * Gaussian blur strength, as the standard deviation (sigma) of the blur in
   * source-image pixels (of the resized bitmap when `resize` is set). Matches
   * across iOS and Android.
   */
  blur?: number;
  /**
   * Corner radius in pixels of the loaded bitmap. Pass a single number for
   * uniform rounding, or per-corner radii (inline object literals are fine —
   * the hook compares the radii by value, not identity). Pair with `resize`
   * so the radii apply at the size you display instead of the source size.
   */
  cornerRadius?: number | CornerRadii;
  /**
   * Resize the bitmap into this box in pixels before blur/rounding —
   * aspect-fill + center-crop by default, or another `fit` (see
   * {@linkcode ResizeOptions}). Typically your display size in points
   * multiplied by the display scale — see `resizeForLayout`. Inline object
   * literals are fine.
   */
  resize?: ResizeOptions;
  cache?: CacheOption;
  /**
   * When `false`, no request is made and the result stays in the loading
   * state (or keeps the current image if `url` is unchanged) until it becomes
   * `true`. Use it to defer loading until inputs such as a layout size are
   * known.
   * @default true
   */
  enabled?: boolean;
}): Result {
  const [loaded, setLoaded] = useState({ url, result: LOADING });
  // Only reset to the loading state when the URL changes; for same-URL param
  // tweaks (blur/cornerRadius/cache) keep showing the current image until the
  // new variant resolves, to avoid flashing empty. This is done while rendering
  // because React then starts the render over, whereas an effect only runs
  // after the previous image was shown for the new URL.
  if (loaded.url !== url) setLoaded({ url, result: LOADING });

  // Split the option into primitives so an inline `{ topLeft: 24, ... }`
  // literal (new identity every render) doesn't re-trigger the effect.
  const isUniformRadius = typeof cornerRadius === 'number';
  const uniformRadius = isUniformRadius ? cornerRadius : 0;
  const {
    topLeft = 0,
    topRight = 0,
    bottomLeft = 0,
    bottomRight = 0,
  } = isUniformRadius ? {} : cornerRadius;
  const resizeWidth = resize?.width ?? 0;
  const resizeHeight = resize?.height ?? 0;
  const resizeFit = resize?.fit;
  const resizeAllowUpscale = resize?.allowUpscale;

  useEffect(() => {
    let cancelled = false;

    if (enabled) {
      (async () => {
        try {
          const result = await NitroImagePipeline.loadImage(url, {
            blur,
            cornerRadius: isUniformRadius
              ? uniformRadius
              : { topLeft, topRight, bottomLeft, bottomRight },
            resize:
              resizeWidth > 0 && resizeHeight > 0
                ? {
                    width: resizeWidth,
                    height: resizeHeight,
                    fit: resizeFit,
                    allowUpscale: resizeAllowUpscale,
                  }
                : undefined,
            cache,
          });

          if (!cancelled) {
            setLoaded({ url, result: { image: result, error: undefined } });
          }
        } catch (e) {
          const error = e instanceof Error ? e : new Error(`${e}`);
          if (!cancelled) {
            setLoaded({ url, result: { image: undefined, error: error } });
          }
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [
    url,
    blur,
    isUniformRadius,
    uniformRadius,
    topLeft,
    topRight,
    bottomLeft,
    bottomRight,
    resizeWidth,
    resizeHeight,
    resizeFit,
    resizeAllowUpscale,
    cache,
    enabled,
  ]);

  return loaded.result;
}
