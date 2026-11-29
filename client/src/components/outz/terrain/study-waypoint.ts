import { outzWaypointGlyphs } from '@/components/outz/native/waypointGlyphs';
import { OUTZ_BROWSE_COLORS } from '@/lib/outzDestinationBrowse';
import { outzCategoryLabel } from '@shared/outzCategoryLabel';
import './study-waypoint.css';

const svgNamespace = 'http://www.w3.org/2000/svg';
const tokenByAccent = {
  '#0066FF': '--neon-blue',
  '#00FFFF': '--neon-cyan',
  '#FF1FA0': '--neon-magenta',
  '#D4FF00': '--neon-yellow',
  '#7B00FF': '--neon-violet',
  '#FF7B00': '--neon-orange',
  '#FF0000': '--neon-red',
  '#2BFF00': '--green-acid',
} as const;

type Activity = { category: string; label: string; token: string };
export type StudyWaypointPlace = {
  id: string;
  name: string;
  category: string;
  accent: string;
  /** Optional verified activities, in addition to the main catalog category. */
  activities?: readonly string[];
};

function resolveActivity(category: string, accent?: string): Activity {
  const catalogAccent = OUTZ_BROWSE_COLORS[category];
  const assigned = accent?.toUpperCase() as keyof typeof tokenByAccent | undefined;
  const canonical = catalogAccent as keyof typeof tokenByAccent | undefined;
  const token = (assigned && tokenByAccent[assigned]) || (canonical && tokenByAccent[canonical]) || '--neon-orange';
  return { category, token, label: outzCategoryLabel(category, category.replaceAll('-', ' ')) };
}

function markerActivities(places: readonly StudyWaypointPlace[]) {
  const activities = new Map<string, Activity>();
  for (const place of places) {
    if (!activities.has(place.category)) activities.set(place.category, resolveActivity(place.category, place.accent));
    for (const category of place.activities ?? []) {
      if (Object.hasOwn(outzWaypointGlyphs, category) && !activities.has(category)) {
        activities.set(category, resolveActivity(category));
      }
    }
  }
  return [...activities.values()];
}

function createIcon() {
  const icon = document.createElementNS(svgNamespace, 'svg');
  icon.classList.add('study-waypoint-icon');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  return icon;
}

export function createStudyWaypoint(places: readonly StudyWaypointPlace[], open: () => void, title?: string) {
  if (places.length === 0) throw new Error('A waypoint needs at least one destination.');

  const activities = markerActivities(places);
  const grouped = Boolean(title) || places.length > 1;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'study-waypoint';
  button.dataset.grouped = String(grouped);
  if (!grouped) button.dataset.destination = places[0].id;
  const labels = activities.map(activity => activity.label).join(', ');
  const destination = title ?? places[0].name;
  button.setAttribute('aria-label', `${destination}. ${labels}. ${grouped ? 'Zoom to individual waypoints' : 'Open destination'}`);
  button.addEventListener('click', open);

  const face = document.createElement('span');
  face.className = 'study-waypoint-face';
  face.setAttribute('aria-hidden', 'true');
  const icon = createIcon();
  face.append(icon);

  const dots = grouped || activities.length > 1 ? document.createElement('span') : null;
  const bulbs = dots ? activities.map(activity => {
    const light = document.createElement('span');
    light.className = 'study-waypoint-light';
    light.style.setProperty('--light-token', `var(${activity.token})`);
    dots.append(light);
    return light;
  }) : [];
  if (dots) {
    dots.className = 'study-waypoint-lights';
    face.append(dots);
  }
  button.append(face);
  if (grouped && title) {
    const caption = document.createElement('span');
    caption.className = 'study-waypoint-caption';
    caption.textContent = title;
    button.append(caption);
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let previous = -1;

  function showFrame(frame: number) {
    if (previous >= 0 && document.hidden) return;
    const next = reducedMotion.matches ? 0 : frame % activities.length;
    if (next === previous) return;
    const activity = activities[next];
    button.style.setProperty('--waypoint-token', `var(${activity.token})`);
    button.dataset.activity = activity.category;
    // Drawing markup comes exclusively from the approved local glyph registry.
    icon.innerHTML = outzWaypointGlyphs[activity.category] ?? outzWaypointGlyphs.trail;
    if (previous >= 0 && !reducedMotion.matches) {
      icon.animate([{ opacity: 0.42 }, { opacity: 1 }], { duration: 170, easing: 'ease-out' });
    }
    if (bulbs[previous]) bulbs[previous].dataset.active = 'false';
    if (bulbs[next]) bulbs[next].dataset.active = 'true';
    previous = next;
  }

  showFrame(0);
  return { button, showFrame };
}

export function addWaypointStem(button:HTMLElement, [dx,dy]:[number,number]) {
  if(!dx && !dy)return;
  const stem=document.createElement('span');
  stem.className='study-waypoint-stem';
  stem.style.width=Math.hypot(dx,dy)+'px';
  stem.style.transform='rotate('+Math.atan2(-dy,-dx)+'rad)';
  button.prepend(stem);
}
