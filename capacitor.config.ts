import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'pt.bombado.app',
  appName: 'Bombado',
  webDir: 'dist',
  android: { allowMixedContent: false },
};

export default config;
