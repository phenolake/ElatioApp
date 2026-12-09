// Pick or capture a photo / video and upload it with the phone's GPS position.
// Photos taken with the camera get the GPS Map Camera style stamp (see stamp.tsx).
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';
import { upload } from './api';
import { Fix, getFix } from './gps';
import { stampCameraPhoto } from './stamp';

/** Asks "Gallery / Take photo". */
export function chooseSource(video: boolean): Promise<'camera' | 'gallery' | null> {
  return new Promise((resolve) => {
    Alert.alert(video ? 'Add video' : 'Add photo', undefined, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      { text: 'Gallery', onPress: () => resolve('gallery') },
      { text: video ? 'Record now' : 'Take photo', onPress: () => resolve('camera') },
    ], { cancelable: true, onDismiss: () => resolve(null) });
  });
}

export async function pickMedia(video: boolean, source: 'camera' | 'gallery', front = false) {
  const camera = source === 'camera';
  const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(camera ? 'Camera permission is needed. Allow it in phone Settings → Apps → Elatio.' : 'Allow Elatio to open your photos in phone Settings.');
  const opts: ImagePicker.ImagePickerOptions = {
    mediaTypes: video ? ['videos'] : ['images'],
    quality: 0.7,
    videoMaxDuration: 30,
    allowsEditing: false,
    cameraType: front ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
  };
  const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  if (a.fileSize && a.fileSize > 90 * 1024 * 1024) throw new Error('This video is too big (over 90 MB). Record a shorter one.');
  return a;
}

export type Ready = { uri: string; name: string; type: string; fix: Fix | null };

/** Camera photos get the location stamp; everything else is sent as it is. Returns null if the person cancelled. */
export async function prepareMedia(a: ImagePicker.ImagePickerAsset, video: boolean, camera: boolean, baseName: string): Promise<Ready | null> {
  if (camera && !video) {
    const s = await stampCameraPhoto({ uri: a.uri, width: a.width, height: a.height });
    if (!s) return null;
    return { uri: s.uri, name: `${baseName}.jpg`, type: 'image/jpeg', fix: s.fix };
  }
  let fix: Fix | null = null;
  try {
    fix = await getFix();
  } catch {}
  const ext = (a.fileName?.split('.').pop() || a.uri.split('.').pop() || (video ? 'mp4' : 'jpg')).toLowerCase().split('?')[0];
  return { uri: a.uri, name: `${baseName}.${ext}`, type: a.mimeType || (video ? 'video/mp4' : 'image/jpeg'), fix };
}

export function uploadReady<T = any>(path: string, r: Ready, fields: Record<string, string>) {
  return upload<T>(path, { uri: r.uri, name: r.name, type: r.type }, {
    ...fields,
    lat: r.fix ? String(r.fix.lat) : '',
    lng: r.fix ? String(r.fix.lng) : '',
    accuracy: r.fix?.accuracy != null ? String(r.fix.accuracy) : '',
  });
}
