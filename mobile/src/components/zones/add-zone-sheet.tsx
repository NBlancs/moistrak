import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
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

import { Button } from '@/components/ui/button';
import { ChipRow } from '@/components/ui/chip-row';
import { StatusChip } from '@/components/ui/status-chip';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { PLANT_IMAGE_OPTIONS, PLANT_IMAGES, resolvePlantImage } from '@/constants/plant-images';
import { errorMessage } from '@/services';
import { useMoistrak } from '@/store/moistrak-provider';
import { colors, fonts, radius, spacing } from '@/theme';
import type { Zone, ZoneImage } from '@/types/domain';

const CHANNELS = [1, 2, 3, 4, 5, 6, 7, 8];
const PLACEHOLDER = '#A3A9A5';

type ZoneFormSheetProps = {
  /** Existing zone to edit, or omit to create a new zone. */
  zone?: Zone;
  onClose: () => void;
  onSaved: (zone: Zone) => void;
};

/** Bottom sheet for "+ Add zone" and editing an existing zone. Mount only while open. */
export function ZoneFormSheet({ zone, onClose, onSaved }: ZoneFormSheetProps) {
  const isEdit = Boolean(zone);
  const insets = useSafeAreaInsets();
  const { zones, system, settings, addZone, updateZone, uploadZonePhoto } = useMoistrak();
  const usedChannels = zones.filter((item) => item.id !== zone?.id).map((item) => item.sensorChannel);
  const liveChannels = system?.liveChannels ?? [];

  const isPresetImage = Boolean(zone?.image && zone.image in PLANT_IMAGES);
  const [plant, setPlant] = useState(zone?.plant ?? '');
  const [name, setName] = useState(zone?.name ?? '');
  const [image, setImage] = useState<ZoneImage>(zone?.image ?? 'strawberry');
  const [customPhotoUri, setCustomPhotoUri] = useState<string | null>(
    zone && !isPresetImage ? zone.image : null,
  );
  const [channel, setChannel] = useState<number | null>(() => {
    if (zone) return zone.sensorChannel;
    const freeLive = liveChannels.find((ch) => !usedChannels.includes(ch));
    return freeLive ?? CHANNELS.find((item) => !usedChannels.includes(item)) ?? null;
  });
  const [threshold, setThreshold] = useState(zone?.baseThreshold ?? settings?.defaultThreshold ?? 40);
  const [error, setError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  const pickPhoto = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Allow photo library access to upload a plant picture.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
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

    setUploadingPhoto(true);
    try {
      const uploadedUrl = await uploadZonePhoto(asset.base64, mime);
      setCustomPhotoUri(uploadedUrl);
      setImage(uploadedUrl);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const submit = async () => {
    const plantName = plant.trim();
    if (plantName.length < 2) {
      setError('Enter the plant name.');
      return;
    }
    if (channel === null) {
      setError('All sensor channels are in use.');
      return;
    }
    if (uploadingPhoto) {
      setError('Please wait for the photo upload to finish.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const zoneName = name.trim() || `${plantName} Pot`;
      const saved = zone
        ? await updateZone(zone.id, {
            plant: plantName,
            name: zoneName,
            image,
            sensorChannel: channel,
            baseThreshold: threshold,
          })
        : await addZone({
            plant: plantName,
            name: zoneName,
            image,
            sensorChannel: channel,
            baseThreshold: threshold,
          });
      onSaved(saved);
    } catch (caught) {
      setError(errorMessage(caught));
      setSaving(false);
    }
  };

  const esp32Available = Boolean(system?.online);
  const esp32ChannelSummary =
    liveChannels.length > 0
      ? `Real-time sensor on ${liveChannels.map((ch) => `CH ${ch}`).join(', ')}`
      : system?.simulated
        ? 'Currently in simulated demo mode'
        : 'Waiting for sensor heartbeat';

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close zone form" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={styles.handle} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text style={styles.title} accessibilityRole="header">
              {isEdit ? 'Edit zone' : 'Add zone'}
            </Text>

            {system && (
              <View style={styles.deviceBox}>
                <View style={styles.deviceIcon}>
                  <MaterialCommunityIcons
                    name="chip"
                    size={20}
                    color={esp32Available ? colors.primary : colors.dangerText}
                  />
                </View>
                <View style={styles.deviceCopy}>
                  <Text style={styles.deviceTitle}>{system.deviceName}</Text>
                  <Text style={styles.deviceMeta}>
                    {esp32Available ? `${system.wifi.ssid} · ${system.ipAddress}` : 'Offline'} · {esp32ChannelSummary}
                  </Text>
                </View>
                <StatusChip
                  tone={esp32Available ? (system.simulated ? 'warning' : 'good') : 'danger'}
                  label={esp32Available ? (system.simulated ? 'Demo' : 'Live') : 'Offline'}
                />
              </View>
            )}

            <TextField
              label="Plant name"
              placeholder="e.g. Strawberry"
              placeholderTextColor={PLACEHOLDER}
              value={plant}
              onChangeText={(value) => {
                setPlant(value);
                setError(null);
              }}
              autoCapitalize="words"
            />
            <TextField
              label="Zone name (optional)"
              placeholder={`${plant.trim() || 'Strawberry'} Pot`}
              placeholderTextColor={PLACEHOLDER}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />

            <Text style={styles.label}>Soil sensor channel on the ESP32</Text>
            <ChipRow
              wrap
              variant="outlined"
              options={CHANNELS.map((item) => {
                const isLive = liveChannels.includes(item);
                const owner = zones.find((z) => z.id !== zone?.id && z.sensorChannel === item);
                return {
                  key: String(item),
                  label: isLive ? `CH ${item} · Live` : owner ? `CH ${item} (${owner.plant})` : `CH ${item}`,
                  disabled: usedChannels.includes(item),
                };
              })}
              selected={String(channel)}
              onSelect={(key) => setChannel(Number(key))}
            />

            <Text style={styles.label}>Photo</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
              {PLANT_IMAGE_OPTIONS.map((option) => {
                const selected = option.key === image;
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${option.label} photo`}
                    onPress={() => setImage(option.key)}
                    style={styles.photoOption}>
                    <Image
                      source={PLANT_IMAGES[option.key]}
                      style={[styles.photo, selected && styles.photoSelected]}
                      contentFit="cover"
                    />
                    <Text style={[styles.photoLabel, selected && styles.photoLabelSelected]}>{option.label}</Text>
                  </Pressable>
                );
              })}

              {customPhotoUri && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: image === customPhotoUri }}
                  accessibilityLabel="Uploaded plant photo"
                  onPress={() => setImage(customPhotoUri)}
                  style={styles.photoOption}>
                  <Image
                    source={resolvePlantImage(customPhotoUri)}
                    style={[styles.photo, image === customPhotoUri && styles.photoSelected]}
                    contentFit="cover"
                  />
                  <Text style={[styles.photoLabel, image === customPhotoUri && styles.photoLabelSelected]}>
                    Custom
                  </Text>
                </Pressable>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Upload plant photo"
                disabled={uploadingPhoto}
                onPress={pickPhoto}
                style={styles.photoOption}>
                <View style={[styles.photo, styles.uploadButton]}>
                  {uploadingPhoto ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : (
                    <MaterialCommunityIcons name="plus" size={26} color={colors.primary} />
                  )}
                </View>
                <Text style={styles.photoLabel}>{customPhotoUri ? 'Change' : 'Upload'}</Text>
              </Pressable>
            </ScrollView>

            <View style={styles.thresholdHeader}>
              <Text style={styles.label}>Moisture threshold</Text>
              <Text style={styles.thresholdValue}>{threshold}%</Text>
            </View>
            <Slider
              accessibilityLabel="Moisture threshold"
              minimumValue={10}
              maximumValue={80}
              step={1}
              value={threshold}
              onValueChange={(value) => setThreshold(Math.round(value))}
              minimumTrackTintColor={colors.primary}
              maximumTrackTintColor={colors.track}
              thumbTintColor={colors.primary}
            />
            <Text variant="caption">The pump starts automatically when soil moisture drops below this level.</Text>

            {!!error && <Text style={styles.error}>{error}</Text>}

            <View style={styles.actions}>
              <Button title="Cancel" variant="secondary" onPress={onClose} style={styles.action} />
              <Button
                title={isEdit ? 'Save changes' : 'Add zone'}
                loading={saving}
                disabled={uploadingPhoto}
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

/** Backwards-compatible wrapper for creating a zone. */
export function AddZoneSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (zone: Zone) => void }) {
  return <ZoneFormSheet onClose={onClose} onSaved={onCreated} />;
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
  deviceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  deviceIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deviceCopy: {
    flex: 1,
    gap: 2,
  },
  deviceTitle: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    color: colors.text,
  },
  deviceMeta: {
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textMuted,
  },
  label: {
    fontFamily: fonts.bodySemiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
    marginTop: spacing.sm,
  },
  photos: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingRight: spacing.md,
  },
  photoOption: {
    alignItems: 'center',
    gap: 4,
  },
  photo: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  photoSelected: {
    borderColor: colors.primary,
  },
  uploadButton: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  photoLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.textMuted,
  },
  photoLabelSelected: {
    fontFamily: fonts.bodySemiBold,
    color: colors.primary,
  },
  thresholdHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  thresholdValue: {
    fontFamily: fonts.bodyBold,
    fontSize: 16,
    color: colors.primary,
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
