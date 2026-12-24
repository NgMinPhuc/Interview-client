import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { OnboardingGuide } from './OnboardingGuide';

const STEPS = [
  { title: 'Step 1', description: 'Desc 1' },
  { title: 'Step 2', description: 'Desc 2' },
  { title: 'Step 3', description: 'Desc 3' },
  { title: 'Step 4', description: 'Desc 4' },
];

describe('B15: OnboardingGuide slide dots a11y', () => {
  it('labels each slide dot and sets aria-current on the active step', () => {
    render(<OnboardingGuide scope="dashboard" heading="Hướng dẫn" steps={STEPS} forceOpen />);

    const dot1 = screen.getByRole('button', { name: 'Chuyển đến bước 1/4' });
    const dot2 = screen.getByRole('button', { name: 'Chuyển đến bước 2/4' });
    expect(dot1).toHaveAttribute('aria-current', 'step');
    expect(dot2).not.toHaveAttribute('aria-current');

    fireEvent.click(dot2);
    expect(dot2).toHaveAttribute('aria-current', 'step');
    expect(dot1).not.toHaveAttribute('aria-current');
  });
});
