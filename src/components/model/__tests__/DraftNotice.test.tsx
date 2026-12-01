import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_NOTICE_DURATION_MS, DraftNotice } from '../DraftNotice';

describe('DraftNotice', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('shows its message, can be dismissed, and dismisses itself after a few seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<DraftNotice message="Your changes to “A” are kept as a draft." onDismiss={onDismiss} />);
    expect(screen.getByRole('status')).toHaveTextContent('Your changes to “A” are kept as a draft.');
    act(() => { vi.advanceTimersByTime(DRAFT_NOTICE_DURATION_MS); });
    expect(onDismiss).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
