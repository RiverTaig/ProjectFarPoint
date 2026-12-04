const imageName = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function cleanNames(names: string[]) {
  const cleaned = names.map(name => name.trim());
  if (!cleaned.length) throw new Error('Add an image first.');
  if (cleaned.some(name => !imageName.test(name))) {
    throw new Error('Give each image a name using letters, numbers, underscores or hyphens (up to 64 characters).');
  }
  if (new Set(cleaned.map(name => name.toLowerCase())).size !== cleaned.length) {
    throw new Error('Give each image a unique name before adding the carousel.');
  }
  return cleaned;
}

export function imageTag(name: string) {
  return `{Image name="${cleanNames([name])[0]}"}`;
}

export function carouselTag(names: string[]) {
  return `{ImageCarousel images="${cleanNames(names).join(',')}"}`;
}

export function videoTag(rawUrl: string) {
  let url: URL;
  try { url = new URL(rawUrl.trim()); } catch { throw new Error('Enter a YouTube video URL.'); }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  const parts = url.pathname.split('/').filter(Boolean);
  const id = host === 'youtu.be' ? parts[0]
    : host === 'youtube.com' ? (parts[0] === 'watch' ? url.searchParams.get('v')
      : ['shorts', 'embed', 'live'].includes(parts[0]) ? parts[1] : null) : null;
  if (!['https:', 'http:'].includes(url.protocol) || !id || !/^[A-Za-z0-9_-]+$/.test(id)) {
    throw new Error('Enter a YouTube watch, Shorts, or share URL.');
  }
  // Keep start-time parameters, but never allow attribute or shortcode delimiters.
  return `{Video url="${url.href.replace(/["{}]/g, c => encodeURIComponent(c))}"}`;
}

export function insertMediaTag(description: string, tag: string) {
  if (description.includes(tag)) return description;
  if (tag.startsWith('{ImageCarousel ')) {
    const placeholder = /\{ImageCarousel\s+images\s*=\s*(["'])(?:\s*|please\s*,\s*add\s*,\s*images\s*,\s*here!?)\1\s*\}/i;
    if (placeholder.test(description)) return description.replace(placeholder, () => tag);
  }
  return `${description.trimEnd()}${description.trim() ? '\n\n' : ''}${tag}`;
}
