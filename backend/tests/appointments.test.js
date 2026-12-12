const request = require('supertest');
const app = require('../src/app');
const Appointment = require('../src/models/Appointment');
const Availability = require('../src/models/Availability');
const { createUser } = require('./helpers');
const { addDays, cabinetNow } = require('../src/services/availability');

// Prochain lundi (au moins 2 jours devant nous), pour avoir des creneaux dans le futur
function nextMonday() {
  let date = addDays(cabinetNow().date, 2);
  while (new Date(`${date}T00:00:00Z`).getUTCDay() !== 1) date = addDays(date, 1);
  return date;
}

const MONDAY = nextMonday();

async function setup(config = {}) {
  const dentist = await createUser('dentiste');
  await Availability.create({
    dentist: dentist.user.id,
    slotDuration: 30,
    weekly: [{ day: 1, start: '09:00', end: '11:00' }],
    closedDays: [],
    ...config
  });
  const patient = await createUser('patient');
  return { dentist, patient };
}

const book = (auth, dentistId, extra = {}) =>
  request(app).post('/api/appointments').set(auth).send({ dentist: dentistId, date: MONDAY, start: '09:30', ...extra });

const slotsOf = async (auth, dentistId) => {
  const { body } = await request(app).get(`/api/availability/${dentistId}/slots?from=${MONDAY}&to=${MONDAY}`).set(auth).expect(200);
  return body.days[0].slots.map((s) => s.start);
};

beforeAll(() => Appointment.init());

describe('POST /api/appointments (patient)', () => {
  it('r\u00e9serve un cr\u00e9neau libre, qui dispara\u00eet ensuite des cr\u00e9neaux propos\u00e9s', async () => {
    const { dentist, patient } = await setup();
    expect(await slotsOf(patient.auth, dentist.user.id)).toEqual(['09:00', '09:30', '10:00', '10:30']);

    const { body, headers } = await book(patient.auth, dentist.user.id, { reason: 'D\u00e9tartrage' }).expect(201);
    expect(headers['cache-control']).toBe('no-store');
    expect(body.appointment).toMatchObject({
      date: MONDAY, start: '09:30', end: '10:00', reason: 'D\u00e9tartrage', status: 'confirme', patient: patient.user.id
    });
    expect(body.appointment.dentist).toMatchObject({ id: dentist.user.id, lastName: 'dentiste' });

    expect(await slotsOf(patient.auth, dentist.user.id)).toEqual(['09:00', '10:00', '10:30']);
  });

  it('refuse un cr\u00e9neau d\u00e9j\u00e0 pris (409) et ne cr\u00e9e qu un seul rendez-vous', async () => {
    const { dentist, patient } = await setup();
    const other = await createUser('patient');
    await book(patient.auth, dentist.user.id).expect(201);
    const { body } = await book(other.auth, dentist.user.id).expect(409);
    expect(body.message).toMatch(/r\u00e9serv\u00e9/);
    expect(await Appointment.countDocuments()).toBe(1);
  });

  it('accepte une seule r\u00e9servation quand deux patients demandent le m\u00eame cr\u00e9neau en m\u00eame temps', async () => {
    const { dentist, patient } = await setup();
    const other = await createUser('patient');
    const results = await Promise.all([
      book(patient.auth, dentist.user.id),
      book(other.auth, dentist.user.id)
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await Appointment.countDocuments()).toBe(1);
  });

  it('lib\u00e8re le cr\u00e9neau d un rendez-vous annul\u00e9', async () => {
    const { dentist, patient } = await setup();
    const first = await book(patient.auth, dentist.user.id).expect(201);
    await Appointment.updateOne({ _id: first.body.appointment.id }, { status: 'annule' });
    expect(await slotsOf(patient.auth, dentist.user.id)).toContain('09:30');
    const other = await createUser('patient');
    await book(other.auth, dentist.user.id).expect(201);
  });

  it('refuse un horaire qui n est pas un cr\u00e9neau, hors plage, un jour sans plage ou ferm\u00e9', async () => {
    const { dentist, patient } = await setup({ closedDays: [{ date: addDays(MONDAY, 7), reason: 'Cong\u00e9' }] });
    await book(patient.auth, dentist.user.id, { start: '09:10' }).expect(400);
    await book(patient.auth, dentist.user.id, { start: '11:00' }).expect(400);
    await book(patient.auth, dentist.user.id, { date: addDays(MONDAY, 1) }).expect(400);
    await book(patient.auth, dentist.user.id, { date: addDays(MONDAY, 7) }).expect(400);
    expect(await Appointment.countDocuments()).toBe(0);
  });

  it('refuse une date pass\u00e9e et un dentiste sans disponibilit\u00e9s', async () => {
    const { dentist, patient } = await setup();
    await book(patient.auth, dentist.user.id, { date: '2020-01-06', start: '09:00' }).expect(400);
    const empty = await createUser('dentiste');
    await book(patient.auth, empty.user.id).expect(400);
  });

  it('r\u00e9pond 404 pour un dentiste inconnu ou un compte qui n est pas dentiste, 400 pour des donn\u00e9es invalides', async () => {
    const { patient } = await setup();
    const assistant = await createUser('assistant');
    await book(patient.auth, '507f1f77bcf86cd799439011').expect(404);
    await book(patient.auth, assistant.user.id).expect(404);
    await book(patient.auth, 'abc').expect(400);
    await book(patient.auth, assistant.user.id, { date: '2030-02-30' }).expect(400);
    await book(patient.auth, assistant.user.id, { start: '9h30' }).expect(400);
    await book(patient.auth, assistant.user.id, { reason: 'x'.repeat(201) }).expect(400);
  });

  it('r\u00e9pond 401 sans connexion et 403 aux r\u00f4les du personnel', async () => {
    const { dentist } = await setup();
    await request(app).post('/api/appointments').send({ dentist: dentist.user.id, date: MONDAY, start: '09:30' }).expect(401);
    for (const role of ['dentiste', 'assistant', 'admin']) {
      const { auth } = await createUser(role);
      await book(auth, dentist.user.id).expect(403);
    }
    expect(await Appointment.countDocuments()).toBe(0);
  });
});

describe('GET /api/appointments/mine (patient)', () => {
  it('renvoie uniquement les rendez-vous du patient connect\u00e9, du plus ancien au plus r\u00e9cent', async () => {
    const { dentist, patient } = await setup();
    const other = await createUser('patient');
    await book(patient.auth, dentist.user.id, { start: '10:00' }).expect(201);
    await book(patient.auth, dentist.user.id, { start: '09:00' }).expect(201);
    await book(other.auth, dentist.user.id, { start: '10:30' }).expect(201);

    const { body } = await request(app).get('/api/appointments/mine').set(patient.auth).expect(200);
    expect(body.appointments.map((a) => a.start)).toEqual(['09:00', '10:00']);
    body.appointments.forEach((a) => expect(a.patient).toBe(patient.user.id));
  });

  it('r\u00e9pond 401 sans connexion et 403 au personnel', async () => {
    await request(app).get('/api/appointments/mine').expect(401);
    const { auth } = await createUser('dentiste');
    await request(app).get('/api/appointments/mine').set(auth).expect(403);
  });
});