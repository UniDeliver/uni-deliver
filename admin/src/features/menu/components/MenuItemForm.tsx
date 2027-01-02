'use client';

import { useState, type FormEvent } from 'react';
import { Button, TextArea, TextInput } from '../../../components/ui';
import type { Restaurant } from '../../restaurants/types';
import { lkrInputValue, parseLkrCents } from '../menu-utils';
import type { MenuItem, MenuItemFields } from '../types';
import { MenuDialog } from './MenuDialog';
import { MenuItemImageUpload } from './MenuItemImageUpload';

export function MenuItemForm({
  restaurant,
  item,
  onCancel,
  onSave,
}: {
  restaurant: Restaurant;
  item?: MenuItem;
  onCancel: () => void;
  onSave: (fields: MenuItemFields) => void;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [category, setCategory] = useState(item?.category ?? restaurant.categories[0] ?? '');
  const [price, setPrice] = useState(item ? lkrInputValue(item.price) : '');
  const [imageUrl, setImageUrl] = useState(item?.imageUrl);
  const [isAvailable, setIsAvailable] = useState(item?.isAvailable ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    const priceCents = parseLkrCents(price);
    if (!name.trim()) nextErrors.name = 'Enter an item name.';
    if (!category || !restaurant.categories.includes(category)) nextErrors.category = 'Choose a category for this restaurant.';
    if (priceCents === null) nextErrors.price = 'Enter a positive price with up to two decimal places.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || priceCents === null) return;

    onSave({
      name: name.trim(),
      description: description.trim() || undefined,
      category,
      price: priceCents,
      imageUrl,
      isAvailable,
    });
  };

  return (
    <MenuDialog
      title={item ? `Edit ${item.name}` : 'Add menu item'}
      onClose={onCancel}
      className="max-w-2xl"
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Item name" required error={errors.name}>
            <TextInput
              id="menu-item-name"
              maxLength={100}
              value={name}
              onChange={event => setName(event.target.value)}
              placeholder="e.g. Classic Smash Burger"
              aria-invalid={Boolean(errors.name)}
              className="w-full"
            />
          </Field>
          <Field label="Category" required error={errors.category}>
            <select
              id="menu-item-category"
              value={category}
              onChange={event => setCategory(event.target.value)}
              aria-invalid={Boolean(errors.category)}
              className="w-full rounded-xl border border-line bg-surface-low px-3 py-2 text-label text-ink focus:border-brand focus:bg-card focus:outline-none"
            >
              <option value="">Select a category</option>
              {restaurant.categories.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            {restaurant.categories.length === 0 && (
              <span className="block text-xs text-outline">Add a category before creating a menu item.</span>
            )}
          </Field>
          <Field label="Price (LKR)" required error={errors.price}>
            <TextInput
              id="menu-item-price"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={price}
              onChange={event => setPrice(event.target.value)}
              placeholder="1250.00"
              aria-invalid={Boolean(errors.price)}
              className="w-full"
            />
            <span className="block text-xs text-outline">Stored locally as integer LKR cents.</span>
          </Field>
          <label className="flex items-center gap-3 self-end rounded-xl bg-surface-low px-3 py-3 text-label font-semibold text-ink">
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={event => setIsAvailable(event.target.checked)}
              className="h-4 w-4 accent-brand"
            />
            Available to order
          </label>
          <div className="sm:col-span-2">
            <Field label="Description">
              <TextArea
                id="menu-item-description"
                rows={3}
                maxLength={500}
                value={description}
                onChange={event => setDescription(event.target.value)}
                placeholder="Describe the dish (optional)"
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <MenuItemImageUpload
              name={name}
              imageUrl={imageUrl}
              onChange={nextImageUrl => setImageUrl(nextImageUrl)}
            />
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <Button type="button" onClick={onCancel}>Cancel</Button>
          <Button type="submit" variant="primary">{item ? 'Save changes' : 'Add menu item'}</Button>
        </div>
      </form>
    </MenuDialog>
  );
}

function Field({
  label,
  required,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-label text-ink">
      <span className="font-semibold">{label} {required && <span className="text-danger" aria-hidden="true">*</span>}</span>
      {children}
      {error && <span role="alert" className="block text-xs font-semibold text-danger">{error}</span>}
    </label>
  );
}
