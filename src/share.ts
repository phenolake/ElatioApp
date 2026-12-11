// Sends the stamped check in / check out selfie to WhatsApp (2026-12-11).
// Android does not let an app post to WhatsApp by itself, so this opens the phone's share sheet with the photo:
// the person taps WhatsApp → the attendance group → Send. WhatsApp shows the group near the top after the first time.
import * as Sharing from 'expo-sharing';

export async function sharePhotoToWhatsApp(uri: string, action: 'in' | 'out'): Promise<boolean> {
  try {
    if (!(await Sharing.isAvailableAsync())) return false;
    await Sharing.shareAsync(uri, {
      mimeType: 'image/jpeg',
      dialogTitle: `Send ${action === 'in' ? 'check in' : 'check out'} photo → WhatsApp → attendance group`,
    });
    return true;
  } catch {
    return false; // share sheet could not open – the attendance and the uploaded selfie are already saved
  }
}
