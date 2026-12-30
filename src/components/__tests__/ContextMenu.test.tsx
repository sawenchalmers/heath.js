import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { ContextMenu } from '../ContextMenu';

const Menu = () => {
  const [hidden, setHidden] = useState(false);
  return <ContextMenu contextHidden={hidden} onToggleContext={() => setHidden(!hidden)} />;
};

it('hides and shows the context buildings, staying open until Esc', () => {
  render(<Menu />);
  const button = screen.getByRole('button', { name: 'Context' });
  fireEvent.click(button);
  const item = screen.getByRole('menuitemcheckbox', { name: /Show context buildings/ });
  expect(item).toHaveFocus();
  expect(item).toBeChecked();
  fireEvent.click(item);
  expect(item).not.toBeChecked();
  fireEvent.keyDown(item, { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});
