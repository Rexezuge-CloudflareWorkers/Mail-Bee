// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceError } from '@rexezuge/errors';
import { configureClassMerge } from '@rexezuge/web';
import { twMerge } from 'tailwind-merge';

const state = vi.hoisted(() => ({
  current: { user: null, loading: false, error: null, reload: () => {} } as Record<string, unknown>,
  applications: [] as Array<Record<string, unknown>>,
  messageApplicationId: null as string | null,
  messages: [] as Array<Record<string, unknown>>,
  openMessages: vi.fn(),
  closeMessages: vi.fn(),
  loadMoreMessages: vi.fn(),
  deleteApplication: vi.fn(),
  authorize: vi.fn(),
  startMonitoring: vi.fn(),
  stopMonitoring: vi.fn(),
}));

vi.mock('@rexezuge/web', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@rexezuge/web')>()),
  useCurrentUser: () => state.current,
}));
vi.mock('./lib/api', () => ({ apiClient: {}, api: {} }));
vi.mock('./hooks/useApplications', () => ({
  useApplications: () => ({
    applications: state.applications,
    loading: false,
    busy: false,
    busyId: null,
    deleteApplication: state.deleteApplication,
    authorize: state.authorize,
    startMonitoring: state.startMonitoring,
    stopMonitoring: state.stopMonitoring,
    createApplication: vi.fn(async () => true),
  }),
}));
vi.mock('./hooks/useForwardedMessages', () => ({
  useForwardedMessages: () => ({
    applicationId: state.messageApplicationId,
    messages: state.messages,
    loading: false,
    loadingMore: false,
    nextCursor: undefined,
    open: state.openMessages,
    close: state.closeMessages,
    loadMore: state.loadMoreMessages,
  }),
}));
vi.mock('./hooks/useNotice', () => ({ useNotice: () => ({ notice: null, showNotice: () => {} }) }));

import App from './App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class TestError extends ServiceError {}

let container: HTMLElement;
let root: Root;

function mount(node: ReactNode) {
  act(() => root.render(node));
}

function buttonWithText(text: string, rootNode: ParentNode = document): HTMLButtonElement {
  const button = [...rootNode.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === text);
  if (!button) throw new Error(`button not found: ${text}`);
  return button;
}

function click(button: HTMLElement) {
  act(() => button.click());
}

function mailbox(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  return {
    applicationId: '11111111-1111-4111-8111-111111111111',
    displayName: 'Personal inbox',
    providerId: 'google-gmail',
    providerEmail: 'inbox@example.com',
    status: 'connected',
    connectionMethod: 'oauth2',
    forwardingDestination: 'email',
    watchStatus: 'active',
    watchExpiresAt: nowSeconds + 6 * 86_400,
    lastSummaryAt: nowSeconds - 120,
    createdAt: nowSeconds - 86_400,
    updatedAt: nowSeconds,
    ...overrides,
  };
}

