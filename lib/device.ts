import type { DeviceInfo, DeviceKind } from './types';

interface UserAgentDataLike {
  platform?: string;
}

const FALLBACK_DEVICE: DeviceInfo = {
  kind: 'unknown',
  name: 'This device',
  browser: 'Browser',
  os: 'Unknown',
};

export function detectDevice(): DeviceInfo {
  if (typeof navigator === 'undefined') return FALLBACK_DEVICE;

  const ua = navigator.userAgent;
  const uaData = (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData;
  const platform = uaData?.platform || navigator.platform || '';

  const isIPad = /iPad/i.test(ua) || (platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isTablet = isIPad || /Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
  const isPhone = !isTablet && /Mobi|Android|iPhone|iPod|Windows Phone/i.test(ua);

  const kind: DeviceKind = isTablet ? 'tablet' : isPhone ? 'phone' : 'laptop';

  let os = 'Unknown OS';
  if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPod/i.test(ua)) os = 'iPhone';
  else if (isIPad) os = 'iPad';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua) || /EdgA\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return { kind, browser, os, name: `${browser} on ${os}` };
}

export function deviceKindLabel(kind: DeviceKind): string {
  switch (kind) {
    case 'phone':
      return 'Phone';
    case 'tablet':
      return 'Tablet';
    case 'laptop':
      return 'Computer';
    default:
      return 'Device';
  }
}
