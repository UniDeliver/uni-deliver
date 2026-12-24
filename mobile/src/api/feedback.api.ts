import type { CreateFeedbackInput, FeedbackDto } from '@unideliver/shared';
import { apiClient } from './client';

export const feedbackApi = {
  create: (input: CreateFeedbackInput) =>
    apiClient<FeedbackDto>('/feedback', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
};
