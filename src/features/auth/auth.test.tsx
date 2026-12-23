import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/errors';
import { createTestApi, renderSignedIn, renderWithProviders, TEST_USERS } from '../../test/utils';
import { LoginPage, RegisterPage } from './index';

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="location">{pathname + search}</p>;
}

const authRoutes = (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/app/*" element={<Where />} />
    <Route path="*" element={<Where />} />
  </Routes>
);

describe('LoginPage', () => {
  it('validates email and password inline before submitting', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/login' });

    await user.type(screen.getByLabelText(/Email/), 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const emailInput = screen.getByLabelText(/Email/);
    const passwordInput = screen.getByLabelText(/Password/);
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    expect(passwordInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
  });

  it('displays API error on invalid credentials', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/login' });

    await user.type(screen.getByLabelText(/Email/), TEST_USERS.dev.email);
    await user.type(screen.getByLabelText(/Password/), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  });

  it('signs in and redirects to a safe ?next= path', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/login?next=%2Fapp%2Fsessions' });

    await user.type(screen.getByLabelText(/Email/), TEST_USERS.dev.email);
    await user.type(screen.getByLabelText(/Password/), TEST_USERS.dev.password);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByTestId('location')).toHaveTextContent('/app/sessions');
  });

  it('blocks unsafe protocol-relative ?next=//evil.com and falls back to /app', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/login?next=%2F%2Fevil.com' });

    await user.type(screen.getByLabelText(/Email/), TEST_USERS.dev.email);
    await user.type(screen.getByLabelText(/Password/), TEST_USERS.dev.password);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByTestId('location')).toHaveTextContent('/app');
  });

  it.each(['https://evil.com', '/\\evil.com', '/\t/evil.com'])(
    'blocks unsafe ?next=%s and falls back to /app',
    async (unsafeNext) => {
      await renderSignedIn(authRoutes, 'dev', {
        route: `/login?next=${encodeURIComponent(unsafeNext)}`,
      });
      expect(await screen.findByTestId('location')).toHaveTextContent('/app');
    },
  );

  it('preserves safe ?next= on the Create account link', () => {
    renderWithProviders(authRoutes, { route: '/login?next=%2Fapp%2Fsessions' });
    expect(screen.getByRole('link', { name: 'Create account' })).toHaveAttribute(
      'href',
      '/register?next=%2Fapp%2Fsessions',
    );
  });

  it('redirects already authenticated users to safe next or /app', async () => {
    await renderSignedIn(authRoutes, 'dev', { route: '/login?next=%2Fapp%2Fcv' });
    expect(await screen.findByTestId('location')).toHaveTextContent('/app/cv');
  });

  it('allows one-click demo access in mock mode', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/login' });

    await user.click(screen.getByRole('button', { name: 'Enter App (Mock)' }));
    expect(await screen.findByTestId('location')).toHaveTextContent('/app');
  });
});

describe('RegisterPage', () => {
  it('validates fullName, email, and password min length inline', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/register' });

    await user.type(screen.getByLabelText(/Email/), 'bad-email');
    await user.type(screen.getByLabelText(/Password/), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByLabelText(/Full name/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Email/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText(/Password/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Enter your full name.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Password needs at least 8 bytes.')).toBeInTheDocument();
  });

  it('rejects passwords missing uppercase, number, symbol, or containing spaces', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/register' });

    await user.type(screen.getByLabelText(/Full name/), 'Ada Lovelace');
    await user.type(screen.getByLabelText(/Email/), 'ada@example.com');
    await user.type(screen.getByLabelText(/Password/), 'abcd1234');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByLabelText(/Password/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Password needs an uppercase letter, a number, and a symbol.')).toBeInTheDocument();
  });

  it('displays API error when email is already registered', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/register' });

    await user.type(screen.getByLabelText(/Full name/), 'Dev User');
    await user.type(screen.getByLabelText(/Email/), TEST_USERS.dev.email);
    await user.type(screen.getByLabelText(/Password/), 'Password123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That email is already registered.');
  });

  it('registers a new candidate and redirects to safe next or /app', async () => {
    const user = userEvent.setup();
    renderWithProviders(authRoutes, { route: '/register?next=%2Fapp%2Fnew' });

    await user.type(screen.getByLabelText(/Full name/), 'Grace Hopper');
    await user.type(screen.getByLabelText(/Email/), 'grace@example.com');
    await user.type(screen.getByLabelText(/Password/), 'Compiler123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByTestId('location')).toHaveTextContent('/app/new');
  });

  it('redirects already authenticated users away from /register', async () => {
    await renderSignedIn(authRoutes, 'dev', { route: '/register?next=%2F%2Fevil.com' });
    expect(await screen.findByTestId('location')).toHaveTextContent('/app');
  });

  it('redirects to /login with notice when ACCOUNT_CREATED_LOGIN_FAILED occurs on register', async () => {
    const user = userEvent.setup();
    const { api } = createTestApi();
    api.auth.register = async () => {
      throw new ApiError(
        'INTERNAL',
        'Your account was created, but automatic sign-in failed.',
        'ACCOUNT_CREATED_LOGIN_FAILED',
      );
    };
    renderWithProviders(authRoutes, { route: '/register', api });

    await user.type(screen.getByLabelText(/Full name/), 'Ada Lovelace');
    await user.type(screen.getByLabelText(/Email/), 'ada@example.com');
    await user.type(screen.getByLabelText(/Password/), 'Compiler123!');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('heading', { name: 'Sign in to MockTerm' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/account was created.*sign in below/i);
    expect(screen.getByLabelText(/Email/)).toHaveValue('ada@example.com');
  });
});
