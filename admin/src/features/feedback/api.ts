import {
  AdminFeedbackResponseInput,
  AdminUpdateFeedbackInput,
  FeedbackDto,
} from '@unideliver/shared';
import { adminApiClient, adminApiPage } from '../../lib/api';

/** Feedback contract F3, F5–F7 (docs/admin/SHA-1-feedback-contract.md). */
export const feedbackApi = {
  list(token: string | null, params: URLSearchParams) {
    return adminApiPage<FeedbackDto[]>(`/admin/feedback?${params}`, token);
  },
  get(token: string | null, id: string) {
    return adminApiClient<FeedbackDto>(`/feedback/${encodeURIComponent(id)}`, token);
  },
  update(token: string | null, id: string, body: AdminUpdateFeedbackInput) {
    return adminApiClient<FeedbackDto>(`/admin/feedback/${encodeURIComponent(id)}`, token, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  respond(token: string | null, id: string, body: AdminFeedbackResponseInput) {
    return adminApiClient<FeedbackDto>(`/admin/feedback/${encodeURIComponent(id)}/responses`, token, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
};
