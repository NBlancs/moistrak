import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AuthScreen } from '@/components/auth/auth-screen';
import { BlobImage, BLOBS } from '@/components/blob-image';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { PLANT_IMAGES } from '@/constants/plant-images';
import { errorMessage } from '@/services';
import { useAuth } from '@/store/auth-provider';
import { colors, fonts, spacing } from '@/theme';
import { validateEmail, validateName, validatePassword } from '@/utils/validation';

type Errors = { name?: string; email?: string; password?: string; form?: string };

/** Figma 3 — Sign Up. */
export default function SignUpScreen() {
  const { signUp } = useAuth();
  const { width } = useWindowDimensions();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);

  const clear = (field: keyof Errors) => {
    if (errors[field] || errors.form) setErrors({ ...errors, [field]: undefined, form: undefined });
  };

  const submit = async () => {
    const next: Errors = {
      name: validateName(name),
      email: validateEmail(email),
      password: validatePassword(password),
    };
    setErrors(next);
    if (next.name || next.email || next.password) return;

    setLoading(true);
    try {
      await signUp(name, email, password);
    } catch (error) {
      setErrors({ form: errorMessage(error) });
      setLoading(false);
    }
  };

  const decorations = (
    <>
      <BlobImage source={PLANT_IMAGES.seedlings} shape={BLOBS.topRight} width={width * 0.4} style={styles.topRight} />
      <BlobImage source={PLANT_IMAGES.lemon} shape={BLOBS.bottomLeft} width={width * 0.33} style={styles.bottomLeft} />
    </>
  );

  return (
    <AuthScreen title="Sign Up" decorations={decorations}>
      <View style={styles.form}>
        <TextField
          label="Please enter your name"
          placeholder="NAME"
          value={name}
          onChangeText={(value) => {
            setName(value);
            clear('name');
          }}
          error={errors.name}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
        />
        <TextField
          label="Please enter Email"
          placeholder="EMAIL"
          value={email}
          onChangeText={(value) => {
            setEmail(value);
            clear('email');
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
            clear('password');
          }}
          error={errors.password}
          password
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
      </View>

      {!!errors.form && <Text style={styles.formError}>{errors.form}</Text>}

      <Button title="Sign Up" emphasized loading={loading} onPress={submit} style={styles.submit} />

      <View style={styles.footer}>
        <Text style={styles.footerText}>Already Registered?</Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.replace('/login')}>
          <Text style={styles.link}>Login</Text>
        </Pressable>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  topRight: { position: 'absolute', top: 0, right: 0 },
  bottomLeft: { position: 'absolute', bottom: 0, left: 0 },
  form: {
    gap: spacing.md,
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
    marginTop: spacing.xxl + spacing.lg,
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
