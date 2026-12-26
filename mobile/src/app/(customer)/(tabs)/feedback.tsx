import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  FEEDBACK_KINDS,
  FEEDBACK_MESSAGE_MIN,
  FEEDBACK_TOPICS,
  type FeedbackDto,
  type FeedbackKind,
  type FeedbackTopic,
} from '@unideliver/shared';
import { feedbackApi } from '@/api/feedback.api';

const labelize = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  open: { bg: 'rgba(245, 158, 11, 0.15)', text: '#FBBF24' },
  in_review: { bg: 'rgba(56, 189, 248, 0.15)', text: '#38BDF8' },
  resolved: { bg: 'rgba(16, 185, 129, 0.15)', text: '#34D399' },
  closed: { bg: 'rgba(148, 163, 184, 0.15)', text: '#94A3B8' },
  dismissed: { bg: 'rgba(239, 68, 68, 0.15)', text: '#F87171' },
};

export default function CustomerFeedbackScreen() {
  const [tickets, setTickets] = useState<FeedbackDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Composer state
  const [showForm, setShowForm] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>('feedback');
  const [topic, setTopic] = useState<FeedbackTopic>('other');
  const [rating, setRating] = useState<number>(5);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail & follow-up state
  const [selected, setSelected] = useState<FeedbackDto | null>(null);
  const [reply, setReply] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const loadTickets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const list = await feedbackApi.listMine(1, 30);
      setTickets(list);
    } catch (err: any) {
      setError(err?.message ?? 'Could not load feedback tickets.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  const handleSubmit = async () => {
    setFormError(null);
    if (message.trim().length < FEEDBACK_MESSAGE_MIN) {
      setFormError(`Please write at least ${FEEDBACK_MESSAGE_MIN} characters.`);
      return;
    }
    setSubmitting(true);
    try {
      const created = await feedbackApi.create({
        kind,
        topic,
        message: message.trim(),
        ...(kind === 'feedback' ? { rating } : {}),
      });
      setTickets(prev => [created, ...prev]);
      setMessage('');
      setShowForm(false);
      setSelected(created);
    } catch (err: any) {
      setFormError(err?.message ?? 'Could not submit feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenTicket = async (item: FeedbackDto) => {
    setSelected(item);
    try {
      const fresh = await feedbackApi.getById(item.id);
      setSelected(fresh);
    } catch {
      // Keep list copy if detail refresh fails
    }
  };

  const handleSendReply = async () => {
    if (!selected || !reply.trim()) return;
    setSendingReply(true);
    try {
      const updated = await feedbackApi.addFollowUp(selected.id, reply.trim());
      setSelected(updated);
      setTickets(prev => prev.map(t => (t.id === updated.id ? updated : t)));
      setReply('');
    } catch (err: any) {
      setError(err?.message ?? 'Could not send follow-up.');
    } finally {
      setSendingReply(false);
    }
  };

  if (selected) {
    const tone = STATUS_COLORS[selected.status] ?? STATUS_COLORS.open;
    const canReply = selected.status !== 'closed' && selected.status !== 'dismissed';

    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.content}>
          <TouchableOpacity onPress={() => setSelected(null)} style={styles.backRow}>
            <Text style={styles.backText}>← Back to my tickets</Text>
          </TouchableOpacity>

          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.ticketNo}>{selected.ticketNo}</Text>
              <View style={[styles.badge, { backgroundColor: tone.bg }]}>
                <Text style={[styles.badgeText, { color: tone.text }]}>{labelize(selected.status)}</Text>
              </View>
            </View>
            <Text style={styles.metaText}>
              {labelize(selected.kind)} • {labelize(selected.topic)}
              {selected.rating ? ` • ${'★'.repeat(selected.rating)}` : ''}
            </Text>
            <Text style={styles.bodyText}>{selected.message}</Text>
            {selected.resolutionSummary ? (
              <View style={styles.resolutionBox}>
                <Text style={styles.resolutionLabel}>Resolution</Text>
                <Text style={styles.bodyText}>{selected.resolutionSummary}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.sectionTitle}>Conversation ({selected.thread.length})</Text>
          {selected.thread.length === 0 ? (
            <Text style={styles.emptyText}>No replies yet. Our support team will respond here.</Text>
          ) : (
            selected.thread.map((entry, idx) => (
              <View
                key={`${entry.at}-${idx}`}
                style={[styles.bubble, entry.byRole === 'admin' ? styles.adminBubble : styles.customerBubble]}
              >
                <Text style={styles.bubbleAuthor}>{entry.byRole === 'admin' ? 'Support Team' : 'You'}</Text>
                <Text style={styles.bodyText}>{entry.message}</Text>
              </View>
            ))
          )}

          {canReply && (
            <View style={styles.card}>
              <Text style={styles.label}>Add a follow-up message</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Write a reply…"
                placeholderTextColor="#64748B"
                multiline
                value={reply}
                onChangeText={setReply}
              />
              <TouchableOpacity
                style={[styles.primaryBtn, (!reply.trim() || sendingReply) && styles.btnDisabled]}
                disabled={!reply.trim() || sendingReply}
                onPress={handleSendReply}
              >
                <Text style={styles.primaryBtnText}>{sendingReply ? 'Sending…' : 'Send Reply'}</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadTickets(true)} tintColor="#FF7A1A" />}
      >
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.eyebrow}>SUPPORT & FEEDBACK</Text>
            <Text style={styles.title}>Your Tickets</Text>
          </View>
          <TouchableOpacity style={styles.primaryBtn} onPress={() => setShowForm(v => !v)}>
            <Text style={styles.primaryBtnText}>{showForm ? 'Cancel' : '+ New'}</Text>
          </TouchableOpacity>
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {showForm && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Submit Feedback or Complaint</Text>
            {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

            <Text style={styles.label}>Type</Text>
            <View style={styles.chipRow}>
              {FEEDBACK_KINDS.map(k => (
                <TouchableOpacity
                  key={k}
                  style={[styles.chip, kind === k && styles.chipActive]}
                  onPress={() => setKind(k)}
                >
                  <Text style={[styles.chipText, kind === k && styles.chipTextActive]}>{labelize(k)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Topic</Text>
            <View style={styles.chipRow}>
              {FEEDBACK_TOPICS.map(t => (
                <TouchableOpacity
                  key={t}
                  style={[styles.chip, topic === t && styles.chipActive]}
                  onPress={() => setTopic(t)}
                >
                  <Text style={[styles.chipText, topic === t && styles.chipTextActive]}>{labelize(t)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {kind === 'feedback' && (
              <>
                <Text style={styles.label}>Rating</Text>
                <View style={styles.chipRow}>
                  {[1, 2, 3, 4, 5].map(star => (
                    <TouchableOpacity
                      key={star}
                      style={[styles.chip, rating === star && styles.chipActive]}
                      onPress={() => setRating(star)}
                    >
                      <Text style={[styles.chipText, rating === star && styles.chipTextActive]}>{star} ★</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}

            <Text style={styles.label}>Message (min {FEEDBACK_MESSAGE_MIN} characters)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Tell us what happened or how we can improve…"
              placeholderTextColor="#64748B"
              multiline
              value={message}
              onChangeText={setMessage}
            />

            <TouchableOpacity
              style={[styles.primaryBtn, submitting && styles.btnDisabled]}
              disabled={submitting}
              onPress={handleSubmit}
            >
              <Text style={styles.primaryBtnText}>{submitting ? 'Submitting…' : 'Submit Ticket'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {loading ? (
          <ActivityIndicator color="#FF7A1A" style={{ marginTop: 32 }} />
        ) : tickets.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyText}>
              You haven&apos;t submitted any feedback or support tickets yet. Tap &ldquo;+ New&rdquo; to reach the UniDeliver team.
            </Text>
          </View>
        ) : (
          tickets.map(item => {
            const tone = STATUS_COLORS[item.status] ?? STATUS_COLORS.open;
            return (
              <TouchableOpacity key={item.id} style={styles.card} onPress={() => handleOpenTicket(item)}>
                <View style={styles.rowBetween}>
                  <Text style={styles.ticketNo}>{item.ticketNo}</Text>
                  <View style={[styles.badge, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.badgeText, { color: tone.text }]}>{labelize(item.status)}</Text>
                  </View>
                </View>
                <Text style={styles.metaText}>
                  {labelize(item.kind)} • {labelize(item.topic)}
                  {item.rating ? ` • ${'★'.repeat(item.rating)}` : ''}
                </Text>
                <Text style={styles.bodyText} numberOfLines={2}>
                  {item.message}
                </Text>
                <Text style={styles.linkHint}>Tap to view thread ({item.thread.length} replies) →</Text>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19' },
  content: { padding: 20, gap: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  eyebrow: { fontSize: 11, color: '#94A3B8', fontWeight: '700', letterSpacing: 0.6 },
  title: { fontSize: 22, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#F8FAFC' },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 16,
    gap: 10,
  },
  ticketNo: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  metaText: { fontSize: 12, color: '#94A3B8' },
  bodyText: { fontSize: 14, color: '#E2E8F0', lineHeight: 20 },
  linkHint: { fontSize: 12, color: '#FF7A1A', fontWeight: '600', marginTop: 2 },
  emptyText: { fontSize: 13, color: '#94A3B8', textAlign: 'center', lineHeight: 20 },
  errorText: { fontSize: 13, color: '#F87171' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  label: { fontSize: 12, fontWeight: '600', color: '#CBD5E1', marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  chipActive: { backgroundColor: 'rgba(255, 122, 26, 0.2)', borderColor: '#FF7A1A' },
  chipText: { fontSize: 12, color: '#94A3B8', fontWeight: '600' },
  chipTextActive: { color: '#FF7A1A' },
  input: {
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 12,
    padding: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  textArea: { minHeight: 88, textAlignVertical: 'top' },
  primaryBtn: {
    backgroundColor: '#FF7A1A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  btnDisabled: { opacity: 0.45 },
  backRow: { paddingVertical: 4 },
  backText: { color: '#FF7A1A', fontSize: 14, fontWeight: '700' },
  resolutionBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  resolutionLabel: { fontSize: 11, fontWeight: '700', color: '#34D399', textTransform: 'uppercase' },
  bubble: { borderRadius: 12, padding: 12, gap: 4, borderWidth: 1 },
  adminBubble: {
    backgroundColor: 'rgba(255, 122, 26, 0.08)',
    borderColor: 'rgba(255, 122, 26, 0.25)',
  },
  customerBubble: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  bubbleAuthor: { fontSize: 11, fontWeight: '700', color: '#94A3B8' },
});
