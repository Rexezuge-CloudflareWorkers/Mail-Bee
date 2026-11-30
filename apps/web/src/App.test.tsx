// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '@rexezuge/errors';

const state = vi.hoisted(() => ({
  current: { user: null, loading: false, error: null, reload: () => {} } as Record<string, unknown>,
}));

vi.mock('@rexezuge/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rexezuge/web')>()),
  useCurrentUser: () => state.current,
}));
vi.mock('./lib/api', () => ({ apiClient: {}, api: {} }));
vi.mock('./hooks/useApplications', () => ({
  useApplications: () => ({ applications: [], loading: false, busy: false }),
}));
vi.mock('./hooks/useForwardedMessages', () => ({ useForwardedMessages: () => ({ applicationId: null, messages: [], loading: false }) }));
vi.mock('./hooks/useNotice', () => ({ useNotice: () => ({ notice: null, showNotice: () => {} }) }));

import App from './App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class TestError extends ServiceError {}

let container: HTMLElement;
let root: Root;

function mount(node: ReactNode) {
  act(() => root.render(node));
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('App session gate', () => {
  it('shows the loading state while the user loads', () => {
    state.current = { user: null, loading: true, error: null, reload: vi.fn() };
    mount(<App />);
    expect(container.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe('Loading…');
    expect(container.textContent).not.toContain('Access required');
  });

  it.each([401, 403])('shows the sign-in prompt only for a %i', (status) => {
    state.current = { user: null, loading: false, error: new TestError(status, 'Err', 'no'), reload: vi.fn() };
    mount(<App />);
    expect(container.textContent).toContain('Access required');
    expect(container.textContent).toContain('Authenticate with Cloudflare Zero Trust');
    expect(container.textContent).not.toContain('Retry');
  });

  it.each([500, 503, 0])('shows a retry screen, not the sign-in prompt, for a %i', (status) => {
    const reload = vi.fn();
    state.current = { user: null, loading: false, error: new TestError(status, 'Err', 'boom'), reload };
    mount(<App />);
    expect(container.textContent).not.toContain('Access required');
    expect(container.textContent).toContain('Unable to load your account.');
    const retry = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Retry');
    expect(retry).toBeDefined();
    act(() => retry?.click());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('renders the signed-in dashboard with the user email', () => {
    state.current = { user: { email: 'me@example.com' }, loading: false, error: null, reload: vi.fn() };
    mount(<App />);
    expect(container.textContent).toContain('me@example.com');
    expect(container.textContent).toContain('Your mailboxes');
  });
});
