import { FeedbackPriority, FeedbackStatus } from '@unideliver/shared';

export const PRIORITY_TONE: Record<FeedbackPriority, 'red' | 'slate' | 'blue'> = { high: 'red', normal: 'blue', low: 'slate' };
export const STATUS_TONE: Record<FeedbackStatus, 'amber' | 'blue' | 'green' | 'slate'> = {
  open: 'amber',
  in_review: 'blue',
  resolved: 'green',
  closed: 'slate',
  dismissed: 'slate',
};
