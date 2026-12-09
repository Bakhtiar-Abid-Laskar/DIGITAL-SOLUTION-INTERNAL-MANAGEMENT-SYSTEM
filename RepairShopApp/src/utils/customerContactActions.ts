import { Linking, Platform } from 'react-native';
import { buildGoogleMapsWebUrl, buildMapsUrl, buildTelUrl } from '@repairshop/shared';

export async function openPhoneDialer(
  phone: string | null | undefined
): Promise<{ success: boolean; error?: string }> {
  const telUrl = buildTelUrl(phone);
  if (!telUrl) {
    return { success: false, error: 'Phone number is not available.' };
  }

  try {
    await Linking.openURL(telUrl);
    return { success: true };
  } catch {
    return { success: false, error: 'Unable to open phone dialer on this device.' };
  }
}

export async function openAddressInMaps(
  address: string | null | undefined
): Promise<{ success: boolean; error?: string }> {
  const webUrl = buildGoogleMapsWebUrl(address);
  if (!webUrl) {
    return { success: false, error: 'Customer address is not provided.' };
  }

  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined') {
        window.open(webUrl, '_blank', 'noopener,noreferrer');
      } else {
        await Linking.openURL(webUrl);
      }
      return { success: true };
    } catch {
      return { success: false, error: 'Could not open Maps.' };
    }
  }

  const nativePlatform = Platform.OS === 'ios' ? 'ios' : 'android';
  const nativeUrl = buildMapsUrl(address, nativePlatform);

  try {
    if (nativeUrl) {
      const canOpenNative = await Linking.canOpenURL(nativeUrl);
      if (canOpenNative) {
        await Linking.openURL(nativeUrl);
        return { success: true };
      }
    }
    await Linking.openURL(webUrl);
    return { success: true };
  } catch {
    return { success: false, error: 'No maps application available to open this address.' };
  }
}
