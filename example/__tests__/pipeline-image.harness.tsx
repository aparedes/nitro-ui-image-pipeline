import { Platform } from 'nitro-ui-core';
import { describe, expect, fn, it, render, waitFor } from 'nitro-ui-harness';
import { PipelineImage, type ResizeFit } from 'nitro-ui-image-pipeline';
import { Activity } from 'react';

import { fitGeometry } from './fit-geometry';
import {
  CHECKER_URL,
  GRADIENT_URL,
  INVALID_URL,
  MISSING_URL,
} from './fixture-urls';

type Size = { width: number; height: number };

// `onLoad` is not one-shot (a view reports again when it reloads at a new
// size), so each test records the latest size and waits for it.
function probe() {
  let size: Size | undefined;
  return {
    onLoad: (width: number, height: number) => {
      size = { width, height };
    },
    size: () => size,
  };
}

const defined = (size: Size | undefined): Size => {
  if (size === undefined) throw new Error('The view has not loaded yet.');
  return size;
};

describe('PipelineImage', () => {
  it('loads at its laid-out size', async () => {
    const { onLoad, size } = probe();
    await render(
      <PipelineImage
        url={GRADIENT_URL}
        layout={{ width: 100, height: 50 }}
        onLoad={onLoad}
      />,
    );
    await waitFor(() => expect(size()).toBeDefined());
    // 100×50 points at whatever the display scale is: the bitmap keeps the
    // view's 2:1 shape and is at least one pixel per point.
    const loaded = defined(size());
    expect(loaded.width).toBe(loaded.height * 2);
    expect(loaded.width).toBeGreaterThanOrEqual(100);
  });

  it('an explicit resize overrides the measured size', async () => {
    const { onLoad, size } = probe();
    await render(
      <PipelineImage
        url={GRADIENT_URL}
        resize={{ width: 64, height: 32 }}
        layout={{ width: 100, height: 100 }}
        onLoad={onLoad}
      />,
    );
    await waitFor(() => expect(size()).toEqual({ width: 64, height: 32 }));
  });

  for (const fit of ['contain', 'stretch', 'center'] satisfies ResizeFit[]) {
    it(`derives fit from resizeMode: ${fit}`, async () => {
      const { onLoad, size } = probe();
      await render(
        <PipelineImage
          url={CHECKER_URL}
          resizeMode={fit}
          resize={{ width: 120, height: 80 }}
          layout={{ width: 100, height: 100 }}
          onLoad={onLoad}
        />,
      );
      await waitFor(() =>
        expect(size()).toEqual(fitGeometry(200, 200, 120, 80, fit)),
      );
    });
  }

  it("the resize's own fit wins over resizeMode", async () => {
    const { onLoad, size } = probe();
    await render(
      <PipelineImage
        url={CHECKER_URL}
        resizeMode="stretch"
        resize={{ width: 120, height: 80, fit: 'contain' }}
        layout={{ width: 100, height: 100 }}
        onLoad={onLoad}
      />,
    );
    await waitFor(() => expect(size()).toEqual({ width: 80, height: 80 }));
  });

  it('allowUpscale={false} keeps a small source at its size', async () => {
    const { onLoad, size } = probe();
    await render(
      <PipelineImage
        url={CHECKER_URL}
        resizeMode="contain"
        allowUpscale={false}
        resize={{ width: 600, height: 600 }}
        layout={{ width: 100, height: 100 }}
        onLoad={onLoad}
      />,
    );
    await waitFor(() => expect(size()).toEqual({ width: 200, height: 200 }));
  });

  it('loads again when the url changes', async () => {
    const onLoad = fn();
    const { rerender } = await render(
      <PipelineImage
        url={GRADIENT_URL}
        resize={{ width: 40, height: 40 }}
        layout={{ width: 40, height: 40 }}
        onLoad={onLoad}
      />,
    );
    await waitFor(() => expect(onLoad).toHaveBeenCalledTimes(1));
    await rerender(
      <PipelineImage
        url={CHECKER_URL}
        resize={{ width: 40, height: 40 }}
        layout={{ width: 40, height: 40 }}
        onLoad={onLoad}
      />,
    );
    await waitFor(() => expect(onLoad).toHaveBeenCalledTimes(2));
  });

  it('reports a failed load through onError', async () => {
    const onError = fn();
    await render(
      <PipelineImage
        url={INVALID_URL}
        layout={{ width: 40, height: 40 }}
        onError={onError}
      />,
    );
    await waitFor(() => expect(onError).toHaveBeenCalled(), {
      timeout: 10000,
    });
  }, 15000);

  it('tells onError why the load failed', async () => {
    const onError = fn();
    await render(
      <PipelineImage
        url={MISSING_URL}
        layout={{ width: 40, height: 40 }}
        onError={onError}
      />,
    );
    await waitFor(() =>
      expect(onError).toHaveBeenCalledWith(expect.stringContaining('404')),
    );
  });

  // Android only: there, NitroUI's navigation keeps the views of a covered
  // screen or an inactive tab attached and hides them, as <Activity> does. On
  // iOS it takes them out of the window.
  const onAndroid = Platform.OS === 'android' ? it : it.skip;
  onAndroid('releases its bitmap while it is hidden', async () => {
    const onLoad = fn();
    const screen = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <PipelineImage
          url={GRADIENT_URL}
          layout={{ width: 40, height: 40 }}
          onLoad={onLoad}
        />
      </Activity>
    );
    const { rerender } = await render(screen('visible'));
    await waitFor(() => expect(onLoad).toHaveBeenCalledTimes(1));
    await rerender(screen('hidden'));
    await new Promise<void>((resolve) => {
      setTimeout(() => resolve(), 500);
    });
    await rerender(screen('visible'));
    // It only loads again if it had let go of the bitmap.
    await waitFor(() => expect(onLoad).toHaveBeenCalledTimes(2));
  });

  it('does not load without a url', async () => {
    const onLoad = fn();
    const onError = fn();
    await render(
      <PipelineImage
        layout={{ width: 40, height: 40 }}
        onLoad={onLoad}
        onError={onError}
      />,
    );
    await new Promise<void>((resolve) => {
      setTimeout(() => resolve(), 500);
    });
    expect(onLoad).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });
});
