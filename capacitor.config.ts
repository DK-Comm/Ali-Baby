import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.dkcomm.alibaby',
  appName: 'Ali-Baby',
  webDir: 'dist',
  plugins: {
    LocalNotifications: { iconColor: '#257de0' },
  },
}

export default config
