import { StyleSheet } from 'react-native';
import { useEffect } from 'react';
import * as ScreenCapture from 'expo-screen-capture';
import { WebView } from 'react-native-webview';

export default function ResourcePreview({ uri }: { uri: string }) {
  useEffect(() => {
    void ScreenCapture.preventScreenCaptureAsync();
    return () => {
      void ScreenCapture.allowScreenCaptureAsync();
    };
  }, []);

  return (
    <WebView
      source={{ uri }}
      originWhitelist={['*']}
      allowFileAccess
      allowingReadAccessToURL={uri}
      style={styles.preview}
    />
  );
}

const styles = StyleSheet.create({
  preview: { flex: 1, backgroundColor: '#FFFFFF' },
});
