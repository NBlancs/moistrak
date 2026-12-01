---
name: moistrak-mobile-ui
description: UI and layout guidelines for MOISTRAK React Native / Expo screens, modals, bottom sheets, forms, and buttons. Load BEFORE creating or editing any screen, modal, bottom sheet, form, or button in mobile/. Prevents Android keyboard overlap in modals, ensures single-line action buttons, and enforces MOISTRAK design tokens.
---

# MOISTRAK Mobile UI & Keyboard-Safe Layout Standards

Apply these rules whenever creating or modifying any React Native / Expo UI in `mobile/src/`.

---

## 1. Android & iOS Keyboard-Safe Modals (Mandatory)

On Android (especially Android 15+ / API 35–36 edge-to-edge), transparent `<Modal>` dialogs **do not** resize reliably with `windowSoftInputMode="adjustResize"`, and `<KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>` does **nothing** on Android—causing the soft keyboard to cover `TextInput` fields and action buttons.

### Always Do
- Wrap every form/input bottom sheet in the shared `<BottomSheetModal onClose={...}>` component (`mobile/src/components/ui/bottom-sheet-modal.tsx`).
- `<BottomSheetModal>` automatically:
  1. Tracks active keyboard height via `useKeyboardHeight()` (`mobile/src/hooks/use-keyboard-height.ts`) using `keyboardDidShow`/`keyboardDidHide` on Android and `keyboardWillShow`/`keyboardWillHide` on iOS.
  2. Lifts the sheet above the keyboard (`paddingBottom: keyboardHeight` on the backdrop).
  3. Constrains `maxHeight` to `windowHeight - keyboardHeight - insets.top - 16` via `computeSheetMetrics(...)` so the sheet never clips behind the status bar or keyboard.
  4. Renders content inside a `<ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>` with `statusBarTranslucent` on `<Modal>`.
- For full-screen forms (e.g., Login, Sign Up, custom screens with inputs), add `useKeyboardHeight()` bottom padding on Android (`Platform.OS === 'android' ? keyboardHeight : 0`) inside a `<ScrollView keyboardShouldPersistTaps="handled">`.

### Never Do
- Never write raw `<Modal transparent><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>` for modals containing text inputs.
- Never hardcode fixed `height` or omit `ScrollView` around form fields inside a modal.

---

## 2. Action Buttons & Single-Line Labels

- Use the shared `<Button>` component (`mobile/src/components/ui/button.tsx`), which centers text and enforces `numberOfLines={1}` + `adjustsFontSizeToFit` (`minimumFontScale={0.85}`).
- When placing two buttons side by side in a modal footer (`flexDirection: 'row'`, `gap: spacing.md`), apply `flex: 1` and `paddingHorizontal: 14` so labels like **Save changes** or **Update password** stay centered on a single line even on 360dp Android screens.

---

## 3. Avatars & Images

- Use `<Avatar uri={...} seed={...} size={...} />` (`mobile/src/components/avatar.tsx`), backed by `expo-image` with `cachePolicy="memory-disk"` and DiceBear Sprouts PNG fallback (`defaultSproutAvatar` in `mobile/src/utils/avatar.ts`).

---

## 4. Design Tokens & Verification

- Always use design tokens from `@/theme` (`colors`, `fonts`, `spacing`, `radius`, `shadow`).
- Before finishing any UI task, run `node mobile/scripts/preflight.mjs` (or `npm --prefix mobile run preflight`) to verify TypeScript, `expo lint` (including React Compiler rules), and Vitest suites pass with zero errors.
