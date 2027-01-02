import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restaurantsApi } from './api';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

test('restaurant list maps backend documents and reads every paginated page', async () => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    const page = Number(url.searchParams.get('page'));
    const restaurantsOnPage = page === 1 ? 100 : 1;
    const restaurants = Array.from({ length: restaurantsOnPage }, (_, index) => {
      const sortOrder = (page - 1) * 100 + index + 1;
      return {
        _id: `restaurant-id-${sortOrder}`,
        name: sortOrder === 1 ? 'Campus Kitchen' : `Restaurant ${sortOrder}`,
        phone: '0112345678',
        address: 'Campus',
        area: 'Colombo',
        categories: ['Meals'],
        imageUrl: 'https://res.cloudinary.com/unideliver/restaurant.jpg',
        imagePublicId: 'uni-delivery/restaurants/restaurant',
        isActive: true,
        isOpen: false,
        sortOrder,
      };
    });
    return jsonResponse({
      data: restaurants,
      meta: { page, limit: 100, total: 101 },
    });
  };

  try {
    const restaurants = await restaurantsApi.list('admin-token');

    assert.deepEqual(requests, [
      '/api/v1/admin/restaurants?page=1&limit=100',
      '/api/v1/admin/restaurants?page=2&limit=100',
    ]);
    assert.equal(restaurants.length, 101);
    assert.equal(restaurants[0].id, 'restaurant-id-1');
    assert.equal(restaurants[100].id, 'restaurant-id-101');
    assert.equal(restaurants[0].imagePublicId, 'uni-delivery/restaurants/restaurant');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('restaurant image upload sends multipart form data without overriding its boundary', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return jsonResponse({
      data: {
        imageUrl: 'https://res.cloudinary.com/unideliver/uni-delivery/restaurants/campus.jpg',
        publicId: 'uni-delivery/restaurants/campus',
      },
    });
  };

  try {
    const result = await restaurantsApi.uploadImage(
      'admin-token',
      new File(['image'], 'campus.png', { type: 'image/png' }),
    );
    const headers = new Headers(requestInit?.headers);
    const body = requestInit?.body;
    const uploadedFile = body instanceof FormData ? body.get('image') : null;

    assert.ok(requestUrl.endsWith('/admin/uploads/image'));
    assert.equal(requestInit?.method, 'POST');
    assert.equal(headers.get('Authorization'), 'Bearer admin-token');
    assert.equal(headers.has('Content-Type'), false);
    assert.ok(body instanceof FormData);
    assert.equal(body.get('folder'), 'restaurants');
    assert.ok(uploadedFile instanceof File);
    assert.equal(uploadedFile.name, 'campus.png');
    assert.deepEqual(result, {
      imageUrl: 'https://res.cloudinary.com/unideliver/uni-delivery/restaurants/campus.jpg',
      publicId: 'uni-delivery/restaurants/campus',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
