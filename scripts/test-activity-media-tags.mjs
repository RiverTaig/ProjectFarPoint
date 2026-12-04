import assert from 'node:assert/strict';
import { imageTag, carouselTag, videoTag, insertMediaTag } from '../src/activityMediaTags.ts';
const tag = carouselTag(['strava_2', ' strava_1 ']);
assert.equal(tag, '{ImageCarousel images="strava_2,strava_1"}');
assert.equal(insertMediaTag('My walk.\n\n{ImageCarousel images="please,add,images,here!"}', tag), `My walk.\n\n${tag}`);
assert.equal(insertMediaTag('Before\n{ImageCarousel images=""}\nAfter', tag), `Before\n${tag}\nAfter`);
assert.equal(insertMediaTag(`My walk.\n\n${tag}`, tag), `My walk.\n\n${tag}`);
assert.equal(insertMediaTag('Keep my story.', imageTag(' camp ')), 'Keep my story.\n\n{Image name="camp"}');
assert.equal(insertMediaTag('{ImageCarousel images="other"}', tag), `{ImageCarousel images="other"}\n\n${tag}`);
assert.throws(() => carouselTag(['same', 'SAME']), /unique/);
assert.throws(() => carouselTag(['']), /name/);
assert.throws(() => imageTag('bad"}'), /name/);
assert.equal(videoTag(' https://youtu.be/abc123?t=62 '), '{Video url="https://youtu.be/abc123?t=62"}');
assert.match(videoTag('https://www.youtube.com/shorts/abc123'), /shorts\/abc123/);
for (const url of ['javascript:alert(1)', 'https://youtube.com.evil.test/watch?v=abc', 'https://example.com/a.mp4', 'https://youtube.com/playlist?list=x']) {
  assert.throws(() => videoTag(url), /YouTube/);
}
console.log('PASS: ordered media tags, placeholder replacement, story preservation, duplicates, name validation, and YouTube URL validation.');
