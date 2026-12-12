import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { LoginPage } from './LoginPage';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function renderLogin() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>Dashboard home</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('LoginPage', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows field errors without sending a login request when the form is empty', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }));
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    // The page checks for an existing session (/auth/me), but must not try to log in.
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/login'))).toBe(false);
  });

  it('shows the server message for wrong credentials', async () => {
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/auth/me')
        ? jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } })
        : jsonResponse(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password' } }),
    );
    renderLogin();
    await userEvent.type(screen.getByLabelText('Email'), 'riya@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-pass1');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
  });

  it('navigates to the dashboard after a successful sign-in', async () => {
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/auth/me')
        ? jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } })
        : jsonResponse(200, { data: { id: 'u1', name: 'Riya', email: 'riya@example.com', role: 'admin' } }),
    );
    renderLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Use Admin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Dashboard home')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls.find(([u]) => String(u).endsWith('/auth/login'))!;
    expect(url).toBe('/api/auth/login');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include' });
  });

  it.each([
    [true, 'shows'],
    [false, 'hides'],
  ])('when the server reports registration=%s it %s the "Create an account" link', async (registration) => {
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/auth/options')
        ? jsonResponse(200, { data: { registration } })
        : jsonResponse(401, { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }),
    );
    renderLogin();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/auth/options'))).toBe(true));
    if (registration) {
      expect(await screen.findByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register');
    } else {
      // Give the options response time to render before asserting the link is absent.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole('link', { name: 'Create an account' })).not.toBeInTheDocument();
    }
  });
});
