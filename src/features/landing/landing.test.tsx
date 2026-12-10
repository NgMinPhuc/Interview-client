import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderSignedIn, renderWithProviders } from '../../test/utils';
import LandingPage from './index';

describe('LandingPage', () => {
  it('renders the hero, live evaluation preview, and key features', () => {
    renderWithProviders(<LandingPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: /practice technical interviews with real-time evaluation/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('TECHNICAL INTERVIEW PLATFORM')).toBeInTheDocument();
    expect(screen.getByText('LIVE EVALUATION')).toBeInTheDocument();
    expect(screen.getByText('Context Cancellation')).toBeInTheDocument();

    expect(screen.getByText('Personalized, Topic & JD Modes')).toBeInTheDocument();
    expect(screen.getByText('Live Evaluation & Citations')).toBeInTheDocument();
    expect(screen.getByText('Skill Breakdown Reports')).toBeInTheDocument();
    expect(screen.getByText('CV Improvement Advisor')).toBeInTheDocument();
  });

  it('shows Get started and Sign in links for anonymous visitors', () => {
    renderWithProviders(<LandingPage />);

    const heroActions = screen.getByRole('navigation', { name: 'Primary actions' });
    expect(within(heroActions).getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/register');
    expect(within(heroActions).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(screen.queryByRole('link', { name: 'Open App' })).not.toBeInTheDocument();
  });

  it('shows Open App link when already authenticated as candidate', async () => {
    await renderSignedIn(<LandingPage />, 'dev');

    const heroActions = await screen.findByRole('navigation', { name: 'Primary actions' });
    expect(await within(heroActions).findByRole('link', { name: 'Open App' })).toHaveAttribute('href', '/app');
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sign in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument();
  });

  it('shows Open App and Admin links when authenticated as admin', async () => {
    await renderSignedIn(<LandingPage />, 'admin');

    const topNav = await screen.findByRole('navigation', { name: 'Top navigation' });
    expect(within(topNav).getByRole('link', { name: 'Open App' })).toHaveAttribute('href', '/app');
    expect(within(topNav).getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });

  it('renders static 3D fallback in non-WebGL environments and syncs pipeline stages with preview tabs', () => {
    renderWithProviders(<LandingPage />);

    expect(screen.getByTestId('hero-3d-fallback')).toBeInTheDocument();

    const cvStageBtn = screen.getByRole('button', { name: /01 CV & JD/i });
    fireEvent.click(cvStageBtn);
    expect(cvStageBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Gợi ý viết lại \(không bịa số liệu\)/i)).toBeInTheDocument();

    const ragStageBtn = screen.getByRole('button', { name: /03 Chấm RAG/i });
    fireEvent.click(ragStageBtn);
    expect(ragStageBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Context Cancellation')).toBeInTheDocument();
  });
});
