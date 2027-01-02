'use client';

import { useMemo, useState } from 'react';
import { Badge, Button, Card, EmptyState, Kpi, PageHeader, Select, Table, Td, TextInput } from '../../../src/components/ui';
import { Icon } from '../../../src/components/icons';
import { DeleteMenuItemDialog } from '../../../src/features/menu/components/DeleteMenuItemDialog';
import { MenuCategoryManager } from '../../../src/features/menu/components/MenuCategoryManager';
import { MenuItemForm } from '../../../src/features/menu/components/MenuItemForm';
import { formatLkrCents } from '../../../src/features/menu/menu-utils';
import { useMenuStore } from '../../../src/features/menu/menu-store';
import type { MenuItem } from '../../../src/features/menu/types';

export default function MenuManagementPage() {
  const {
    restaurants,
    menuItems,
    createMenuItem,
    updateMenuItem,
    deleteMenuItem,
    setMenuItemAvailability,
    addCategory,
    renameCategory,
    deleteCategory,
  } = useMenuStore();
  const [restaurantId, setRestaurantId] = useState(restaurants[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [formItem, setFormItem] = useState<MenuItem | null>(null);
  const [addingItem, setAddingItem] = useState(false);
  const [deletingItem, setDeletingItem] = useState<MenuItem | null>(null);

  const restaurant = restaurants.find(item => item.id === restaurantId) ?? restaurants[0];
  const restaurantItems = useMemo(
    () => menuItems.filter(item => item.restaurantId === restaurant?.id),
    [menuItems, restaurant?.id],
  );
  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return restaurantItems
      .filter(item => !query || item.name.toLowerCase().includes(query))
      .filter(item => !categoryFilter || item.category === categoryFilter)
      .filter(item => !availabilityFilter || String(item.isAvailable) === availabilityFilter)
      .sort((left, right) => left.category.localeCompare(right.category) || left.name.localeCompare(right.name));
  }, [restaurantItems, search, categoryFilter, availabilityFilter]);

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setAvailabilityFilter('');
  };

  const closeForm = () => {
    setAddingItem(false);
    setFormItem(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Menu Management"
        subtitle="Manage restaurant menus, categories, prices, and item availability."
      >
        <Button type="button" variant="primary" onClick={() => setAddingItem(true)} disabled={!restaurant}>
          <span className="mr-1" aria-hidden="true">+</span> Add menu item
        </Button>
      </PageHeader>

      <div className="rounded-2xl border border-warn/15 bg-warn-container/50 px-4 py-3 text-label text-warn">
        Local demo only. Menu changes are held in page state and are not sent to a server.
      </div>

      <Card>
        <label className="block max-w-xl space-y-1.5 text-label font-semibold text-ink">
          Select restaurant
          <select
            value={restaurant?.id ?? ''}
            onChange={event => {
              setRestaurantId(event.target.value);
              clearFilters();
            }}
            className="w-full rounded-xl border border-line bg-surface-low px-3 py-2 text-label text-ink focus:border-brand focus:bg-card focus:outline-none"
          >
            {restaurants.map(item => (
              <option key={item.id} value={item.id}>{item.name} · {item.area}</option>
            ))}
          </select>
        </label>
      </Card>

      {restaurant ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Kpi label="Menu items" value={restaurantItems.length} icon="bag" />
            <Kpi label="Available" value={restaurantItems.filter(item => item.isAvailable).length} icon="check" tone="good" />
            <Kpi label="Categories" value={restaurant.categories.length} icon="store" />
          </div>

          <Card>
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] lg:items-end">
              <label className="block min-w-0 space-y-1 text-label font-semibold text-ink">
                Search by item name
                <span className="relative block">
                  <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
                  <TextInput
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Search menu items…"
                    aria-label="Search by item name"
                    className="w-full pl-9"
                  />
                </span>
              </label>
              <Select
                label="Category"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { value: '', label: 'All categories' },
                  ...restaurant.categories.map(category => ({ value: category, label: category })),
                ]}
              />
              <Select
                label="Availability"
                value={availabilityFilter}
                onChange={setAvailabilityFilter}
                options={[
                  { value: '', label: 'All items' },
                  { value: 'true', label: 'Available' },
                  { value: 'false', label: 'Unavailable' },
                ]}
              />
              <Button type="button" variant="ghost" onClick={clearFilters}>Clear filters</Button>
            </div>

            <div className="flex items-center justify-between text-xs text-outline">
              <span>{filteredItems.length} item{filteredItems.length === 1 ? '' : 's'} found</span>
              {(search || categoryFilter || availabilityFilter) && <span>Filters are applied locally</span>}
            </div>

            {filteredItems.length === 0 ? (
              <EmptyState>
                {restaurantItems.length === 0
                  ? `No menu items for ${restaurant.name} yet. Add the first item to get started.`
                  : 'No items match these filters. Clear filters to see the full menu.'}
              </EmptyState>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {filteredItems.map(item => (
                    <MenuItemCard
                      key={item._id}
                      item={item}
                      onEdit={() => setFormItem(item)}
                      onDelete={() => setDeletingItem(item)}
                      onAvailability={() => setMenuItemAvailability(restaurant.id, item._id, !item.isAvailable)}
                    />
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table head={['Menu item', 'Category', 'Price', 'Availability', 'Actions']}>
                    {filteredItems.map(item => (
                      <tr key={item._id} className="hover:bg-surface-low">
                        <Td>
                          <div className="flex min-w-56 items-center gap-3">
                            <ItemImage item={item} className="h-12 w-14 rounded-xl" />
                            <div className="min-w-0">
                              <p className="font-bold text-ink">{item.name}</p>
                              <p className="mt-1 max-w-64 truncate text-xs text-ink-soft" title={item.description}>
                                {item.description || 'No description'}
                              </p>
                            </div>
                          </div>
                        </Td>
                        <Td><Badge>{item.category}</Badge></Td>
                        <Td className="font-semibold tabular-nums">{formatLkrCents(item.price)}</Td>
                        <Td>
                          <MenuItemStatusToggle
                            available={item.isAvailable}
                            onChange={() => setMenuItemAvailability(restaurant.id, item._id, !item.isAvailable)}
                          />
                        </Td>
                        <Td>
                          <div className="flex gap-1">
                            <Button type="button" className="px-3 py-1.5" onClick={() => setFormItem(item)}>Edit</Button>
                            <Button type="button" variant="danger" className="px-3 py-1.5" onClick={() => setDeletingItem(item)}>Delete</Button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </>
            )}
          </Card>

          <MenuCategoryManager
            key={restaurant.id}
            restaurant={restaurant}
            menuItems={restaurantItems}
            onAdd={name => addCategory(restaurant.id, name)}
            onRename={(oldName, newName) => {
              const renamed = renameCategory(restaurant.id, oldName, newName);
              if (renamed && categoryFilter === oldName) setCategoryFilter(newName.trim());
              return renamed;
            }}
            onDelete={name => {
              const deleted = deleteCategory(restaurant.id, name);
              if (deleted && categoryFilter === name) setCategoryFilter('');
              return deleted;
            }}
          />

          {(addingItem || formItem) && (
            <MenuItemForm
              key={formItem?._id ?? 'new'}
              restaurant={restaurant}
              item={formItem ?? undefined}
              onCancel={closeForm}
              onSave={fields => {
                const saved = formItem
                  ? updateMenuItem(restaurant.id, formItem._id, fields)
                  : createMenuItem(restaurant.id, fields);
                if (saved) closeForm();
              }}
            />
          )}

          {deletingItem && (
            <DeleteMenuItemDialog
              item={deletingItem}
              onCancel={() => setDeletingItem(null)}
              onConfirm={() => {
                if (deleteMenuItem(restaurant.id, deletingItem._id)) setDeletingItem(null);
              }}
            />
          )}
        </>
      ) : (
        <Card>
          <EmptyState>No restaurants are available. Add a restaurant before managing its menu.</EmptyState>
        </Card>
      )}
    </div>
  );
}

function MenuItemCard({
  item,
  onEdit,
  onDelete,
  onAvailability,
}: {
  item: MenuItem;
  onEdit: () => void;
  onDelete: () => void;
  onAvailability: () => void;
}) {
  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <ItemImage item={item} className="h-16 w-16 rounded-xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-bold text-ink">{item.name}</h3>
            <span className="font-bold tabular-nums text-brand">{formatLkrCents(item.price)}</span>
          </div>
          <div className="mt-2"><Badge>{item.category}</Badge></div>
          <p className="mt-2 text-xs leading-5 text-ink-soft">{item.description || 'No description'}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <MenuItemStatusToggle available={item.isAvailable} onChange={onAvailability} />
        <div className="flex gap-2">
          <Button type="button" onClick={onEdit}>Edit</Button>
          <Button type="button" variant="danger" onClick={onDelete}>Delete</Button>
        </div>
      </div>
    </article>
  );
}

function MenuItemStatusToggle({ available, onChange }: { available: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={available}
      onClick={onChange}
      className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
        available
          ? 'bg-secondary-container text-on-secondary-container'
          : 'bg-surface-container text-ink-soft'
      }`}
    >
      <span className={`h-2 w-2 rounded-full ${available ? 'bg-secondary' : 'bg-outline'}`} />
      {available ? 'Available' : 'Unavailable'}
    </button>
  );
}

function ItemImage({ item, className }: { item: MenuItem; className: string }) {
  return (
    <div
      role="img"
      aria-label={`${item.name} image${item.imageUrl ? '' : ' placeholder'}`}
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br from-mint/70 via-surface-container to-warn-container/60 text-brand ${className}`}
      style={item.imageUrl ? {
        backgroundImage: `linear-gradient(#002e1f12, #002e1f12), url("${item.imageUrl}")`,
        backgroundPosition: 'center',
        backgroundSize: 'cover',
      } : undefined}
    >
      {!item.imageUrl && <Icon name="bag" className="h-5 w-5" />}
    </div>
  );
}
