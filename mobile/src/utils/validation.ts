const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value: string): string | undefined {
  if (!value.trim()) return 'Please enter your email.';
  if (!EMAIL_PATTERN.test(value.trim())) return "That email doesn't look right.";
  return undefined;
}

export function validatePassword(value: string): string | undefined {
  if (!value) return 'Please enter your password.';
  if (value.length < 6) return 'Password must be at least 6 characters.';
  return undefined;
}

export function validateName(value: string): string | undefined {
  if (value.trim().length < 2) return 'Please enter your name.';
  return undefined;
}
