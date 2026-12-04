import { useRef, useState } from 'react';
import type { ReactNode, PointerEvent } from 'react';
import './imageZoomSurface.css';

type Position = { x: number; y: number };
type Zoom = Position & { scale: number };
const initial: Zoom = { x: 0, y: 0, scale: 1 };

export default function ImageZoomSurface({ children }: { children: ReactNode }) {
  const surface = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const points = useRef(new Map<number, Position>());
  const current = useRef<Zoom>(initial);
  const baseline = useRef<{ zoom: Zoom; center: Position; distance: number } | null>(null);
  const [zoom, setZoom] = useState(initial);

  function gesture() {
    const p = [...points.current.values()];
    if (!p.length) return null;
    return p.length === 1 ? { center: p[0], distance: 0 } : {
      center: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 },
      distance: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y),
    };
  }
  function rebase() {
    const next = gesture();
    baseline.current = next ? { ...next, zoom: current.current } : null;
  }
  function apply(next: Zoom) {
    const stage = surface.current, media = content.current;
    if (!stage || !media) return;
    const scale = Math.max(1, Math.min(4, next.scale));
    const maxX = Math.max(0, (media.offsetWidth * scale - stage.clientWidth) / 2);
    const maxY = Math.max(0, (media.offsetHeight * scale - stage.clientHeight) / 2);
    const bounded = { scale, x: Math.max(-maxX, Math.min(maxX, next.x)), y: Math.max(-maxY, Math.min(maxY, next.y)) };
    current.current = bounded;
    setZoom(bounded);
  }
  function position(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
  }
  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    points.current.set(event.pointerId, position(event));
    event.currentTarget.setPointerCapture(event.pointerId);
    rebase();
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!points.current.has(event.pointerId)) return;
    event.stopPropagation();
    points.current.set(event.pointerId, position(event));
    const next = gesture(), base = baseline.current;
    if (!next || !base) return;
    const scale = Math.max(1, Math.min(4, base.distance > 0 ? base.zoom.scale * next.distance / base.distance : base.zoom.scale));
    const ratio = scale / base.zoom.scale;
    apply({ scale, x: next.center.x - (base.center.x - base.zoom.x) * ratio,
      y: next.center.y - (base.center.y - base.zoom.y) * ratio });
  }
  function end(event: PointerEvent<HTMLDivElement>) {
    points.current.delete(event.pointerId);
    rebase();
  }
  function changeScale(scale: number) {
    const ratio = scale / current.current.scale;
    apply({ scale, x: current.current.x * ratio, y: current.current.y * ratio });
    rebase();
  }

  return <>
    <div className='image-zoom-controls' aria-label='Image zoom controls'>
      <button type='button' aria-label='Zoom out image' disabled={zoom.scale <= 1} onClick={() => changeScale(Math.max(1, zoom.scale - 0.5))}>−</button>
      <button type='button' aria-label='Reset image zoom' onClick={() => { apply(initial); rebase(); }}>{Math.round(zoom.scale * 100)}%</button>
      <button type='button' aria-label='Zoom in image' disabled={zoom.scale >= 4} onClick={() => changeScale(Math.min(4, zoom.scale + 0.5))}>+</button>
    </div>
    <div ref={surface} className='image-zoom-surface' data-zoomed={zoom.scale > 1}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onDragStart={event => event.preventDefault()}>
      <div ref={content} className='image-zoom-content' style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}>{children}</div>
    </div>
  </>;
}
