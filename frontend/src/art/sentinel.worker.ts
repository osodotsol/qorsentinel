import { renderSentinel } from "./sentinelScene";

// Renders the luminance map off the main thread so the hero text paints and stays interactive.
self.onmessage = () => {
  const lum = renderSentinel();
  (self as unknown as Worker).postMessage(lum, [lum.buffer]);
};
