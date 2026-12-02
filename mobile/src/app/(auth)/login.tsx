import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AuthScreen } from '@/components/auth/auth-screen';
import { BlobImage, BLOBS } from '@/components/blob-image';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { PLANT_IMAGES } from '@/constants/plant-images';
import { errorMessage } from '@/services';
import { loadRememberMe } from '@/services/session-storage';
import { useAuth } from '@/store/auth-provider';
import { colors, fonts, spacing } from '@/theme';
import { showAlert } from '@/utils/alert';
import { validateEmail, validatePassword } from '@/utils/validation';

type Errors = { email?: string; password?: string; form?: string };
type Busy = 'login' | 'reset' | null;

/** Figma 2 — Login. */
export default function LoginScreen() {
  const { signIn, requestPasswordReset } = useAuth();
  const { width } = useWindowDimensions();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<Busy>(null);

  useEffect(() => {
    let cancelled = false;
    loadRememberMe().then((pref) => {
      if (cancelled) return;
      setRememberMe(pref.enabled);
      if (pref.enabled) {
        if (pref.email) setEmail((current) => current || pref.email);
        if (pref.password) setPassword((current) => current || pref.password);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const submit = async () => {
    const next: Errors = { email: validateEmail(email), password: validatePassword(password) };
    setErrors(next);
    if (next.email || next.password) return;

    setBusy('login');
    try {
      await signIn(email, password, rememberMe);
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      setBusy(null);
    }
  };

  const forgotPassword = async () => {
    const emailError = validateEmail(email);
    if (emailError) {
      setErrors({ email: 'Enter your email above, then tap “Forgot Password”.' });
      return;
    }
    setBusy('reset');
    try {
      await requestPasswordReset(email);
      showAlert('Check your inbox', `If an account exists for ${email.trim()}, we've sent a password reset link.`);
    } catch (error) {
      showAlert('Could not send reset link', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const decorations = (
    <>
      <BlobImage source={PLANT_IMAGES.strawberry} shape={BLOBS.topLeft} width={width * 0.43} style={styles.topLeft} />
      <BlobImage source={PLANT_IMAGES.mango} shape={BLOBS.bottomRight} width={width * 0.37} style={styles.bottomRight} />
      <BlobImage source={PLANT_IMAGES.mango} shape={BLOBS.circle} width={width * 0.14} style={[styles.bubble, { left: width * 0.42 }]} />
    </>
  );

  return (
    <AuthScreen title="Login" decorations={decorations}>
      <View style={styles.form}>
        <TextField
          label="Please enter Email"
          placeholder="EMAIL"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            if (errors.email || errors.form) setErrors({ ...errors, email: undefined, form: undefined });
          }}
          error={errors.email}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <TextField
          label="Please enter Password"
          placeholder="PASSWORD"
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (errors.password || errors.form) setErrors({ ...errors, password: undefined, form: undefined });
          }}
          error={errors.password}
          password
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <View style={styles.optionsRow}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rememberMe }}
            accessibilityLabel="Remember me"
            onPress={() => setRememberMe((value) => !value)}
            hitSlop={8}
            disabled={busy !== null}
            style={styles.remember}>
            <MaterialCommunityIcons
              name={rememberMe ? 'checkbox-marked' : 'checkbox-blank-outline'}
              size={20}
              color={rememberMe ? colors.primary : colors.textMuted}
            />
            <Text style={styles.rememberText}>Remember me</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={forgotPassword} hitSlop={8} style={styles.forgot} disabled={busy !== null}>
            {busy === 'reset' ? (
              <ActivityIndicator size="small" color={colors.textMuted} />
            ) : (
              <Text style={styles.forgotText}>Forgot Password</Text>
            )}
          </Pressable>
        </View>
      </View>

      {!!errors.form && <Text style={styles.formError}>{errors.form}</Text>}

      <Button title="Login" emphasized loading={busy === 'login'} disabled={busy !== null && busy !== 'login'} onPress={submit} style={styles.submit} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>Don&apos;t have account?</Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.replace('/sign-up')}>
          <Text style={styles.link}>Sign up</Text>
        </Pressable>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  topLeft: { position: 'absolute', top: 0, left: 0 },
  bottomRight: { position: 'absolute', bottom: 0, right: 0 },
  bubble: { position: 'absolute', bottom: -18 },
  form: {
    gap: spacing.md,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.sm,
  },
  remember: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 28,
  },
  rememberText: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.text,
  },
  forgot: {
    minHeight: 28,
    justifyContent: 'center',
  },
  forgotText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: '#444',
  },
  formError: {
    marginTop: spacing.md,
    textAlign: 'center',
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.dangerText,
  },
  submit: {
    alignSelf: 'center',
    width: '62%',
    minWidth: 200,
    marginTop: spacing.xxl + spacing.sm,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: spacing.xl,
  },
  footerText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.black,
  },
  link: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.primary,
  },
});
