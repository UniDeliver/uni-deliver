'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { Button } from '../../../components/ui';
import { Icon } from '../../../components/icons';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function MenuItemImageUpload({
  name,
  imageUrl,
  onChange,
}: {
  name: string;
  imageUrl?: string;
  onChange: (imageUrl?: string) => void;
}) {
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const selectImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      setError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('Choose an image that is 5 MB or smaller.');
      return;
    }

    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setError('The selected image could not be previewed.');
        return;
      }
      onChange(reader.result);
    };
    reader.onerror = () => setError('The selected image could not be read. Please try another file.');
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3">
      <div
        role="img"
        aria-label={`${name || 'Menu item'} image${imageUrl ? '' : ' placeholder'}`}
        className="flex h-40 w-full items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-mint/70 via-surface-container to-warn-container/60 text-brand"
        style={imageUrl ? {
          backgroundImage: `linear-gradient(#002e1f12, #002e1f12), url("${imageUrl}")`,
          backgroundPosition: 'center',
          backgroundSize: 'cover',
        } : undefined}
      >
        {!imageUrl && <Icon name="bag" className="h-9 w-9" />}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={selectImage}
        aria-label="Choose food image"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => inputRef.current?.click()}>
          {imageUrl ? 'Change image' : 'Choose image'}
        </Button>
        {imageUrl && (
          <Button type="button" variant="ghost" onClick={() => {
            onChange(undefined);
            setError('');
          }}>
            Remove image
          </Button>
        )}
      </div>
      <p className="text-xs text-outline">JPG, PNG, or WebP · up to 5 MB · preview only, not uploaded.</p>
      {error && <p role="alert" className="text-xs font-semibold text-danger">{error}</p>}
    </div>
  );
}
