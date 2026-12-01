export const Platform = {
  OS: 'android',
  select: <T>(options: Record<string, T>) => options.android ?? options.default,
};

export const NativeModules: Record<string, unknown> = {};

export const DeviceEventEmitter = {
  addListener: () => ({ remove: () => {} }),
};

export const AppState = {
  addEventListener: () => ({ remove: () => {} }),
};

export const Linking = {
  openURL: async () => true,
};

export const Keyboard = {
  addListener: () => ({ remove: () => {} }),
};

export const StyleSheet = {
  create: <T extends Record<string, unknown>>(styles: T): T => styles,
  absoluteFill: {},
};
