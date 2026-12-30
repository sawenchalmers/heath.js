import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { InfoPopover } from '../InfoPopover';

it('opens on a click, and closes on another click, a press elsewhere or Esc, which it keeps to itself', () => {
  const onKeyDown = vi.fn();
  render(<div onKeyDown={onKeyDown}><InfoPopover subject="Daylight" text="How much daylight" /><p>Elsewhere</p></div>);
  const icon = screen.getByRole('button', { name: 'About Daylight' });
  const isOpen = () => screen.queryByText('How much daylight') !== null;
  expect(isOpen()).toBe(false);
  fireEvent.click(icon);
  expect(isOpen()).toBe(true);
  fireEvent.click(icon);
  expect(isOpen()).toBe(false);
  fireEvent.click(icon);
  fireEvent.pointerDown(screen.getByText('Elsewhere'));
  expect(isOpen()).toBe(false);
  fireEvent.click(icon);
  fireEvent.keyDown(icon, { key: 'Escape' });
  expect(isOpen()).toBe(false);
  expect(onKeyDown).not.toHaveBeenCalled();
});
