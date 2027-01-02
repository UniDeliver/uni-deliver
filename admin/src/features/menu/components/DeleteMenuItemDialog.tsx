'use client';

import { Button } from '../../../components/ui';
import type { MenuItem } from '../types';
import { MenuDialog } from './MenuDialog';

export function DeleteMenuItemDialog({
  item,
  onCancel,
  onConfirm,
}: {
  item: MenuItem;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <MenuDialog title={`Delete ${item.name}?`} onClose={onCancel}>
      <p className="text-sm leading-6 text-ink-soft">
        This removes the menu item from this local demo session. This action cannot be undone here.
      </p>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" onClick={onCancel}>Cancel</Button>
        <Button type="button" variant="danger" onClick={onConfirm}>Delete menu item</Button>
      </div>
    </MenuDialog>
  );
}
