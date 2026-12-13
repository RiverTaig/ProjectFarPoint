import { useEffect, useRef, useState } from 'react';
import './activityVideo.css';

export default function ActivityVideo({ embedUrl, caption }: { embedUrl: string; caption?: string }) {
  const player = useRef<HTMLDivElement>(null);
  const [supported, setSupported] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setSupported(Boolean(document.fullscreenEnabled && player.current?.requestFullscreen));
    const changed = () => setFullscreen(document.fullscreenElement === player.current);
    document.addEventListener('fullscreenchange', changed);
    return () => { document.removeEventListener('fullscreenchange', changed); };
  }, []);
  async function toggleFullscreen() {
    setError('');
    try {
      if (document.fullscreenElement === player.current) await document.exitFullscreen();
      else await player.current?.requestFullscreen();
    } catch {
      setError('Your browser could not open fullscreen. Please try again.');
    }
  }
  return <figure className='route-story-video'>
    <div ref={player} className='activity-video-player'>
      <div className='route-story-video-frame'>
        <iframe src={embedUrl} referrerPolicy='strict-origin-when-cross-origin'
          title={caption || 'Activity video'}
          allow='accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share'
          allowFullScreen loading='lazy' />
      </div>
      {supported && <div className='activity-video-controls'>
        <button type='button' onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Exit video fullscreen' : 'View video fullscreen'}>
          <svg viewBox='0 0 24 24' aria-hidden='true' fill='none' stroke='currentColor' strokeWidth='1.8'>
            <path d={fullscreen ? 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5' : 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5'} />
          </svg>
          {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
        {error && <span role='status'>{error}</span>}
      </div>}
    </div>
    {caption && <figcaption>{caption}</figcaption>}
  </figure>;
}
