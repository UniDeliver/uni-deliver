import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { DROP_OFF_POINTS, type DropOffPointId } from '@unideliver/shared';
import { authApi } from '@/api/auth.api';
import { useAuth } from '@/features/auth';

export default function CustomerProfileScreen() {
  const { user, refreshUser, signOut } = useAuth();
  const router = useRouter();

  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [dropOffPoint, setDropOffPoint] = useState<DropOffPointId | undefined>(
    (user?.dropOffPoint as DropOffPointId | undefined) ?? undefined,
  );
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setStatusMsg(null);
    setErrorMsg(null);
    if (name.trim().length < 2) {
      setErrorMsg('Name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await authApi.updateMe({
        name: name.trim(),
        email: email.trim(),
        ...(dropOffPoint ? { dropOffPoint } : {}),
      });
      await refreshUser();
      setStatusMsg('Profile updated.');
    } catch (err: any) {
      setErrorMsg(err?.message ?? 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await signOut();
    router.replace('/(auth)/welcome');
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <Text style={styles.eyebrow}>ACCOUNT</Text>
          <Text style={styles.title}>Your Profile</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Phone</Text>
            <Text style={styles.infoValue}>{user?.phone ?? '–'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Role</Text>
            <Text style={styles.infoValue}>{user?.role ?? 'customer'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Status</Text>
            <Text style={[styles.infoValue, { color: '#34D399' }]}>{user?.status ?? 'active'}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Edit Details</Text>
          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
          {statusMsg ? <Text style={styles.successText}>{statusMsg}</Text> : null}

          <Text style={styles.label}>Full Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your full name"
            placeholderTextColor="#64748B"
          />

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.label}>Default Campus Drop-off Point</Text>
          <View style={styles.chipRow}>
            {DROP_OFF_POINTS.map(point => {
              const active = dropOffPoint === point.id;
              return (
                <TouchableOpacity
                  key={point.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setDropOffPoint(point.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{point.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, saving && styles.btnDisabled]}
            disabled={saving}
            onPress={handleSave}
          >
            <Text style={styles.primaryBtnText}>{saving ? 'Saving…' : 'Save Changes'}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutBtnText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0F19' },
  content: { padding: 20, gap: 16 },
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
  infoRow: { flexDirection: 'row', justifyContent: 'space-between' },
  infoLabel: { fontSize: 13, color: '#94A3B8' },
  infoValue: { fontSize: 13, color: '#FFFFFF', fontWeight: '600', textTransform: 'capitalize' },
  label: { fontSize: 12, fontWeight: '600', color: '#CBD5E1', marginTop: 4 },
  input: {
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 12,
    padding: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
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
  primaryBtn: {
    backgroundColor: '#FF7A1A',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  btnDisabled: { opacity: 0.45 },
  errorText: { fontSize: 13, color: '#F87171' },
  successText: { fontSize: 13, color: '#34D399' },
  logoutBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
  },
  logoutBtnText: { color: '#EF4444', fontSize: 14, fontWeight: '700' },
});
