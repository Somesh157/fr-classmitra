import Constants from 'expo-constants';

export function getApiUrl(): string {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  const apiUrl = configuredUrl || (host ? `http://${host}:4000/api` : 'http://localhost:4000/api');

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(apiUrl);
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL must be an absolute HTTP or HTTPS URL.');
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('EXPO_PUBLIC_API_URL must use HTTP or HTTPS.');
  }
  if (!__DEV__ && !configuredUrl) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the production API URL before building the app.');
  }
  if (!__DEV__ && parsedUrl.protocol !== 'https:') {
    throw new Error('Production API URLs must use HTTPS.');
  }

  return apiUrl;
}
