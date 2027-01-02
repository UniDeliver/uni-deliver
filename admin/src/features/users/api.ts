import {
  AccountStatus,
  AdminRiderDetailsDto,
  AdminRiderDto,
  CreateRiderInput,
  Role,
  UserDto,
} from '@unideliver/shared';
import { adminApiClient } from '../../lib/api';

export const usersApi = {
  list(token: string | null, params: { role?: Role; status?: AccountStatus }) {
    const qs = new URLSearchParams();
    if (params.role) qs.set('role', params.role);
    if (params.status) qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs}` : '';
    return adminApiClient<{ data: UserDto[]; meta: { total: number } }>(
      `/admin/users${suffix}`,
      token,
      {},
      { keepEnvelope: true },
    );
  },

  createRider(token: string | null, body: CreateRiderInput) {
    return adminApiClient<{ rider: UserDto }>('/admin/riders', token, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  listAvailableRiders(token: string | null) {
    return adminApiClient<AdminRiderDto[]>('/admin/riders?available=true', token);
  },

  getRiderDetails(token: string | null, id: string) {
    return adminApiClient<{ rider: AdminRiderDetailsDto }>(
      `/admin/riders/${encodeURIComponent(id)}`,
      token,
    );
  },

  updateStatus(token: string | null, id: string, status: AccountStatus) {
    return adminApiClient<{ user: UserDto }>(`/admin/users/${encodeURIComponent(id)}/status`, token, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};
