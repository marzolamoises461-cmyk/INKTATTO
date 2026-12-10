export const STUDY_TIME_ZONE = 'America/Bogota';

const studyDateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: STUDY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function getStudyDateTime(now: Date = new Date()): { date: string; time: string } {
  const parts = new Map(
    studyDateTimeFormatter.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  const year = parts.get('year');
  const month = parts.get('month');
  const day = parts.get('day');
  const hour = parts.get('hour');
  const minute = parts.get('minute');
  const second = parts.get('second');
  if (!year || !month || !day || !hour || !minute || !second) {
    throw new Error(`No se pudo determinar la fecha y hora en la zona horaria ${STUDY_TIME_ZONE}.`);
  }
  return {
    date: `${year}-${month}-${day}`,
    time: `${hour}:${minute}:${second}`,
  };
}

export function getStudyDate(now: Date = new Date()): string {
  return getStudyDateTime(now).date;
}
