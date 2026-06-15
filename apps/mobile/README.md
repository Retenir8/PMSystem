# PMSystem Mobile

PMSystem Mobile is the worker-facing mobile application for field inspection, hazard reporting, and task closure.

## Stack

- `uni-app` + Vue 3 + TypeScript + Vite
- `uv-ui`
- `Pinia`

## Commands

```bash
pnpm install
pnpm dev:h5
pnpm build:h5
pnpm prepare:app-plus
pnpm lint
pnpm typecheck
```

## Android app-plus with edge inference

This project contains the UTS Android native mixed plugin `uni_modules/pm-vision-inference`.
Do not import `dist/build/app` into HBuilderX for the Android edge-inference build, because that
directory only contains bundled JS/CSS/static resources and does not contain the Kotlin native
source under `utssdk/app-android`.

Use this flow for real-device Android inference testing:

```bash
pnpm prepare:app-plus
```

Then open `D:/Desktop/PMSystem/apps/mobile` itself in HBuilderX 5.07+ and use
`Run -> Run to phone or simulator -> Android device`, or use native app cloud packaging.

## Notes

- H5 is used for daily preview and UI verification.
- App debugging and packaging should be done by opening this source project in HBuilderX.
- The current version ships mock services, mock WebSocket events, and backend-ready TypeScript interfaces.
