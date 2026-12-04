import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from './supabaseClient';
import './activityEditor.css';
import ActivityMediaTools from './ActivityMediaTools';
import { imageTag, insertMediaTag } from './activityMediaTags';

type EditableActivity = { id: string; name: string; trail_name: string | null; text_description: string | null };
type EditorImage = { id: string; name: string; caption: string | null; storage_bucket: string; storage_path: string };

export default function ActivityEditor({ activity, images, onSaved, onImagesChanged }: {
  activity: EditableActivity; images: EditorImage[];
  onSaved: (activity: EditableActivity) => void; onImagesChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(activity.trail_name || activity.name);
  const [description, setDescription] = useState(activity.text_description || '');
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  function startEditing() {
    setTitle(activity.trail_name || activity.name);
    setDescription(activity.text_description || '');
    setMessage(''); setError(''); setOpen(true);
  }

  function insertImage(name: string) {
    setDescription(current => insertMediaTag(current, imageTag(name)));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy) return;
    if (!title.trim()) { setError('Enter an activity title.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const { data, error } = await supabase.from('project_activities')
        .update({ name: title.trim(), trail_name: title.trim(), text_description: description.trim() || null, updated_at: new Date().toISOString() })
        .eq('id', activity.id).select('id,name,trail_name,text_description').single();
      if (error) throw error;
      onSaved(data as EditableActivity);
      setOpen(false); setMessage('Activity saved.');
    } catch (error) {
      setError(error instanceof Error ? error.message : (error as { message?: string }).message || 'Could not save activity.');
    } finally { setBusy(false); }
  }

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy || !file) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) { setError('Choose a JPEG, PNG, WebP, or GIF image.'); return; }
    if (file.size > 10485760) { setError('Images must be 10 MB or smaller.'); return; }
    if (images.length >= 10) { setError('This activity already has the maximum of 10 images.'); return; }
    setBusy(true); setError(''); setMessage('');
    const name = `photo_${crypto.randomUUID().replaceAll('-', '')}`;
    const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[file.type];
    const path = `${activity.id}/${name}.${extension}`;
    let uploaded = false;
    try {
      const { error: uploadError } = await supabase.storage.from('project-activity-images').upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
      if (uploadError) throw uploadError;
      uploaded = true;
      const { error: imageError } = await supabase.from('project_activity_images').insert({
        activity_id: activity.id, name, storage_bucket: 'project-activity-images', storage_path: path,
        caption: caption.trim() || null, alt_text: caption.trim() || file.name,
        sort_order: images.length, content_type: file.type, size_bytes: file.size,
      });
      if (imageError) throw imageError;
      uploaded = false; // The file now has a durable image record.
      insertImage(name); onImagesChanged();
      setFile(null); setCaption('');
      if (fileInput.current) fileInput.current.value = '';
      setMessage('Image uploaded and added to the draft. Save activity to publish the description.');
    } catch (error) {
      if (uploaded) await supabase.storage.from('project-activity-images').remove([path]);
      setError(error instanceof Error ? error.message : (error as { message?: string }).message || 'Could not upload image.');
    } finally { setBusy(false); }
  }

  return <section className='activity-editor' aria-label='Activity editor'>
    {!open ? <button type='button' className='route-story-map-link' onClick={startEditing}>Edit activity</button> : <>
      <form onSubmit={save}>
        <h3>Edit activity</h3>
        <fieldset disabled={busy}>
          <label>Activity title<input autoFocus required maxLength={500} value={title} onChange={event => setTitle(event.target.value)} /></label>
          <label>Description<textarea aria-label='Description' rows={10} value={description} onChange={event => setDescription(event.target.value)} /></label>
          <p className='activity-editor-help'>Separate paragraphs with a blank line. Images appear where their image tags are placed in the description.</p>
          <ActivityMediaTools imageNames={images.map(image => image.name)} description={description} onChange={setDescription} disabled={busy} buttonClassName='route-story-map-link' />
          <div className='activity-editor-actions'><button className='route-story-map-link' type='submit'>Save activity</button><button className='route-story-map-link' type='button' onClick={() => { setOpen(false); setMessage(''); setError(''); }}>Cancel</button></div>
        </fieldset>
      </form>
      <form onSubmit={upload}>
        <h3>Add an image</h3>
        <fieldset disabled={busy}>
          <label>Image file<input ref={fileInput} type='file' accept='image/jpeg,image/png,image/webp,image/gif' required onChange={event => setFile(event.target.files?.[0] || null)} /></label>
          <label>Image caption<input value={caption} onChange={event => setCaption(event.target.value)} maxLength={1000} /></label>
          <p className='activity-editor-help'>Up to 10 images per activity, 10 MB each. Uploading adds an image tag to your draft. Uploaded files remain available if you cancel editing.</p>
          <button className='route-story-map-link' type='submit' disabled={!file}>Upload image</button>
        </fieldset>
      </form>
      {images.length > 0 && <div className='activity-editor-images' aria-label='Activity images'>{images.map(image => <div key={image.id}>
        <img src={supabase?.storage.from(image.storage_bucket).getPublicUrl(image.storage_path).data.publicUrl} alt={image.caption || image.name} loading='lazy' />
        <button className='route-story-map-link' type='button' disabled={busy} onClick={() => insertImage(image.name)}>Insert image{image.caption ? `: ${image.caption}` : ''}</button>
      </div>)}</div>}
    </>}
    {busy && <p role='status'>Saving changes…</p>}
    {message && <p className='activity-status' role='status'>{message}</p>}
    {error && <p className='activity-error' role='alert'>{error}</p>}
  </section>;
}
