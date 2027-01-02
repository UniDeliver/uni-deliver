'use client';

import { useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Button, Card, TextInput } from '../../../components/ui';
import { useAdminAuth } from '../../../context/AdminAuthContext';
import { restaurantsApi } from '../api';
import { RestaurantImage } from './RestaurantImage';
import type { RestaurantFields } from '../types';

const BASE_CATEGORIES = [
  'Burgers',
  'Fast food',
  'Rice & curry',
  'Sri Lankan',
  'Short eats',
  'Beverages',
  'Bakery',
  'Desserts',
];

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const PHONE_PATTERN = /^\+?[0-9\s()-]{7,20}$/;

export function RestaurantForm({
  initialValue,
  submitLabel,
  onSubmit,
}: {
  initialValue?: RestaurantFields;
  submitLabel: string;
  onSubmit: (value: RestaurantFields, clearImage: boolean) => Promise<void> | void;
}) {
  const { token } = useAdminAuth();
  const [fields, setFields] = useState<RestaurantFields>(initialValue ?? {
    name: '',
    phone: '',
    address: '',
    area: '',
    categories: [],
    imageUrl: undefined,
    isActive: true,
    isOpen: false,
    sortOrder: 0,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [newCategory, setNewCategory] = useState('');
  const [imageError, setImageError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [readingImage, setReadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState(initialValue?.imageUrl);
  const [clearImage, setClearImage] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const update = <K extends keyof RestaurantFields>(key: K, value: RestaurantFields[K]) => {
    setFields(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: '' }));
  };

  const toggleCategory = (category: string) => {
    const categories = fields.categories.includes(category)
      ? fields.categories.filter(item => item !== category)
      : [...fields.categories, category];
    update('categories', categories);
  };

  const addCategory = () => {
    const category = newCategory.trim();
    if (!category || fields.categories.some(item => item.toLowerCase() === category.toLowerCase())) return;
    update('categories', [...fields.categories, category]);
    setNewCategory('');
  };

  const selectImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Image must be 3 MB or smaller.');
      return;
    }

    setImageError('');
    setReadingImage(true);
    setSelectedImage(file);
    setClearImage(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setImageError('The selected image could not be previewed.');
        setSelectedImage(null);
        setImagePreview(fields.imageUrl);
      } else {
        setImagePreview(reader.result);
      }
      setReadingImage(false);
    };
    reader.onerror = () => {
      setImageError('The selected image could not be read. Please try another file.');
      setSelectedImage(null);
      setImagePreview(fields.imageUrl);
      setReadingImage(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!fields.name.trim()) nextErrors.name = 'Enter a restaurant name.';
    if (!PHONE_PATTERN.test(fields.phone.trim())) nextErrors.phone = 'Enter a valid phone number.';
    if (!fields.address.trim()) nextErrors.address = 'Enter the restaurant address.';
    if (!fields.area.trim()) nextErrors.area = 'Enter the area.';
    if (!Number.isSafeInteger(fields.sortOrder) || fields.sortOrder < 0) {
      nextErrors.sortOrder = 'Sort order must be a whole number of 0 or higher.';
    }
    if (!fields.isActive && fields.isOpen) {
      nextErrors.isOpen = 'An inactive restaurant cannot be open for ordering.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      let submittedFields = {
        ...fields,
        name: fields.name.trim(),
        phone: fields.phone.trim(),
        address: fields.address.trim(),
        area: fields.area.trim(),
        categories: fields.categories.map(category => category.trim()).filter(Boolean),
      };

      if (selectedImage) {
        const uploaded = await restaurantsApi.uploadImage(token, selectedImage);
        submittedFields = {
          ...submittedFields,
          imageUrl: uploaded.imageUrl,
          imagePublicId: uploaded.publicId,
        };
        setFields(submittedFields);
        setImagePreview(uploaded.imageUrl);
        setSelectedImage(null);
        setClearImage(false);
      }

      await onSubmit(submittedFields, clearImage && !selectedImage);
    } catch (error: unknown) {
      setSubmitError(error instanceof Error ? error.message : 'Could not save this restaurant.');
    } finally {
      setSubmitting(false);
    }
  };

  const categoryChoices = Array.from(new Set([...BASE_CATEGORIES, ...fields.categories]));

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <Card title="Restaurant information">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Restaurant name" required error={errors.name}>
            <TextInput
              id="restaurant-name"
              maxLength={100}
              value={fields.name}
              onChange={event => update('name', event.target.value)}
              placeholder="e.g. Town Bites"
              aria-invalid={Boolean(errors.name)}
              className="w-full"
            />
          </Field>
          <Field label="Phone number" required error={errors.phone}>
            <TextInput
              id="restaurant-phone"
              type="tel"
              maxLength={20}
              value={fields.phone}
              onChange={event => update('phone', event.target.value)}
              placeholder="+94771234567"
              aria-invalid={Boolean(errors.phone)}
              className="w-full"
            />
          </Field>
          <Field label="Area" required error={errors.area}>
            <TextInput
              id="restaurant-area"
              maxLength={100}
              value={fields.area}
              onChange={event => update('area', event.target.value)}
              placeholder="Pambahinna"
              aria-invalid={Boolean(errors.area)}
              className="w-full"
            />
          </Field>
          <Field label="Sort order" hint="Lower numbers appear first." error={errors.sortOrder}>
            <TextInput
              id="restaurant-sort-order"
              type="number"
              min={0}
              step={1}
              value={fields.sortOrder}
              onChange={event => update('sortOrder', event.target.value === '' ? 0 : Number(event.target.value))}
              aria-invalid={Boolean(errors.sortOrder)}
              className="w-full"
            />
          </Field>
          <div className="md:col-span-2">
            <Field label="Address" required error={errors.address}>
              <textarea
                id="restaurant-address"
                maxLength={250}
                rows={3}
                value={fields.address}
                onChange={event => update('address', event.target.value)}
                placeholder="Street address and a nearby landmark"
                aria-invalid={Boolean(errors.address)}
                className="w-full rounded-xl border border-line bg-surface-low px-3 py-2 text-label text-ink placeholder:text-outline focus:border-brand focus:bg-card focus:outline-none"
              />
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Categories and restaurant image">
        <fieldset className="space-y-3">
          <legend className="text-label font-semibold text-ink">Categories</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {categoryChoices.map(category => (
              <label key={category} className="flex items-center gap-2 rounded-xl bg-surface-low px-3 py-2 text-label text-ink-soft">
                <input
                  type="checkbox"
                  checked={fields.categories.includes(category)}
                  onChange={() => toggleCategory(category)}
                  className="h-4 w-4 accent-brand"
                />
                {category}
              </label>
            ))}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <TextInput
              value={newCategory}
              onChange={event => setNewCategory(event.target.value)}
              placeholder="Add another category"
              maxLength={100}
              aria-label="New category"
              className="w-full sm:max-w-xs"
            />
            <Button type="button" onClick={addCategory} disabled={!newCategory.trim()}>Add category</Button>
          </div>
          {fields.categories.length > 0 && (
            <p className="text-xs text-ink-soft">Selected: {fields.categories.join(', ')}</p>
          )}
        </fieldset>

        <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-center">
          <div className="space-y-3">
            <div>
              <h4 className="text-label font-semibold text-ink">Restaurant image</h4>
              <p className="mt-1 text-xs text-ink-soft">JPG, PNG, or WebP · up to 3 MB. The image uploads when you save.</p>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={selectImage}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => fileInput.current?.click()} disabled={readingImage || submitting}>
                {readingImage ? 'Preparing preview…' : imagePreview ? 'Replace image' : 'Choose image'}
              </Button>
              {imagePreview && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    update('imageUrl', undefined);
                    update('imagePublicId', undefined);
                    setSelectedImage(null);
                    setImagePreview(undefined);
                    setClearImage(true);
                    setImageError('');
                  }}
                >
                  Remove image
                </Button>
              )}
            </div>
            {imageError && <p role="alert" className="text-xs font-semibold text-danger">{imageError}</p>}
          </div>
          <RestaurantImage name={fields.name || 'Restaurant'} imageUrl={imagePreview} className="h-32 w-full" />
        </div>
      </Card>

      <Card title="Restaurant status">
        <div className="grid gap-3 md:grid-cols-2">
          <StatusControl
            title="Active status"
            description="Inactive restaurants are deactivated, not deleted."
            checked={fields.isActive}
            checkedLabel="Active"
            uncheckedLabel="Inactive"
            onChange={value => update('isActive', value)}
          />
          <StatusControl
            title="Ordering availability"
            description="An active restaurant may still be closed for ordering."
            checked={fields.isOpen}
            checkedLabel="Open"
            uncheckedLabel="Closed"
            onChange={value => update('isOpen', value)}
          />
        </div>
        {errors.isOpen && <p role="alert" className="mt-3 text-xs font-semibold text-danger">{errors.isOpen}</p>}
      </Card>

      {submitError && (
        <div role="alert" className="rounded-xl bg-danger-container px-4 py-3 text-label text-on-danger-container">
          {submitError}
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link
          href="/restaurants"
          className="inline-flex items-center justify-center rounded-full bg-surface-container px-4 py-2 text-label font-semibold text-ink hover:bg-surface-high"
        >
          Cancel
        </Link>
        <Button type="submit" variant="primary" disabled={readingImage || submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  required,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-label text-ink">
      <span className="font-semibold">
        {label} {required && <span className="text-danger" aria-hidden="true">*</span>}
      </span>
      {children}
      {hint && !error && <span className="block text-xs text-outline">{hint}</span>}
      {error && <span role="alert" className="block text-xs font-semibold text-danger">{error}</span>}
    </label>
  );
}

function StatusControl({
  title,
  description,
  checked,
  checkedLabel,
  uncheckedLabel,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  checkedLabel: string;
  uncheckedLabel: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-surface-low p-4">
      <input
        type="checkbox"
        checked={checked}
        onChange={event => onChange(event.target.checked)}
        className="mt-1 h-4 w-4 accent-brand"
      />
      <span>
        <span className="block text-label font-bold text-ink">{title}: {checked ? checkedLabel : uncheckedLabel}</span>
        <span className="mt-1 block text-xs leading-5 text-ink-soft">{description}</span>
      </span>
    </label>
  );
}
