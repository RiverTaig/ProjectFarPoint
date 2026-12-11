import Point from '@arcgis/core/geometry/Point.js';
import type SceneView from '@arcgis/core/views/SceneView.js';
import type { ViewerLocation } from './useViewerLocation';

export function attachViewerLocation(view: SceneView, host: HTMLElement, location: ViewerLocation) {
  const dot = document.createElement('div');
  dot.className = 'viewer-location-dot viewer-location-3d';
  dot.setAttribute('role', 'img'); dot.setAttribute('aria-label', 'Your current location');
  dot.title = `Your location (accuracy approximately ${Math.round(location.accuracy)} m)`;
  host.append(dot);
  let frame = 0;
  function render() {
    frame = 0;
    // Do not project a dot through the far side of the globe.
    const camera = view.camera.position;
    const rad = Math.PI / 180;
    const lat = location.latitude * rad, cameraLat = (camera.latitude ?? 0) * rad;
    const facing = Math.sin(lat) * Math.sin(cameraLat) + Math.cos(lat) * Math.cos(cameraLat) * Math.cos((location.longitude - (camera.longitude ?? 0)) * rad);
    const point = new Point({ longitude: location.longitude, latitude: location.latitude });
    const elevated = view.groundView.elevationSampler?.queryElevation(point) ?? point;
    const screen = view.toScreen(elevated);
    const visible = view.ready && facing > 6371008.8 / (6371008.8 + Math.max(0, camera.z ?? 0)) && screen &&
      screen.x >= 0 && screen.y >= 0 && screen.x <= view.width && screen.y <= view.height;
    dot.hidden = !visible;
    if (screen) { dot.style.left = `${screen.x}px`; dot.style.top = `${screen.y}px`; }
  }
  function refresh() { if (!frame) frame = requestAnimationFrame(render); }
  const handle = view.watch(['camera', 'width', 'height', 'updating'], refresh);
  refresh();
  return () => { handle.remove(); cancelAnimationFrame(frame); dot.remove(); };
}
