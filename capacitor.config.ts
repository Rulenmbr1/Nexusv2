import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.inotes.app',
  appName: 'NeXus',
  webDir: 'dist',
  ios: {
    scheme: 'NeXus',
    contentInset: 'automatic',
    backgroundColor: '#090B12',
    allowsLinkPreview: false,
    scrollEnabled: true,
    preferredContentMode: 'mobile',
  },
};

export default config;
