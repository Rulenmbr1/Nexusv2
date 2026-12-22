import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.inotes.app',
  appName: 'INotes',
  webDir: 'dist',
  ios: {
    scheme: 'INotes',
    contentInset: 'automatic',
    backgroundColor: '#F6F6F4',
    allowsLinkPreview: false,
    scrollEnabled: true,
    preferredContentMode: 'mobile',
  },
};

export default config;
