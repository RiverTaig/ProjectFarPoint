import { useState } from 'react';
import { carouselTag, insertMediaTag, videoTag } from './activityMediaTags';
import './activityMediaTools.css';

export default function ActivityMediaTools({ imageNames, description, onChange, disabled = false, buttonClassName }: {
  imageNames: string[]; description: string; onChange: (value: string) => void;
  disabled?: boolean; buttonClassName: string;
}) {
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  function insert(kind: 'carousel' | 'video') {
    setError(''); setMessage('');
    try {
      const tag = kind === 'carousel' ? carouselTag(imageNames) : videoTag(url);
      const next = insertMediaTag(description, tag);
      onChange(next);
      setMessage(next === description ? 'This tag is already in the description.'
        : kind === 'carousel' ? 'Image carousel added to the description in image order.' : 'Video tag added to the description.');
      if (kind === 'video') setUrl('');
    } catch (failure) { setError((failure as Error).message); }
  }
  return <div className='activity-media-tools' aria-label='Add media to description'>
    <button type='button' className={buttonClassName} disabled={disabled || !imageNames.length} onClick={() => insert('carousel')}>
      Add all images as carousel
    </button>
    <p className='activity-media-help'>Adds the images below in order to the description. To place a single image, use its Insert image button.</p>
    <div className='activity-video-tools'>
      <label>YouTube video URL<input type='text' inputMode='url' value={url} disabled={disabled} onChange={event => setUrl(event.target.value)} placeholder='https://youtu.be/…' /></label>
      <button type='button' className={buttonClassName} disabled={disabled || !url.trim()} onClick={() => insert('video')}>Insert video</button>
    </div>
    {message && <p role='status' className='activity-media-help'>{message}</p>}
    {error && <p role='alert' className='activity-error'>{error}</p>}
  </div>;
}
