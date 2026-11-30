import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderSignedIn, renderWithProviders } from '../../test/utils';
import LandingPage from './index';

describe('LandingPage', () => {
  it('renders the terminal hero, prompt, cursor, and key features', () => {
    const { container } = renderWithProviders(<LandingPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: /mockterm — technical interview simulator/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/mockterm --interactive/i)).toBeInTheDocument();
    expect(container.querySelector('.term-cursor')).toBeInTheDocument();

    expect(screen.getByText('PERSONALIZED / TOPIC / JD')).toBeInTheDocument();
    expect(screen.getByText('Streaming feedback & RAG citations')).toBeInTheDocument();
    expect(screen.getByText('Skill-by-skill report')).toBeInTheDocument();
    expect(screen.getByText('CV gap & rewrite suggestions')).toBeInTheDocument();
  });

  it('shows Get started and Sign in links for anonymous visitors', () => {
    renderWithProviders(<LandingPage />);

    const getStarted = screen.getByRole('link', { name: 'Get started' });
    const signIn = screen.getByRole('link', { name: 'Sign in' });

    expect(getStarted).toHaveAttribute('href', '/register');
    expect(signIn).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: 'Open /app' })).not.toBeInTheDocument();
  });

  it('shows Open /app link when already authenticated', async () => {
    await renderSignedIn(<LandingPage />, 'dev');

    const openApp = await screen.findByRole('link', { name: 'Open /app' });
    expect(openApp).toHaveAttribute('href', '/app');
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
  });
});
