import { addDays } from '../metrics/form';
import type { Plan, Session } from './types';

/** The plan as a calendar file: one all-day entry per training, which every calendar app can read. */

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const plain = (day: string) => day.replaceAll('-', '');

/** Lines may be 75 bytes long at most; the rest goes on after a space. */
function wrap(line: string): string {
  const bytes = new TextEncoder();
  const out: string[] = [];
  let now = '';
  let size = 0;
  for (const c of line) {
    const n = bytes.encode(c).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(now);
      now = '';
      size = 0;
    }
    now += c;
    size += n;
  }
  out.push(now);
  return out.join('\r\n ');
}

const title = (s: Session) => (s.sport === 'race' ? s.name : `${s.name}, ${s.minutes} min`);

export function calendarFile(p: Plan, from: string, now = new Date()): string {
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Derny//Training plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Derny'];
  for (const s of p.sessions) {
    if (s.date < from || s.skipped) continue;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${s.id}@derny`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${plain(s.date)}`,
      `DTEND;VALUE=DATE:${plain(addDays(s.date, 1))}`,
      `SUMMARY:${esc(title(s))}`,
      // Rides on a road have dozens of steps, and none of them means much without the road.
      `DESCRIPTION:${esc([s.why, ...(s.steps ?? (s.course && !s.course.timed ? [] : (s.text ?? '').split('\n')))].filter(Boolean).join('\n'))}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(wrap).join('\r\n')}\r\n`;
}
