import { describe, expect, it, render, waitFor } from 'nitro-ui-harness';
import { useImage } from 'nitro-ui-image-pipeline';
import { useEffect, useState } from 'react';

import {
  CHECKER_URL,
  GRADIENT_URL as VALID_URL,
  INVALID_URL,
} from './fixture-urls';

type State = 'loading' | 'loaded' | 'error';

function TestComponent({
  url,
  enabled,
  onState,
}: {
  url: string;
  enabled?: boolean;
  onState: (state: State, url: string) => void;
}) {
  const result = useImage({ url, enabled });
  const state: State = result.error
    ? 'error'
    : result.image
      ? 'loaded'
      : 'loading';
  useEffect(() => {
    onState(state, url);
  }, [onState, state, url]);
  return null;
}

function EnabledAfterDelay({
  url,
  onState,
}: {
  url: string;
  onState: (state: State) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setEnabled(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return <TestComponent url={url} enabled={enabled} onState={onState} />;
}

// Records every state the hook goes through, in order.
function recorder() {
  const states: State[] = [];
  return { states, onState: (state: State) => void states.push(state) };
}

describe('useImage hook', () => {
  it('starts in loading state', async () => {
    const { states, onState } = recorder();
    await render(<TestComponent url={VALID_URL} onState={onState} />);
    expect(states[0]).toBe('loading');
  });

  it('transitions to loaded state', async () => {
    const { states, onState } = recorder();
    await render(<TestComponent url={VALID_URL} onState={onState} />);
    await waitFor(() => expect(states).toContain('loaded'));
  });

  it('transitions to error state for invalid URL', async () => {
    const { states, onState } = recorder();
    await render(<TestComponent url={INVALID_URL} onState={onState} />);
    // A failed DNS lookup for a `.invalid` host can take a cold CI simulator
    // longer than waitFor's default to report.
    await waitFor(() => expect(states).toContain('error'), { timeout: 10000 });
  }, 15000);

  it('never shows the previous image under a new url', async () => {
    const commits: string[] = [];
    const onState = (state: State, url: string) =>
      void commits.push(`${url} ${state}`);
    const { rerender } = await render(
      <TestComponent url={VALID_URL} onState={onState} />,
    );
    await waitFor(() => expect(commits).toContain(`${VALID_URL} loaded`));
    await rerender(<TestComponent url={CHECKER_URL} onState={onState} />);
    await waitFor(() => expect(commits).toContain(`${CHECKER_URL} loaded`));
    expect(commits).toEqual([
      `${VALID_URL} loading`,
      `${VALID_URL} loaded`,
      `${CHECKER_URL} loading`,
      `${CHECKER_URL} loaded`,
    ]);
  });

  it('does not load while enabled is false', async () => {
    const { states, onState } = recorder();
    await render(
      <TestComponent url={VALID_URL} enabled={false} onState={onState} />,
    );
    await new Promise<void>((resolve) => {
      setTimeout(() => resolve(), 1500);
    });
    expect(states).toEqual(['loading']);
  });

  it('loads once enabled flips to true', async () => {
    const { states, onState } = recorder();
    await render(<EnabledAfterDelay url={VALID_URL} onState={onState} />);
    await waitFor(() => expect(states).toContain('loaded'));
  });
});
