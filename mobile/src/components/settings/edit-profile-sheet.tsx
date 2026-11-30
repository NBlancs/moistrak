import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/avatar';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { errorMessage } from '@/services';
import { useAuth } from '@/store/auth-provider';
import { colors, fonts, radius, spacing } from '@/theme';
import { showAlert } from '@/utils/alert';
import { randomSproutAvatar } from '@/utils/avatar';
import { validatePassword } from '@/utils/validation';

const PLACEHOLDER = '#A3A9A5';

type EditProfileSheetProps = {
  onClose: () => void;
};

/** Bottom sheet for updating username and profile photo (custom upload or DiceBear Sprouts). */
export function EditProfileSheet({ onClose }: EditProfileSheetProps) {
  const insets = useSafeAreaInsets();
  const { session, updateProfile, uploadAvatar } = useAuth();
  const [name, setName] = useState(session?.user.name ?? '');
  const [avatarUrl, setAvatarUrl] = useState(session?.user.avatarUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickPhoto = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Allow photo library access to upload a profile picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (result.canceled || result.assets.length === 0) return;

    const asset = result.assets[0];
    if (!asset.base64) {
      setError('Could not read the selected image. Try another picture.');
      return;
    }

    const mime =
      asset.mimeType === 'image/png' || asset.mimeType === 'image/webp' ? asset.mimeType : 'image/jpeg';

    setUploading(true);
    try {
      const updated = await uploadAvatar(asset.base64, mime);
      setAvatarUrl(updated.avatarUrl);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  };

  const rollSprout = () => {
    setError(null);
    setAvatarUrl(randomSproutAvatar());
  };

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }
    if (uploading) {
      setError('Please wait for the photo upload to finish.');
      return;
    }

    const nameChanged = trimmed !== (session?.user.name ?? '');
    const avatarChanged = avatarUrl && avatarUrl !== (session?.user.avatarUrl ?? '');
    if (!nameChanged && !avatarChanged) {
      onClose();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        ...(nameChanged ? { name: trimmed } : {}),
        ...(avatarChanged ? { avatarUrl } : {}),
      });
      onClose();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) }]}>
          <View style={styles.handle} />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Edit profile</Text>

            <View style={styles.avatarSection}>
              <Avatar uri={avatarUrl} seed={session?.user.id} size={84} />
              <View style={styles.avatarButtons}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Upload profile photo"
                  disabled={uploading || saving}
                  onPress={pickPhoto}
                  style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}>
                  {uploading ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <MaterialCommunityIcons name="camera-plus-outline" size={18} color={colors.primary} />
                  )}
                  <Text style={styles.chipBtnText}>{uploading ? 'Uploading…' : 'Upload photo'}</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Random Sprout avatar"
                  disabled={uploading || saving}
                  onPress={rollSprout}
                  style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}>
                  <MaterialCommunityIcons name="sprout-outline" size={18} color={colors.primary} />
                  <Text style={styles.chipBtnText}>Random Sprout</Text>
                </Pressable>
              </View>
            </View>

            <TextField
              label="Username"
              placeholder="Your name"
              placeholderTextColor={PLACEHOLDER}
              value={name}
              onChangeText={(value) => {
                setName(value);
                setError(null);
              }}
              autoCapitalize="words"
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.actions}>
              <Button title="Cancel" variant="secondary" onPress={onClose} style={styles.action} />
              <Button
                title="Save changes"
                loading={saving}
                disabled={uploading}
                onPress={submit}
                style={styles.action}
              />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type ChangePasswordSheetProps = {
  onClose: () => void;
};

/** Bottom sheet for changing the signed-in user's password. */
export function ChangePasswordSheet({ onClose }: ChangePasswordSheetProps) {
  const insets = useSafeAreaInsets();
  const { changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!currentPassword) {
      setError('Enter your current password.');
      return;
    }
    const passwordErr = validatePassword(newPassword);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await changePassword(currentPassword, newPassword);
      onClose();
      showAlert('Password updated', 'Your password has been changed.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(spacing.xl, insets.bottom + spacing.md) }]}>
          <View style={styles.handle} />
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Change password</Text>

            <TextField
              label="Current password"
              placeholder="Current password"
              placeholderTextColor={PLACEHOLDER}
              value={currentPassword}
              onChangeText={(value) => {
                setCurrentPassword(value);
                setError(null);
              }}
              password
              autoComplete="current-password"
            />
            <TextField
              label="New password"
              placeholder="At least 6 characters"
              placeholderTextColor={PLACEHOLDER}
              value={newPassword}
              onChangeText={(value) => {
                setNewPassword(value);
                setError(null);
              }}
              password
              autoComplete="new-password"
            />
            <TextField
              label="Confirm new password"
              placeholder="Repeat new password"
              placeholderTextColor={PLACEHOLDER}
              value={confirmPassword}
              onChangeText={(value) => {
                setConfirmPassword(value);
                setError(null);
              }}
              password
              autoComplete="new-password"
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.actions}>
              <Button title="Cancel" variant="secondary" onPress={onClose} style={styles.action} />
              <Button title="Update password" loading={saving} onPress={submit} style={styles.action} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlay,
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D0D0D0',
  },
  content: {
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    fontFamily: fonts.heading,
    fontSize: 26,
    lineHeight: 34,
    color: colors.primary,
  },
  avatarSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginVertical: spacing.xs,
  },
  avatarButtons: {
    flex: 1,
    gap: spacing.sm,
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  chipBtnText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.primary,
  },
  pressed: {
    opacity: 0.78,
  },
  error: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.dangerText,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  action: {
    flex: 1,
    paddingHorizontal: 14,
  },
});
