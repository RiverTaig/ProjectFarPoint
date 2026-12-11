import { useCallback, useEffect, useRef, useState } from 'react';

export type ViewerLocation = { longitude: number; latitude: number; accuracy: number };
export type ViewerLocationMapProps = { viewerLocation: ViewerLocation | null; locationFocusKey: number };

export function useViewerLocation() {
  const [position, setPosition] = useState<ViewerLocation | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [focusKey, setFocusKey] = useState(0);
  const watch = useRef<number | null>(null);
  const enabled = useRef(false);
  const focusPending = useRef(false);
  const generation = useRef(0);
  const stop = useCallback(() => {
    generation.current++;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }, []);
  const start = useCallback(() => {
    if (watch.current !== null) return;
    if (!navigator.geolocation || !window.isSecureContext) {
      setMessage('Location is unavailable in this browser.'); setBusy(false); return;
    }
    enabled.current = true;
    if (document.hidden) return;
    const current = ++generation.current;
    watch.current = navigator.geolocation.watchPosition(result => {
      if (current !== generation.current) return;
      const { longitude, latitude, accuracy } = result.coords;
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return;
      setPosition({ longitude, latitude, accuracy }); setBusy(false); setMessage('');
      if (focusPending.current) { focusPending.current = false; setFocusKey(key => key + 1); }
    }, error => {
      if (current !== generation.current) return;
      setBusy(false); focusPending.current = false;
      setMessage(error.code === 1 ? 'Location blocked. Allow location for this site in your browser settings.'
        : error.code === 3 ? 'Location timed out. Tap to try again.' : 'Location unavailable. Tap to try again.');
      // Retry starts a fresh watch; never leave a stale dot after an error.
      setPosition(null); enabled.current = false; stop();
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
  }, [stop]);
  const locate = useCallback(() => {
    setMessage('');
    if (position && watch.current !== null) { setFocusKey(key => key + 1); return; }
    focusPending.current = true; setBusy(true); start();
  }, [position, start]);
  useEffect(() => {
    let disposed = false;
    let permission: PermissionStatus | undefined;
    const permissionChanged = () => {
      if (disposed || !permission) return;
      if (permission.state === 'granted') start();
      else { enabled.current = false; stop(); setPosition(null); setBusy(false); }
    };
    // Checking permission does not prompt. The browser remains the authority;
    // neither permission nor coordinates are persisted in application storage.
    void navigator.permissions?.query({ name: 'geolocation' }).then(result => {
      if (disposed) return;
      permission = result; permission.addEventListener('change', permissionChanged); permissionChanged();
    }).catch(() => { /* Some browsers only support requesting via the button. */ });
    const visibilityChanged = () => {
      if (document.hidden) { stop(); setPosition(null); }
      else if (enabled.current) start();
    };
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      disposed = true; enabled.current = false; stop();
      permission?.removeEventListener('change', permissionChanged);
      document.removeEventListener('visibilitychange', visibilityChanged);
    };
  }, [start, stop]);
  return { position, busy, message, focusKey, locate };
}
