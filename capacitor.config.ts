import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.dkcomm.alibaby',
  appName: 'Ali-Baby',
  webDir: 'dist',
  plugins: {
    LocalNotifications: { iconColor: '#257de0' },
    // Mise à jour à chaud en mode manuel : rien n'est envoyé à Capgo, les paquets viennent de GitHub (src/liveUpdate.ts).
    CapacitorUpdater: { autoUpdate: false, statsUrl: '', channelUrl: '', updateUrl: '', appReadyTimeout: 15000, resetWhenUpdate: true },
  },
}

export default config
