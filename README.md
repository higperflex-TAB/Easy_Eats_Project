# QuickEats

## Project documents

- [Contributor and agent rules](./AGENTS.md)
- [Application design and structure](./APPLICATION_DESIGN.md)
- [Visual design system and style guide](./DESIGN_SYSTEM.md)

## Test on Android with Expo Go

Install **Expo Go** from Google Play on your Android phone. In Windows Command Prompt, run:

```cmd
cd /d "D:\Program Files\VIBE_Projects\App&Web_Projects\AppProjects\Easy eats\QuickEats"
npm install
npm run start:tunnel
```

When Expo shows the QR code, open Expo Go on your phone and scan it. Keep the
development server running while testing. The tunnel option works when the
phone and computer are on different networks or the local network blocks LAN
connections.

If both devices are on the same Wi-Fi, `npm start` uses the local network and
usually connects faster. `npm run android` is for launching an Android emulator
or a USB-connected device and requires Android tooling; it is not needed to
scan the QR code with Expo Go.
