const request = require('supertest');
const app = require('../src/app');
const Appointment = require('../src/models/Appointment');
const Availability = require('../src/models/Availability');
const { createUser } = require('./helpers');
const { addDays, cabinetNow } = require('../src/services/availability');

// Prochain lundi, au moins 2 jours devant nous
function nextMonday() {
  let date = addDays(cabinetNow().date, 2);
  while (new Date(`${date}T00:00:00Z`).getUTCDay() !== 1) date = addDays(date, 1);
  return date;
}
const MONDAY = nextMonday();
const TUESDAY = addDays(MONDAY, 1);

async function setup() {
  const dentist = await createUser('dentiste');
  await Availability.create({
    dentist: dentist.user.id,
    slotDuration: 30,
    weekly: [{ day: 1, start: '09:00', end: '11:00' }, { day: 2, start: '14:00', end: '15:00' }],
    closedDays: []
  });
  const patient = await createUser('patient', { firstName: 'Sara', lastName: 'Alaoui' });
  const rdv = (extra = {}) => Appointment.create({
    patient: patient.user.id, dentist: dentist.user.id, date: MONDAY, start: '09:00', end: '09:30', ...extra
  });
  return { dentist, patient, rdv };
}

beforeAll(() => Appointment.init());

describe('GET /api/agenda (dentiste)', () => {
  it('renvoie ses rendez-vous de la période, annulés compris, avec le nom du patient', async () => {
    const { dentist, rdv } = await setup();
    await rdv();
    await rdv({ start: '10:00', end: '10:30', status: 'annule' });
    await rdv({ date: addDays(MONDAY, 10) });
    const other = await createUser('dentiste');
    await Appointment.create({ patient: dentist.user.id, dentist: other.user.id, date: MONDAY, start: '09:00', end: '09:30' });

    const { body } = await request(app).get(`/api/agenda?from=${MONDAY}&to=${addDays(MONDAY, 6)}`).set(dentist.auth).expect(200);
    expect(body.appointments.map((a) => [a.start, a.status])).toEqual([['09:00', 'confirme'], ['10:00', 'annule']]);
    expect(body.appointments[0].patient).toMatchObject({ firstName: 'Sara', lastName: 'Alaoui' });
    expect(body.appointments[0].patient.email).toBeUndefined();
  });

  it('exige une période valide de 62 jours au plus', async () => {
    const { dentist } = await setup();
    await request(app).get('/api/agenda').set(dentist.auth).expect(400);
    await request(app).get(`/api/agenda?from=${MONDAY}&to=${addDays(MONDAY, -1)}`).set(dentist.auth).expect(400);
    await request(app).get(`/api/agenda?from=${MONDAY}&to=${addDays(MONDAY, 62)}`).set(dentist.auth).expect(400);
    await request(app).get(`/api/agenda?from=${MONDAY}&to=${addDays(MONDAY, 61)}`).set(dentist.auth).expect(200);
  });

  it("est réservé au dentiste", async () => {
    for (const role of ['patient', 'assistant', 'admin']) {
      const user = await createUser(role);
      await request(app).get(`/api/agenda?from=${MONDAY}&to=${MONDAY}`).set(user.auth).expect(403);
    }
    await request(app).get(`/api/agenda?from=${MONDAY}&to=${MONDAY}`).expect(401);
  });
});

describe('PATCH /api/agenda/:id (glisser-déposer)', () => {
  it('déplace un rendez-vous vers un créneau libre, et libère l’ancien', async () => {
    const { dentist, patient, rdv } = await setup();
    const a = await rdv();
    const { body } = await request(app).patch(`/api/agenda/${a.id}`).set(dentist.auth)
      .send({ date: TUESDAY, start: '14:30' }).expect(200);
    expect(body.appointment).toMatchObject({ date: TUESDAY, start: '14:30', end: '15:00', status: 'confirme' });
    expect(body.appointment.patient.firstName).toBe('Sara');

    const slots = await request(app).get(`/api/availability/${dentist.user.id}/slots?from=${MONDAY}&to=${TUESDAY}`).set(patient.auth).expect(200);
    expect(slots.body.days[0].slots.map((s) => s.start)).toContain('09:00');
    expect(slots.body.days[1].slots.map((s) => s.start)).not.toContain('14:30');
  });

  it('refuse un créneau déjà pris, hors disponibilités ou passé', async () => {
    const { dentist, rdv } = await setup();
    const a = await rdv();
    await rdv({ start: '09:30', end: '10:00' });
    const move = (data) => request(app).patch(`/api/agenda/${a.id}`).set(dentist.auth).send(data);
    await move({ date: MONDAY, start: '09:30' }).expect(409);
    await move({ date: MONDAY, start: '12:00' }).expect(400);
    await move({ date: MONDAY, start: '09:15' }).expect(400);
    await move({ date: addDays(cabinetNow().date, -7), start: '09:00' }).expect(400);
    await move({ date: MONDAY, start: '9h' }).expect(400);
    await move({ date: MONDAY, start: '09:00' }).expect(200);
  });

  it('refuse de déplacer un rendez-vous annulé, passé ou d’un autre dentiste', async () => {
    const { dentist, rdv } = await setup();
    const cancelled = await rdv({ status: 'annule' });
    await request(app).patch(`/api/agenda/${cancelled.id}`).set(dentist.auth).send({ date: TUESDAY, start: '14:00' }).expect(409);
    const past = await rdv({ date: addDays(cabinetNow().date, -3) });
    await request(app).patch(`/api/agenda/${past.id}`).set(dentist.auth).send({ date: TUESDAY, start: '14:00' }).expect(400);
    const mine = await rdv({ start: '10:30', end: '11:00' });
    const other = await createUser('dentiste');
    await request(app).patch(`/api/agenda/${mine.id}`).set(other.auth).send({ date: TUESDAY, start: '14:00' }).expect(404);
    const patient = await createUser('patient');
    await request(app).patch(`/api/agenda/${mine.id}`).set(patient.auth).send({ date: TUESDAY, start: '14:00' }).expect(403);
  });
});
