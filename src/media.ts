// Pick or capture a photo / video and upload it with the phone's GPS position.
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';
import { upload } from './api';
import { getFix } from './gps';

/** Asks "Gallery / Take photo", returns the picked asset or null if cancelled. */
export function chooseSource(video: boolean): Promise<'camera' | 'gallery' | null> {
  return new Promise((resolve) => {
    Alert.alert(video ? 'Add video' : 'Add photo', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      { text: 'Gallery', onPress: () => resolve('gallery') },
      { text: video ? 'Record now' : 'Take photo', onPress: () => resolve('camera') },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

export async function pickMedia(video: boolean, source: 'camera' | 'gallery') {
  const camera = source === 'camera';
  const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(camera ? 'Camera permission is needed. Allow it in phone Settings → Apps → Elatio.' : 'Allow Elatio to open your photos in phone Settings.');
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: video ? ['videos'] : ['images'], quality: 0.6, videoMaxDuration: 30, allowsEditing: false };
  const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (a.fileSize && a.fileSize > 90 * 1024 * 1024) throw new Error('This video is too big (over 90 MB). Record a shorter one.');
  return a;
}

export async function uploadMedia<T = any>(path: string, a: ImagePicker.ImagePickerAsset, video: boolean, baseName: string, fields: Record<string, string>) {
  let fix: { lat: number; lng: number; accuracy: number | null } | null = null;
  try {
    fix = await getFix();
  } catch {}
  const ext = (a.fileName?.split('.').pop() || a.uri.split('.').pop() || (video ? 'mp4' : 'jpg')).toLowerCase().split('?')[0];
  const type = a.mimeType || (video ? 'video/mp4' : 'image/jpeg');
  return upload<T>(path, { uri: a.uri, name: `${baseName}.${ext}`, type }, {
    ...fields,
    lat: fix ? String(fix.lat) : '',
    lng: fix ? String(fix.lng) : '',
    accuracy: fix?.accuracy != null ? String(fix.accuracy) : '',
  });
}
