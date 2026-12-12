// A tour is a recorded list of viewport states plus the legend rectangles the
// author saw at record time. Replaying applies exactly those original ranges and
// must reproduce the same clipped slices, independent of how a live map got there.

export function recordTour(steps) {
  return {
    viewport: steps[0]?.viewport,
    steps: steps.map((s) => ({
      panX: s.panX,
      panY: s.panY,
      upperOpen: s.upperOpen,
    })),
  };
}

// Replay drives the same createScene path a cold start uses, so a generated
// tour page reproduces the original slices from the recorded ranges alone.
export function replayTour(tour, makeScene) {
  return tour.steps.map((step) => makeScene(step.panX, step.panY, step.upperOpen));
}