function signedIn() {
  state.current = { user: { email: 'me@example.com' }, loading: false, error: null, reload: vi.fn() };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.applications = [];
  state.messages = [];
  state.messageApplicationId = null;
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
    const retry = buttonWithText('Retry', container);
    act(() => retry.click());
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('renders the signed-in dashboard with the user email', () => {
    signedIn();
    mount(<App />);
    expect(container.textContent).toContain('me@example.com');
    expect(container.textContent).toContain('Your mailboxes');
    expect(container.textContent).toContain('No mailboxes yet');
  });

  it('opens the connect dialog on demand, with a show/hide secret toggle', () => {
    signedIn();
    mount(<App />);
    expect(document.querySelector('#clientSecret')).toBeNull();

    click(buttonWithText('Connect mailbox'));
    expect(document.body.textContent).toContain('Use your own OAuth2 client');
    const secret = document.querySelector<HTMLInputElement>('#clientSecret');
    expect(secret?.type).toBe('password');

    click(document.querySelector<HTMLButtonElement>('[aria-label="Show client secret"]')!);
    expect(document.querySelector<HTMLInputElement>('#clientSecret')?.type).toBe('text');

    click(document.querySelector<HTMLButtonElement>('[aria-label="Close connect mailbox dialog"]')!);
    expect(document.querySelector('#clientSecret')).toBeNull();
  });

  it('derives one primary action per mailbox state and shows readable activity', () => {
    signedIn();
    const active = mailbox({ applicationId: '22222222-2222-4222-8222-222222222222', displayName: 'Work inbox' });
    state.applications = [
      mailbox({
        applicationId: '11111111-1111-4111-8111-111111111111',
        displayName: 'Draft inbox',
        status: 'draft',
        watchStatus: undefined,
        providerEmail: null,
      }),
      active,
    ];
    state.messageApplicationId = '22222222-2222-4222-8222-222222222222';
    state.messages = [
      {
        processedMessageId: 'pm-1',
        applicationId: '22222222-2222-4222-8222-222222222222',
        providerId: 'google-gmail',
        providerMessageId: 'provider-message-1',
        status: 'summarized',
        subject: 'Invoice ready',
        sender: 'Billing <billing@example.com>',
        telegramStatus: 'sent',
        createdAt: Math.floor(Date.now() / 1000) - 120,
      },
    ];
    mount(<App />);

    expect(container.textContent).toContain('Needs authorization');
    expect(container.textContent).toContain('Monitoring');
    expect(buttonWithText('Authorize', container)).toBeDefined();
    expect(buttonWithText('Stop monitoring', container)).toBeDefined();
    expect(container.textContent).not.toContain('Start monitoring');
    // Seconds-based API timestamps render as recent relative times, not 1970.
    expect(container.textContent).toContain('2m ago');
    expect(container.textContent).toContain('Invoice ready');
    expect(container.textContent).toContain('Billing <billing@example.com>');
    expect(container.textContent).toContain('Telegram sent');
    expect(container.textContent).not.toContain('1970');

    click([...container.querySelectorAll('button')].find((button) => button.textContent?.includes('Activity'))!);
    expect(state.openMessages).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
  });

  it('filters mailboxes by status and clears back to all', () => {
    signedIn();
    state.applications = [mailbox()];
    mount(<App />);
    expect(container.textContent).toContain('Personal inbox');

    click(buttonWithText('Errors', container));
    expect(container.textContent).not.toContain('Personal inbox');
    expect(container.textContent).toContain('No mailboxes match Errors');

    click(buttonWithText('Clear filters', container));
    expect(container.textContent).toContain('Personal inbox');
  });

  it('confirms deletion in a dialog naming the mailbox before deleting', () => {
    signedIn();
    state.applications = [mailbox()];
    mount(<App />);

    click(buttonWithText('Delete', container));
    expect(document.body.textContent).toContain('Delete mailbox “Personal inbox”?');
    expect(state.deleteApplication).not.toHaveBeenCalled();

    click(buttonWithText('Delete mailbox'));
    expect(state.deleteApplication).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
  });

  it('keeps the border and the focus ring on the kit controls once Tailwind merging is registered', () => {
    // `main.tsx` registers `twMerge` at startup; the dashboard must still render `border` beside `border-[var(--c)]`
    // and the focus ring beside its arbitrary colour.
    configureClassMerge(twMerge);
    try {
      signedIn();
      state.applications = [mailbox()];
      mount(<App />);
      click(buttonWithText('Connect mailbox', container));

      const input = document.querySelector('input');
      const inputClasses = input?.className.split(/\s+/) ?? [];
      expect(inputClasses).toContain('border');
      expect(inputClasses).toContain('border-[var(--color-border)]');
      const submit = document.querySelector('button[type="submit"]');
      const buttonClasses = submit?.className.split(/\s+/) ?? [];
      expect(buttonClasses).toContain('focus-visible:ring-2');
      expect(buttonClasses).toContain('focus-visible:ring-[var(--color-accent)]');
      const card = container.querySelector('div.rounded-xl');
      expect(card?.className.split(/\s+/)).toContain('border');
      expect(card?.className).toContain('border-[var(--color-border)]');
    } finally {
      configureClassMerge(null);
    }
  });
});
