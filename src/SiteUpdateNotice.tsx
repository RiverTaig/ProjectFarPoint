import { useEffect, useState } from 'react';
import { siteVersion } from './siteVersion';
import './siteUpdateNotice.css';

export default function SiteUpdateNotice() {
  const [availableVersion, setAvailableVersion] = useState('');
  const [dismissedVersion, setDismissedVersion] = useState('');

  useEffect(() => {
    let lastCheck = -Infinity;
    let request: AbortController | undefined;
    let stopped = false;
    async function check() {
      if (document.visibilityState === 'hidden' || request || Date.now() - lastCheck < 30000) return;
      lastCheck = Date.now();
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const url = new URL(`${import.meta.env.BASE_URL}site-version.json`, window.location.origin);
        url.searchParams.set('check', String(Date.now()));
        const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (!stopped && data && typeof data === 'object' && 'version' in data
          && typeof data.version === 'string' && /^\d{6}-\d{4}$/.test(data.version)
          && data.version > siteVersion) setAvailableVersion(data.version);
      } catch {
        // Offline, a timed-out request, or a deployment in progress can wait for the next check.
      } finally {
        window.clearTimeout(timeout);
        request = undefined;
      }
    }
    void check();
    const onResume = () => { void check(); };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    window.addEventListener('pageshow', onResume);
    window.addEventListener('online', onResume);
    const interval = window.setInterval(onResume, 5 * 60 * 1000);
    return () => {
      stopped = true;
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('pageshow', onResume);
      window.removeEventListener('online', onResume);
    };
  }, []);

  if (!availableVersion || availableVersion === dismissedVersion) return null;
  function reload() {
    // A new document URL bypasses stale cached HTML, while retaining the current view's URL.
    const url = new URL(window.location.href);
    url.searchParams.set('_siteUpdate', availableVersion);
    window.location.replace(url.href);
  }
  return <aside className='site-update-notice' aria-label='Website update'>
    <div role='status'><strong>Update available</strong><p>A new version of Project Far Point is ready.</p></div>
    <div className='site-update-actions'>
      <button type='button' onClick={reload}>Reload</button>
      <button type='button' onClick={() => setDismissedVersion(availableVersion)}>Later</button>
    </div>
  </aside>;
}
