export type MapFailure = 'graphics' | 'loading' | 'manual';
export function supportsWebGL2() {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}
export function graphicsInstructions(userAgent: string) {
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'On iPhone or iPad, update iOS and reopen your browser. You can continue using the 2D map.';
  if (/Edg\//.test(userAgent)) return 'In Edge, open Settings → System and performance. Turn on “Use graphics acceleration when available,” then restart Edge.';
  if (/Chrome\//.test(userAgent)) return 'In Chrome, open Settings → System. Turn on “Use graphics acceleration when available,” then click Relaunch.';
  return 'Update your browser. If it offers a graphics or hardware acceleration setting, enable it and restart the browser. You can also try another browser.';
}
