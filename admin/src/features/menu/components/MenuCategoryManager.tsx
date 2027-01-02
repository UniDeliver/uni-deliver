'use client';

import { useState, type FormEvent } from 'react';
import { Button, Card, TextInput } from '../../../components/ui';
import type { Restaurant } from '../../restaurants/types';
import type { MenuItem } from '../types';
import { MenuDialog } from './MenuDialog';

export function MenuCategoryManager({
  restaurant,
  menuItems,
  onAdd,
  onRename,
  onDelete,
}: {
  restaurant: Restaurant;
  menuItems: MenuItem[];
  onAdd: (name: string) => boolean;
  onRename: (oldName: string, newName: string) => boolean;
  onDelete: (name: string) => boolean;
}) {
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const categories = restaurant.categories;

  const addCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (onAdd(newName)) setNewName('');
  };

  const saveCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editing && onRename(editing, editName)) {
      setEditing(null);
      setEditName('');
    }
  };

  const confirmDelete = () => {
    if (deleting && onDelete(deleting)) setDeleting(null);
  };

  return (
    <Card title="Categories" action={<span className="text-xs text-outline">Restaurant-specific</span>}>
      <form onSubmit={addCategory} className="flex flex-col gap-2 sm:flex-row">
        <TextInput
          value={newName}
          onChange={event => setNewName(event.target.value)}
          placeholder="New category name"
          maxLength={100}
          aria-label="New category name"
          className="w-full sm:max-w-sm"
        />
        <Button type="submit" variant="primary" disabled={!newName.trim()}>Add category</Button>
      </form>

      {categories.length === 0 ? (
        <p className="py-4 text-sm text-outline">No categories yet. Add one to start organizing this menu.</p>
      ) : (
        <ul className="divide-y divide-line">
          {categories.map(category => {
            const itemCount = menuItems.filter(item => item.category === category).length;
            const isEditing = editing === category;
            return (
              <li key={category} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center">
                {isEditing ? (
                  <form onSubmit={saveCategory} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
                    <TextInput
                      value={editName}
                      onChange={event => setEditName(event.target.value)}
                      maxLength={100}
                      aria-label={`Rename ${category}`}
                      className="w-full"
                      autoFocus
                    />
                    <Button type="submit" variant="primary" disabled={!editName.trim()}>Save</Button>
                    <Button type="button" onClick={() => setEditing(null)}>Cancel</Button>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">{category}</p>
                      <p className="text-xs text-outline">
                        {itemCount} menu item{itemCount === 1 ? '' : 's'}
                        {itemCount > 0 ? ' · reassign items before rename or delete' : ''}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        onClick={() => {
                          setEditing(category);
                          setEditName(category);
                        }}
                        disabled={itemCount > 0}
                      >
                        Rename
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        onClick={() => setDeleting(category)}
                        disabled={itemCount > 0}
                      >
                        Delete
                      </Button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {deleting && (
        <MenuDialog title={`Delete ${deleting}?`} onClose={() => setDeleting(null)}>
          <p className="text-sm leading-6 text-ink-soft">
            This category will be removed from {restaurant.name}. Menu items must be reassigned before a category can be deleted.
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button type="button" variant="danger" onClick={confirmDelete}>Delete category</Button>
          </div>
        </MenuDialog>
      )}
    </Card>
  );
}
