import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/avatar';
import { BottomSheetModal } from '@/components/ui/bottom-sheet-modal';
import { Button } from '@/components/ui/button';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { api, errorMessage } from '@/services';
import { colors, fonts, spacing } from '@/theme';
import type { AdminUserSummary } from '@/types/domain';
import { showAlert } from '@/utils/alert';
import { validatePassword } from '@/utils/validation';

type UserRecoverySheetProps = {
  user: AdminUserSummary;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
};

/** Bottom sheet for administrator account recovery (reset email / temp password) and email confirmation. */
export function UserRecoverySheet({ user, onClose, onUpdated }: UserRecoverySheetProps) {
  const [tempPassword, setTempPassword] = useState('');
  const [busy, setBusy] = useState<'email' | 'password' | 'confirm' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sendResetEmail = async () => {
    setBusy('email');
    setError(null);
    try {
      const result = await api.admin.recoverUser(user.id, { mode: 'email' });
      showAlert('Recovery email sent', result.message);
      await onUpdated();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const setTemporaryPassword = async () => {
    const passwordErr = validatePassword(tempPassword);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }
    setBusy('password');
    setError(null);
    try {
      const result = await api.admin.recoverUser(user.id, {
        mode: 'set_password',
        newPassword: tempPassword,
      });
      setTempPassword('');
      showAlert('Password updated', result.message);
      await onUpdated();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  const confirmEmail = async () => {
    setBusy('confirm');
    setError(null);
    try {
      const result = await api.admin.confirmUserEmail(user.id);
      showAlert('Email confirmed', result.message);
      await onUpdated();
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  };

  return (
    <BottomSheetModal onClose={onClose}>
      <View style={styles.header}>
        <Avatar uri={user.avatarUrl} seed={user.id} size={54} />
        <View style={styles.headerCopy}>
          <Text style={styles.title} numberOfLines={1}>
            {user.name}
          </Text>
          <Text style={styles.email} numberOfLines={1}>
            {user.email}
          </Text>
        </View>
      </View>

      <View style={styles.chips}>
        <StatusChip tone={user.role === 'admin' ? 'info' : 'neutral'} label={user.role === 'admin' ? 'Admin' : 'User'} />
        <StatusChip
          tone={user.emailConfirmed ? 'good' : 'warning'}
          label={user.emailConfirmed ? 'Email confirmed' : 'Unconfirmed'}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionHeading}>Account Recovery (Forgot Password)</Text>
        <Text style={styles.helper}>
          Send a Supabase password recovery email or assign a temporary password so the user can sign back in.
        </Text>
        <Button
          title="Send reset email"
          variant="secondary"
          loading={busy === 'email'}
          disabled={busy !== null}
          onPress={sendResetEmail}
        />

        <TextField
          label="Set temporary password"
          placeholder="At least 6 characters"
          value={tempPassword}
          onChangeText={(value) => {
            setTempPassword(value);
            setError(null);
          }}
          password
          autoComplete="new-password"
        />
        <Button
          title="Update password"
          loading={busy === 'password'}
          disabled={busy !== null}
          onPress={setTemporaryPassword}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionHeading}>Account Controls</Text>
        <View style={styles.actions}>
          <Button title="Close" variant="secondary" onPress={onClose} style={styles.action} />
          {!user.emailConfirmed && (
            <Button
              title="Confirm email"
              loading={busy === 'confirm'}
              disabled={busy !== null}
              onPress={confirmEmail}
              style={styles.action}
            />
          )}
        </View>
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.primary,
  },
  email: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.textMuted,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  section: {
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  sectionHeading: {
    fontFamily: fonts.headingSemiBold,
    fontSize: 14,
    color: colors.text,
  },
  helper: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  action: {
    flex: 1,
    paddingHorizontal: 14,
  },
  error: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.dangerText,
  },
});
