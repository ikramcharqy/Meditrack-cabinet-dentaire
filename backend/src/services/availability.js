/** Calculs sur les disponibilités : chevauchements et créneaux libres. */

const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Jour de la semaine (0 = dimanche) d'une date « AAAA-MM-JJ ». */
const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Date « AAAA-MM-JJ » décalée de n jours. */
function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Première paire de plages qui se chevauchent le même jour, ou null. */
function findOverlap(weekly) {
  const byDay = new Map();
  for (const range of weekly) {
    const list = byDay.get(range.day) || [];
    list.push(range);
    byDay.set(range.day, list);
  }
  for (const [day, ranges] of byDay) {
    const sorted = [...ranges].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    for (let i = 1; i < sorted.length; i += 1) {
      if (toMinutes(sorted[i].start) < toMinutes(sorted[i - 1].end)) {
        return { day, first: sorted[i - 1], second: sorted[i] };
      }
    }
  }
  return null;
}

function overlapMessage({ day, first, second }) {
  return `Les plages du ${DAY_NAMES[day]} se chevauchent (${first.start}–${first.end} et ${second.start}–${second.end})`;
}

/** Date et heure actuelles du cabinet (fuseau CABINET_TZ, Africa/Casablanca par défaut). */
function cabinetNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.CABINET_TZ || 'Africa/Casablanca',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(now).reduce((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** Traduit une heure du cabinet en instant UTC, y compris les changements d'heure. */
function cabinetStart(date, start) {
  const local = Date.parse(`${date}T${start}:00Z`);
  const offsets = [-1, 1].map((day) => {
    const sample = local + day * 86400000;
    const wall = cabinetNow(new Date(sample));
    return Date.parse(`${wall.date}T00:00:00Z`) + wall.minutes * 60000 - sample;
  });
  const candidates = offsets.map((offset) => local - offset).filter((candidate) => {
    const wall = cabinetNow(new Date(candidate));
    return wall.date === date && wall.minutes === toMinutes(start);
  });
  return candidates.length ? new Date(Math.min(...candidates)) : null;
}

/**
 * Créneaux libres jour par jour entre `from` et `to` inclus.
 * Les jours fermés n'ont aucun créneau ; aujourd'hui, les créneaux déjà commencés sont retirés.
 */
function buildSlots({ slotDuration, weekly, closedDays }, from, to, now = cabinetNow()) {
  const closed = new Map(closedDays.map((c) => [c.date, c.reason || '']));
  const days = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (date < now.date) continue;
    if (closed.has(date)) {
      days.push({ date, closed: true, reason: closed.get(date), slots: [] });
      continue;
    }
    const slots = [];
    const ranges = weekly
      .filter((r) => r.day === weekday(date))
      .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    for (const range of ranges) {
      for (let t = toMinutes(range.start); t + slotDuration <= toMinutes(range.end); t += slotDuration) {
        if (date === now.date && t <= now.minutes) continue;
        slots.push({ start: toHHMM(t), end: toHHMM(t + slotDuration) });
      }
    }
    days.push({ date, closed: false, slots });
  }
  return days;
}

module.exports = { DAY_NAMES, TIME_RE, toMinutes, addDays, findOverlap, overlapMessage, cabinetNow, cabinetStart, buildSlots };
