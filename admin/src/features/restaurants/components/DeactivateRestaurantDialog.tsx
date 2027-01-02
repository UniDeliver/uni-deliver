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
        This will mark the restaurant inactive in this demo session. It will not be permanently deleted.
        Its open/closed availability remains a separate setting.
      </p>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button onClick={onCancel}>Keep restaurant active</Button>
        <Button variant="danger" onClick={onConfirm}>Deactivate restaurant</Button>
      </div>
    </Modal>
  );
}
