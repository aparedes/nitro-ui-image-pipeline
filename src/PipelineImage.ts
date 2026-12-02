import {
  registerView,
  type SharedViewProps,
  viewPropsSetters,
} from 'nitro-ui-renderer';

import { PipelineImageView } from './specs/PipelineImageView.nitro';
import type { CacheOption } from './types/CacheOption';
import type { CornerRadii } from './types/CornerRadii';
import type { ResizeFit } from './types/ResizeFit';
import type { ResizeOptions } from './types/ResizeOptions';

/**
 * The instance `<PipelineImage>` exposes through its `ref`: the native view.
 */
export type PipelineImageRef = PipelineImageView;

/** Props for a {@linkcode PipelineImage}. */
export interface PipelineImageProps extends Omit<SharedViewProps, 'children'> {
  /**
   * The image to load through the pipeline: an `http(s)://`, `file://` or
   * `data:` URL, or a plain absolute path. `undefined` shows nothing.
   *
   * Changing it clears the view until the new image has loaded, so a
   * recycled list cell never shows its previous content.
   */
  url?: string;
  /**
   * Gaussian blur sigma in **points** (density-independent). Unlike
   * `useImage`/`loadImage`, where it is bitmap pixels, the view multiplies it
   * by its display scale so the same value looks the same on every device.
   * @default 0
   */
  blur?: number;
  /**
   * Corner radius in **points** — a single number or per-corner radii —
   * baked into the bitmap at the display size. Inline object literals are
   * fine: the native view compares the radii by value.
   *
   * This rounds the pixels of the image. `style.cornerRadius` rounds the view
   * instead, and is the cheaper of the two when a uniform radius is all you
   * need.
   * @default undefined (square corners)
   */
  cornerRadius?: number | CornerRadii;
  /**
   * Which caches the load may use — see {@linkcode CacheOption}.
   * @default undefined (memory and disk)
   */
  cache?: CacheOption;
  /**
   * How the image is fitted to the view — see {@linkcode ResizeFit}. One
   * value drives both the bitmap the pipeline produces and how the view
   * draws it, so `contain` decodes an aspect-fitted bitmap (no crop, no
   * padding) instead of a center-cropped one the view then letterboxes.
   * @default 'cover'
   */
  resizeMode?: ResizeFit;
  /**
   * `false` never enlarges a source smaller than the view when the **bitmap**
   * is produced — see {@linkcode ResizeOptions.allowUpscale}. The view still
   * draws that bitmap per `resizeMode`, so `cover`/`contain`/`stretch` scale
   * it up on screen; `center` shows it at its natural size.
   * @default true
   */
  allowUpscale?: boolean;
  /**
   * An explicit bitmap size in **pixels**, overriding the size measured from
   * the view. Rarely needed — without it the view loads at its laid-out size
   * × display scale, and loads again when that size changes. Its own
   * `fit`/`allowUpscale`, when set, win over the props above.
   * @default undefined (measure the view)
   */
  resize?: ResizeOptions;
  /**
   * Called when the view displays a loaded image, with the size of that
   * bitmap in **pixels**.
   *
   * The bitmap itself stays native. Use `useImage`/`loadImage` when you need
   * the `Image` object.
   *
   * This reports "the view is now showing this image", not a one-shot event:
   * a recycled cell reports again when it comes back on screen, and so does a
   * view whose size changed. Memory-cache hits report too.
   * @default undefined
   */
  onLoad?: (width: number, height: number) => void;
  /**
   * Called when the load fails, with the underlying error's message. A load
   * cancelled by the view going off screen is not a failure and does not
   * call this.
   * @default undefined (failures are silent)
   */
  onError?: (message: string) => void;
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    PipelineImage: { view: PipelineImageView; props: PipelineImageProps };
  }
}

/**
 * An image view that loads its own image through the pipeline, natively.
 *
 * The request starts when the view is on screen and laid out, at exactly the
 * size it is displayed at, and is cancelled — and the bitmap released — when
 * it goes off screen, so off-screen list cells stop costing memory. Nothing
 * runs in JavaScript per image after the props are set, unless `onLoad` or
 * `onError` are.
 *
 * Give it a size through `layout`; it has no intrinsic one.
 * ```tsx
 * <PipelineImage
 *   url="https://example.com/photo.jpg"
 *   cornerRadius={12}
 *   layout={{ width: 240, height: 160 }}
 * />
 * ```
 */
export const PipelineImage = registerView(
  'PipelineImage',
  () => new PipelineImageView(),
  {
    ...viewPropsSetters,
    url: (view, url) => {
      view.url = url;
    },
    blur: (view, blur) => {
      view.blur = blur ?? 0;
    },
    cornerRadius: (view, cornerRadius) => {
      view.bitmapCornerRadius = cornerRadius;
    },
    cache: (view, cache) => {
      view.cache = cache;
    },
    resizeMode: (view, resizeMode) => {
      view.resizeMode = resizeMode ?? 'cover';
    },
    allowUpscale: (view, allowUpscale) => {
      view.allowUpscale = allowUpscale ?? true;
    },
    resize: (view, resize) => {
      view.resize = resize;
    },
    onLoad: (view, onLoad) => {
      view.setOnLoad(onLoad);
    },
    onError: (view, onError) => {
      view.setOnError(onError);
    },
  },
);
