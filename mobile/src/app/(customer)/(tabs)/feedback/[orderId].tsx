import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createFeedbackSchema, FEEDBACK_TOPICS } from '@unideliver/shared';
import type { FeedbackTopic } from '@unideliver/shared';
import { ApiError } from '@/api/client';
import { feedbackApi } from '@/api/feedback.api';
import { Brand, Font, Radius } from '@/theme/brand';

const topicLabel = (topic: FeedbackTopic) =>
  topic.replaceAll('_', ' ').replace(/^\w/, letter => letter.toUpperCase());

export default function OrderFeedbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId: string }>();
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;
  const [topic, setTopic] = useState<FeedbackTopic>('late_delivery');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const submit = async () => {
    const parsed = createFeedbackSchema.safeParse({
      kind: 'complaint',
      topic,
      orderId,
      message,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await feedbackApi.create(parsed.data);
      setSubmitted(true);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Couldn't send your report. Your message is still here—please retry.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to order"
        >
          <Text style={styles.backArrow}>←</Text>
          <Text style={styles.backText}>Order details</Text>
        </TouchableOpacity>

        <Text style={styles.eyebrow}>WE’RE LISTENING</Text>
        <Text style={styles.title}>Tell us what happened</Text>
        <Text style={styles.subtitle}>
          Your report will be attached to this order so our team can follow up.
        </Text>

        {submitted ? (
          <View style={styles.successCard}>
            <Text style={styles.successMark}>✓</Text>
            <Text style={styles.successTitle}>Report sent</Text>
            <Text style={styles.successText}>Thanks for letting us know. You can follow up from Feedback.</Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => router.replace('/(customer)/(tabs)/orders')}
            >
              <Text style={styles.primaryButtonText}>Back to my orders</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.formCard}>
            <Text style={styles.fieldLabel}>What is this about?</Text>
            <View style={styles.topicList}>
              {FEEDBACK_TOPICS.map(value => (
                <TouchableOpacity
                  key={value}
                  style={[styles.topicChip, topic === value ? styles.topicChipSelected : null]}
                  onPress={() => setTopic(value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: topic === value }}
                >
                  <Text style={[styles.topicText, topic === value ? styles.topicTextSelected : null]}>
                    {topicLabel(value)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.fieldLabel}>Details</Text>
            <TextInput
              style={styles.messageInput}
              value={message}
              onChangeText={setMessage}
              placeholder="Share the details that will help us look into it."
              placeholderTextColor={Brand.inkMuted}
              multiline
              maxLength={1000}
              textAlignVertical="top"
              accessibilityLabel="Feedback details"
            />
            <Text style={styles.characterCount}>{message.length}/1000 · at least 10 characters</Text>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <TouchableOpacity
              style={[styles.primaryButton, (submitting || message.trim().length < 10) ? styles.disabled : null]}
              onPress={() => { void submit(); }}
              disabled={submitting || message.trim().length < 10}
              accessibilityRole="button"
            >
              {submitting
                ? <ActivityIndicator color={Brand.surface} />
                : <Text style={styles.primaryButtonText}>Send report</Text>}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: Brand.cream,
    flex: 1,
  },
  content: {
    padding: 20,
    paddingBottom: 36,
  },
  backButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    marginBottom: 28,
    minHeight: 44,
  },
  backArrow: {
    color: Brand.ink,
    fontSize: 22,
    fontWeight: '700',
    marginRight: 8,
  },
  backText: {
    color: Brand.green,
    fontSize: 13,
    fontWeight: '700',
  },
  eyebrow: {
    color: Brand.green,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 24,
    marginTop: 6,
  },
  subtitle: {
    color: Brand.inkSoft,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 20,
  },
  formCard: {
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: 16,
  },
  fieldLabel: {
    color: Brand.ink,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
    marginTop: 8,
  },
  topicList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  topicChip: {
    backgroundColor: Brand.cream,
    borderColor: Brand.border,
    borderRadius: Radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  topicChipSelected: {
    backgroundColor: Brand.greenTint,
    borderColor: Brand.green,
  },
  topicText: {
    color: Brand.inkSoft,
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  topicTextSelected: {
    color: Brand.green,
    fontWeight: '800',
  },
  messageInput: {
    backgroundColor: Brand.cream,
    borderColor: Brand.border,
    borderRadius: 14,
    borderWidth: 1,
    color: Brand.ink,
    fontSize: 14,
    minHeight: 140,
    padding: 14,
  },
  characterCount: {
    color: Brand.inkMuted,
    fontSize: 11,
    marginTop: 6,
    textAlign: 'right',
  },
  error: {
    color: Brand.danger,
    fontSize: 12,
    marginTop: 12,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: Brand.green,
    borderRadius: Radius.pill,
    justifyContent: 'center',
    marginTop: 18,
    minHeight: 48,
  },
  primaryButtonText: {
    color: Brand.surface,
    fontSize: 14,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.5,
  },
  successCard: {
    alignItems: 'center',
    backgroundColor: Brand.surface,
    borderColor: Brand.border,
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: 24,
  },
  successMark: {
    alignItems: 'center',
    backgroundColor: Brand.successTint,
    borderRadius: 24,
    color: Brand.success,
    fontSize: 24,
    fontWeight: '800',
    height: 48,
    lineHeight: 48,
    textAlign: 'center',
    width: 48,
  },
  successTitle: {
    color: Brand.ink,
    fontFamily: Font.bold,
    fontSize: 18,
    marginTop: 14,
  },
  successText: {
    color: Brand.inkSoft,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    textAlign: 'center',
  },
});
