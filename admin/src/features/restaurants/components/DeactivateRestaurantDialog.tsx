'use client';

import { Button, Modal } from '../../../components/ui';
import type { Restaurant } from '../types';

export function DeactivateRestaurantDialog({
  restaurant,
  onCancel,
  onConfirm,
}: {
  restaurant: Restaurant;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal title={`Deactivate ${restaurant.name}?`} onClose={onCancel}>
      <p className="text-sm leading-6 text-ink-soft">
        This marks the restaurant inactive without permanently deleting it. Ordering availability will be closed.
      </p>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button onClick={onCancel}>Keep restaurant active</Button>
        <Button variant="danger" onClick={onConfirm}>Deactivate restaurant</Button>
      </div>
    </Modal>
  );
}
