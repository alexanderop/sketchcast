import { Case } from "@effect/ui/testing";

import { CameraDevice, CameraModel, CameraNoDeps, provideCamera } from "./Camera.ts";

// The fake device, so the workbench asks for no camera. The preview stays black.
const Camera = CameraNoDeps.pipe(provideCamera(CameraDevice.layerFake()));
const blocked = CameraNoDeps.pipe(
  provideCamera(CameraDevice.layerFake({ openFails: "NotAllowedError" })),
);

// Each case is at /__workbench/Camera/<key> while `pnpm exec vp dev` runs.
export const CameraCases = Case.make(Camera, {
  ready: { props: {} },
  filming: { props: {}, model: CameraModel.Recording({ elapsed: 12.4 }) },
});

export const BlockedCameraCases = Case.make(blocked, {
  blocked: { props: {} },
});
