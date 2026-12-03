import Point from '@arcgis/core/geometry/Point.js';
import type Graphic from '@arcgis/core/Graphic.js';
import type Polyline from '@arcgis/core/geometry/Polyline.js';
import type SceneView from '@arcgis/core/views/SceneView.js';
import { activityDirectionArrows } from './activityDirections';

export function attachActivityDirectionOverlay(
  view: SceneView, host: HTMLElement, getSelectedGraphic: () => Graphic | null,
) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.classList.add('activity-direction-overlay');
  svg.setAttribute('aria-hidden', 'true');
  host.append(svg);
  let frame = 0;

  function render() {
    frame = 0;
    svg.replaceChildren();
    // Keep the globe overview uncluttered. Reproject after navigation settles.
    if (!view.ready || !view.stationary || view.scale > 24000) return;
    svg.setAttribute('viewBox', `0 0 ${view.width} ${view.height}`);
    const fragment = document.createDocumentFragment();
    const selected = getSelectedGraphic();
    for (const graphic of selected ? [selected] : []) {
      if (graphic.geometry?.type !== 'polyline' || !graphic.visible) continue;
      const line = graphic.geometry as Polyline;
      if (view.extent && line.extent && !view.extent.intersects(line.extent)) continue;
      const elevated = view.groundView.elevationSampler?.queryElevation(line) ?? line;
      const paths = elevated.paths.map(path => path.map(([longitude, latitude, z]) => {
        const screen = view.toScreen(new Point({ longitude, latitude, z: z ?? 0 }));
        return screen ?? { x: NaN, y: NaN };
      }));
      // About 15 ground meters, capped at four pixels: nearby parallel roads
      // should not become "out-and-back" simply because the map is zoomed out.
      const reverseTolerance = Math.min(4, 15 * 3779.527559 / view.scale);
      for (const arrow of activityDirectionArrows(paths, view.width, view.height, reverseTolerance)) {
        const mark = document.createElementNS(ns, 'path');
        mark.setAttribute('d', arrow.bidirectional
          ? 'M-6 0H6 M2 -3L6 0 2 3 M-2 -3L-6 0 -2 3'
          : 'M-4 0H4 M0 -3L4 0 0 3');
        mark.setAttribute('transform', `translate(${arrow.x} ${arrow.y}) rotate(${arrow.angle})`);
        fragment.append(mark);
      }
    }
    svg.append(fragment);
  }

  function refresh() {
    // Hide immediately during camera movement rather than showing stale arrows.
    svg.style.visibility = view.stationary ? 'visible' : 'hidden';
    if (!frame) frame = requestAnimationFrame(render);
  }
  const handle = view.watch(['stationary', 'width', 'height', 'updating'], refresh);
  refresh();
  return {
    refresh,
    remove() { handle.remove(); cancelAnimationFrame(frame); svg.remove(); },
  };
}
