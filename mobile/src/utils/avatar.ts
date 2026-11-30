const DICEBEAR_SPROUTS_PNG = 'https://api.dicebear.com/11.x/sprouts/png';

/** Deterministic DiceBear Sprouts PNG avatar URL seeded by the user's ID (or fallback). */
export function defaultSproutAvatar(seed: string): string {
  return `${DICEBEAR_SPROUTS_PNG}?seed=${encodeURIComponent(seed.trim() || 'moistrak')}`;
}

/** Generates a fresh randomized DiceBear Sprouts PNG avatar URL. */
export function randomSproutAvatar(): string {
  const seed = `sprout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return defaultSproutAvatar(seed);
}
