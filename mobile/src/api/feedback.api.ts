import { apiClient } from './client';
import type {
  CreateFeedbackInput,
  FeedbackDto,
} from '@unideliver/shared';

export const feedbackApi = {
  /** POST /feedback */
  create: (input: CreateFeedbackInput) =>
    apiClient<FeedbackDto>('/feedback', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  /** GET /feedback/mine */
  listMine: (page = 1, limit = 20) =>
    apiClient<FeedbackDto[]>(`/feedback/mine?page=${page}&limit=${limit}`, {
      method: 'GET',
    }),

  /** GET /feedback/:id */
  getById: (id: string) =>
    apiClient<FeedbackDto>(`/feedback/${encodeURIComponent(id)}`, {
      method: 'GET',
    }),

  /** POST /feedback/:id/messages */
  addFollowUp: (id: string, message: string) =>
    apiClient<FeedbackDto>(`/feedback/${encodeURIComponent(id)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),
};
