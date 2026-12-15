import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

const sections = [
  { id: 'overview', label: 'Overview' },
  { id: 'rules', label: 'Rules' },
  { id: 'author', label: 'About the Author' },
] as const;
type Section = typeof sections[number]['id'];

export default function ProjectStory() {
  const [active, setActive] = useState<Section>('overview');
  const prefix = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % sections.length;
    else if (event.key === 'ArrowLeft') next = (index + sections.length - 1) % sections.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = sections.length - 1;
    else return;
    event.preventDefault();
    setActive(sections[next].id); buttons.current[next]?.focus();
  }
  return <div className='welcome-copy'>
    <div className='project-story-tabs' role='tablist' aria-label='About Project Far Point'>
      {sections.map((section, index) => <button key={section.id} type='button' role='tab'
        id={`${prefix}-${section.id}-tab`} aria-controls={`${prefix}-${section.id}-panel`}
        aria-selected={active === section.id} tabIndex={active === section.id ? 0 : -1}
        ref={element => { buttons.current[index] = element; }}
        onKeyDown={event => handleKeyDown(event, index)} onClick={() => setActive(section.id)}>
        {section.label}
      </button>)}
    </div>
    <section className='project-story-panel' role='tabpanel' id={`${prefix}-overview-panel`} aria-labelledby={`${prefix}-overview-tab`} hidden={active !== 'overview'} tabIndex={0}>
      <h2>OVERVIEW</h2>
      <div className='overview-introduction'>
      <figure className='overview-portrait'>
        <img src={`${import.meta.env.BASE_URL}RiverMadsen.jpg`} width={1246} height={1513}
          alt='River Madsen hiking beside a turquoise alpine lake and snow-covered mountains' />
        <figcaption>River Madsen</figcaption>
      </figure>
      <p>
        Welcome readers! My name is River Madsen. Project Far Point is a geo-blog documenting my 
        retirement-dream of walking a cumulative
        distance equal to the circumference of the Earth: 40,076
        kilometers (24,902 miles). Over what will likely be a dozen years, thousands of
        excursions will become the real-world steps for two
        imagined journeys -{' '}
        <strong className='journey-voyager'>Voyager</strong> and the
        <strong className='journey-far-point'>
          {' '}
          Far Point Trail
        </strong>. The <i>virtual</i> paths for Voyager and the Far
        Point Trail act as Earth-scale progress bars and start in the Southern Alps of New Zealand midway
        along the 3000 km Te Araroa Trail.  From that singular point, two great
        semi-circles traveling in exact opposite directions wrap
         around Earth to the FAR POINT of the planet in Spain.
        The paths reunite after 20,038 kilometers each along the route of the famed
        Camino de Santiago pilgrimage at the exact antipode of the Te Araroa
        Trail in New Zealand.
      </p>
      </div>

      <p>
        <strong className='journey-voyager'>Voyager</strong> is named
        after the NASA space probes launched in 1977. Now over 26
        billion kilometers from Earth, Voyager 1 is the most distant
        human-made object and the first to explore interstellar space.
        The real-world goal for Project Far Point's Voyager is to live
        up to its namesake - to go far and boldly explore. The intention is for Voyager to
        visit all 50 US states, 12 Canadian provinces and territories,
        24 countries, and 100 state and national parks located
        throughout the world. With each new adventure, Voyager's blue 
        progress path will grow on the globe, bringing it closer to its
        destination and creating a tapestry of stories, photos, and
        videos along the way.
      </p>
      <p>
        The second part of the project, the{' '}
        <strong className='journey-far-point'> Far Point Trail</strong>,
        is Voyager's wild twin. The Far Point Trail is a wilderness trek
        linking some of North America's most iconic long-distance
        trails. In Canada the route connects the Great Divide Trail and
        the Trans Canada Trail, by following the legendary paddle
        strokes of David Thompson down the Columbia River. In the United
        States, the route connects sections of the Pacific Northwest
        Trail, the Continental Divide Trail, the Arizona Trail, the
        Pacific Crest Trail, and the Oregon and California Coast trails.
      </p>
      <p>
        With patience and endurance, Voyager and the Far Point Trail
        will one day combine to complete a full <i>virtual </i>{' '}
        circumnavigation of the Earth. You can explore the map and
        activities by clicking on the routes and markers and follow
        along as the progress paths grow with each new walk. You will
        find photos, videos, and stories from the adventures, as well as
        reflections on the experience of connecting with the world
        through travel and imagination.
      </p>
      <p>
        The destination may be years away, but the adventure begins with
        the next step. I invite you to follow along and share in my
        journey.
      </p>
      <p>
        <strong> River Madsen - November 2026</strong>
      </p>
    </section>
    <section className='project-story-panel' role='tabpanel' id={`${prefix}-rules-panel`} aria-labelledby={`${prefix}-rules-tab`} hidden={active !== 'rules'} tabIndex={0}>
      <h2>RULES</h2>
      <ol>
        <li>
          <strong>Permitted Activities:</strong>{' '}
          Only outdoor walking, hiking, running, and snowshoeing qualify
          for direct distance credit on Voyager and the Far Point
          Trail. Kayaking, rafting, cycling, and skiing do not qualify
          for <i>direct distance credit</i> but may be shown on the map when backed by "extra credit" as described below.

        </li>
        <li>
          <strong>Direction of Travel:</strong>
          {' '}The Far Point Trail must be traveled in the designated
          direction, from the Great Divide Trail's starting point at
          Waterton Lake to the summit of Mount Whitney. Individual
          trail segments may be completed in any order, provided each
          is traveled in the designated direction.
        </li>
        <li>
          <strong>Out-and-Back Routes:</strong>
          {' '}Out-and-back routes are permitted on Voyager, with distance
          credited in both directions, subject to the rules governing
          repeated segments.
        </li>
        <li>
          <strong>Repeated Segments:</strong>
          {' '}On the Far Point Trail, repeated travel over the same
          segment or in reversed direction does not earn additional distance credit. On
          Voyager, repeated segments qualify for additional credit
          only when completed in a different season (winter, spring,
          summer, or fall).
        </li>
        <li>
          <strong>Extra Credit:</strong>
          {' '}Distance traveled on repeated segments that does not qualify
          for direct credit is accumulated as <em>extra credit</em>.
          Indoor running or walking on a treadmill also qualifies as extra credit. These
          credits may be applied to either Voyager or the Far Point
          Trail to account for sections where walking was not the mode of travel,
          such as kayaking, river rafting, cycling, or skiing routes. Allocations may temporarily exceed the reserve, with future treadmill miles repaying the deficit. In this way, all credited
          distance is ultimately supported by an equivalent
          distance walked, hiked, jogged, or run.
        </li>
        <li>
          <strong>Activity Recording:</strong>
          {' '}All activities must be recorded and documented in Strava.
          When circumstances prevent a complete GPS recording, such as
          a depleted phone battery or equipment failure, the activity
          must still be documented as accurately as possible,
          including an explanation of the missing or incomplete data.
        </li>
        <li>
          <strong>Photographic Documentation:</strong>
          {' '}Each activity must include at least one geotagged photograph
          and a brief description of the route or activity completed.
        </li>
      </ol>
      <h4>Voyager Goals</h4>
      <ol>
          <li>
            Visit all 50 US states and complete at least 100 km in
            each.
          </li>
          <li>
            Visit 12 provinces and terriorties in Canada and complete
            at least 100 km in each.
          </li>
          <li>
            Visit 24 countries and complete at least 100 km in each.
          </li>
          <li>
            Visit 100+ state and national parks throughout the world.
          </li>
          <li>
            Raft or kayak 50 km on 20 rivers (using extra-credit to
            back the kilometers logged).
          </li>
          <li>
            Kayak 10 km on 100 lakes (using extra-credit to back the
            kilometers logged).
          </li>
      </ol>
    </section>
    <section className='project-story-panel' role='tabpanel' id={`${prefix}-author-panel`} aria-labelledby={`${prefix}-author-tab`} hidden={active !== 'author'} tabIndex={0}>
      <h2>ABOUT THE AUTHOR</h2>
      <p>I’m River Madsen—a walker, map enthusiast, recently retired web developer, and someone who thinks being alive on this particular planet is a pretty extraordinary opportunity.</p>
      <p>I’m 58 and live in Portland, Oregon, with my husband, Ken, and our three dogs: Opus, Beckham, and Kokomo. In 2028, we’re planning to move to Calgary, Alberta, along with my parents. Canada already feels familiar, especially the mountains of Alberta and British Columbia. I’ve walked the Great Divide Trail during multiple summers. Somewhere along the way it became a place I think of as home.</p>
      <figure className='route-story-image author-photo'>
        <img src={`${import.meta.env.BASE_URL}RiverAndKen.png`} width={1448} height={1086}
          alt='River and Ken together on a snowy mountain above the clouds' loading='lazy' />
        <figcaption>River and Ken</figcaption>
      </figure>
      <p>My fascination with long walks began when I was very young. My parents brought home a National Geographic book about hiking the Pacific Crest Trail, and I was captivated. The idea that someone could walk through an entire landscape, day after day, stayed with me.</p>
      <p>Over the years, alongside a full-time working life, I found opportunities to do just that. I walked the Pacific Crest Trail in the 1980s and ’90s, before GPS made knowing where you were quite so convenient. After moving to Colorado, I explored the Colorado Trail and the Continental Divide Trail, and climbed the state’s 54 fourteen-thousand-foot peaks.</p>
      <p>Those experiences matter to me, but what I remember most isn’t a list of accomplishments. It’s the feeling of being somewhere completely, with the next stretch of trail—or sometimes no trail at all—waiting ahead.</p>
      <p>One particularly memorable adventure began on Google Earth. In 2017, I spent several days sketching a roughly 100-kilometer cross-country route from Lake Louise to Saskatchewan River Crossing. On a screen, drawing a line is easy. On the ground, my line involved cliffs, glaciers, river crossings, and plenty of unanswered questions.</p>
      <p>Somehow, I persuaded my friend Dustin Lynx, author of the Great Divide Trail guidebook, to come along. Walking that imagined route became an extraordinary week and one of the highlights of my life. There was something deeply satisfying about discovering, step by step, what a line on a map actually meant.</p>
      <p>Project Far Point grew from that same combination of imagination and walking, although its immediate predecessor was a slightly peculiar goal: walking the diameter of Earth.</p>
      <p>Between 2024 and 2026, I accumulated roughly 7,926 miles on foot, much of it on ordinary walks around Portland. Having metaphorically walked <i>through</i> the planet, going <i>around</i> it seemed like a reasonable next idea. I could almost hear my old high school math teacher saying, that would take about 3.14159 times as much walking.</p>
     
      <p>Not every walk offers mountain scenery. Sometimes movement itself is enough. Sometimes it’s finding a new way to photograph something familiar—a flower from behind, looking outward into the world. I like having a goal, but these days the satisfaction of working toward it is mostly my own.</p>
      <p>I’m also learning that enjoying a walk doesn’t require squeezing every possible kilometer out of the day. I still love a challenge, but I’m happy to slow down, take photographs, and give my body a reasonable chance of carrying me through the next adventure.</p>
      <p>Fortunately, Ken loves walking too. Our first date was a fourteen-mile walk along a bike trail. We just kept talking and walking. We still are.</p>
      <p>Ken is still busy with his career, so he can’t join every expedition. Eventually, we’d love to travel with a trailer, giving him and the dogs a way to join the tamer portions of my absurd wanderings. Opus, our Labrador, already has a Great Divide Trail hike to her name. Beckham is our Yorkshire terrier, and Kokomo is named for a beautiful pass on the Colorado CDT—not the Beach Boys song.</p>
      <p>I’m fairly introverted, but I’m always glad when a conversation becomes part of a walk. A chance meeting on the GDT once turned into a month of hiking with a young walker from the UK. I hope this project brings more of those unexpected friendships.</p>
      <p>And River? I chose that name while on the Great Divide Trail. It felt comfortable then, and it still does.</p>
      <p>I want to wander through the world like a river runs across the earth.</p>
    </section>
  </div>;
}
