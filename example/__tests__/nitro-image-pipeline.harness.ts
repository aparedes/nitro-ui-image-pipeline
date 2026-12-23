import { beforeAll, describe, expect, it } from 'nitro-ui-harness';
import { NitroImagePipeline, type Options } from 'nitro-ui-image-pipeline';

import {
  CHECKER_URL,
  gradientOnceUrl,
  GRADIENT_URL as VALID_URL,
  INVALID_URL,
} from './fixture-urls';

describe('NitroImagePipeline', () => {
  beforeAll(async () => {
    await NitroImagePipeline.clearCache();
  });

  it('loads an image from a valid URL', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL);
    expect(image).toBeDefined();
  });

  it('applies blur option', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, { blur: 5 });
    expect(image).toBeDefined();
  });

  it('applies a large blur without throwing', async () => {
    // sigma is unbounded now; Android used to reject anything over 25.
    const image = await NitroImagePipeline.loadImage(VALID_URL, { blur: 40 });
    expect(image).toBeDefined();
  });

  it('applies cornerRadius option', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      cornerRadius: 10,
    });
    expect(image).toBeDefined();
  });

  it('resizes to the exact requested pixel size', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      resize: { width: 120, height: 80 },
    });
    expect(image.width).toBe(120);
    expect(image.height).toBe(80);
  });

  it('upscales smaller sources when resizing', async () => {
    // Source is 200×200; aspect-fill must upscale to cover 300×400.
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      resize: { width: 300, height: 400 },
    });
    expect(image.width).toBe(300);
    expect(image.height).toBe(400);
  });

  it('applies cornerRadius in resized-bitmap pixels', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      resize: { width: 120, height: 80 },
      cornerRadius: {
        topLeft: 12,
        topRight: 12,
        bottomLeft: 40,
        bottomRight: 40,
      },
    });
    expect(image.width).toBe(120);
    expect(image.height).toBe(80);
  });

  it('respects cache: none', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      cache: 'none',
    });
    expect(image).toBeDefined();
  });

  it('respects cache: disk', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      cache: 'disk',
    });
    expect(image).toBeDefined();
  });

  it('respects cache: memory', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL, {
      cache: 'memory',
    });
    expect(image).toBeDefined();
  });

  it('keeps a full-screen bitmap in the memory cache', async () => {
    // 15 MB, the size of an iPhone Pro Max screen. The server answers this url
    // once, so the second load fails unless the cache kept the bitmap. Nuke's
    // default refuses anything over a tenth of the cache's limit (13.4 MB).
    const url = gradientOnceUrl();
    const options: Options = {
      cache: 'memory',
      resize: { width: 1320, height: 2868 },
    };
    await NitroImagePipeline.loadImage(url, options);
    const again = await NitroImagePipeline.loadImage(url, options);
    expect(again.width).toBe(1320);
    expect(again.height).toBe(2868);
  }, 15000);

  it('preloads a single image', async () => {
    await expect(
      NitroImagePipeline.preLoadImage(VALID_URL),
    ).resolves.toBeUndefined();
  });

  it('preloads multiple images', async () => {
    const urls = [VALID_URL, CHECKER_URL];
    await expect(
      NitroImagePipeline.preLoadImages(urls),
    ).resolves.toBeUndefined();
  });

  it('applies gaussian blur to a loaded image', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL);
    const blurred = await NitroImagePipeline.gaussianBlur(image, 3);
    expect(blurred).toBeDefined();
  });

  it('keeps the source dimensions when blurring', async () => {
    const image = await NitroImagePipeline.loadImage(VALID_URL);
    // A sigma this wide used to make Android blur a downscaled copy; the
    // result has to come back at the original size on both platforms.
    const blurred = await NitroImagePipeline.gaussianBlur(image, 30);
    expect(blurred.width).toBe(image.width);
    expect(blurred.height).toBe(image.height);
  });

  it('sets a memory cache limit without throwing', () => {
    expect(() =>
      NitroImagePipeline.setMemoryCacheLimit(32 * 1024 * 1024),
    ).not.toThrow();
    // 0 disables in-memory caching; loads must still work through it.
    expect(() => NitroImagePipeline.setMemoryCacheLimit(0)).not.toThrow();
  });

  it('loads images with the memory cache disabled', async () => {
    NitroImagePipeline.setMemoryCacheLimit(0);
    const image = await NitroImagePipeline.loadImage(VALID_URL);
    expect(image).toBeDefined();
    NitroImagePipeline.setMemoryCacheLimit(128 * 1024 * 1024);
  });

  it('rejects a negative memory cache limit', () => {
    expect(() => NitroImagePipeline.setMemoryCacheLimit(-1)).toThrow();
  });

  it('clears cache without throwing', async () => {
    await expect(NitroImagePipeline.clearCache()).resolves.toBeUndefined();
  });

  it('rejects with an error for an invalid URL', async () => {
    await expect(NitroImagePipeline.loadImage(INVALID_URL)).rejects.toThrow();
  });
});
