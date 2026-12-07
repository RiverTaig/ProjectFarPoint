import { Component, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { graphicsInstructions, supportsWebGL2, type MapFailure } from './mapSupport';
import './mapFallback.css';

class MapBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function ResilientMap({ render3D, render2D, onReadyChange }: {
  render3D: (onFailure: (reason: MapFailure) => void, onReady: (ready: boolean) => void) => ReactNode;
  render2D: (onReady: (ready: boolean) => void) => ReactNode;
  onReadyChange: (ready: boolean) => void;
}) {
  const [reason, setReason] = useState<MapFailure | null>(() => supportsWebGL2() ? null : 'graphics');
  const [attempt, setAttempt] = useState(0);
  const [rasterFailed, setRasterFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const readyRef = useRef(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const fallBack = useCallback((failure: MapFailure) => {
    clearTimeout(timer.current); onReadyChange(false); setReason(failure);
  }, [onReadyChange]);
  const onReady = useCallback((ready: boolean) => {
    // Ignore cleanup notifications from the 3D view being replaced by 2D.
    if (!ready) return;
    readyRef.current = true; clearTimeout(timer.current); onReadyChange(true);
  }, [onReadyChange]);
  useEffect(() => {
    if (reason === null) {
      if (!readyRef.current) timer.current = setTimeout(() => fallBack('loading'), 35000);
    }
    return () => clearTimeout(timer.current);
  }, [reason, attempt, fallBack]);
  useEffect(() => () => onReadyChange(false), [onReadyChange]);
  useEffect(() => {
    const node = contentRef.current;
    const lost = () => fallBack('graphics');
    node?.addEventListener('webglcontextlost', lost, true);
    return () => node?.removeEventListener('webglcontextlost', lost, true);
  }, [fallBack]);
  function retry() {
    if (!supportsWebGL2()) { setReason('graphics'); return; }
    readyRef.current = false; onReadyChange(false); setAttempt(value => value + 1); setReason(null);
  }
  return <div className={`resilient-map${reason ? ' resilient-map-2d' : ''}`}>
    {reason !== null && <div className='map-fallback-notice' role='status'>
      <div><strong>Showing the 2D map</strong><p>{reason === 'graphics'
        ? 'The 3D globe is unavailable with your current browser or graphics settings.'
        : reason === 'loading' ? 'The 3D map could not finish loading.' : 'You switched to the 2D map.'} Your activities, photos, search, and progress are still available.</p></div>
      <div className='map-fallback-actions'>
        <details><summary>How to enable 3D</summary><p>{reason === 'loading' ? 'Check your connection and try 3D again. If it still fails, ' : ''}{graphicsInstructions(navigator.userAgent)} After restarting, reopen this page. The website cannot change browser settings for you.</p></details>
        <button type='button' onClick={retry}>Try 3D again</button>
      </div>
    </div>}
    <div className='resilient-map-content' ref={contentRef}>
      {reason === null ? <MapBoundary key={attempt} onFailure={() => fallBack('graphics')}>
        {render3D(fallBack, onReady)}
      </MapBoundary> : rasterFailed ? <div className='map-fallback-loading' role='alert'>
        <p>The 2D map could not open. Activities, photos, search, and progress totals are still available.</p>
        <button type='button' onClick={() => window.location.reload()}>Reload page</button>
      </div> : <MapBoundary onFailure={() => setRasterFailed(true)}><Suspense fallback={<p className='map-fallback-loading' role='status'>Opening 2D map…</p>}>
          {render2D(onReady)}
        </Suspense></MapBoundary>}
      {reason === null && <button type='button' className='map-switch-2d' onClick={() => fallBack('manual')}>Use 2D map</button>}
    </div>
  </div>;
}
