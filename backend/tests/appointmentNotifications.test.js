const request = require('supertest');
const app = require('../src/app');
const env = require('../src/config/env');
const Appointment = require('../src/models/Appointment');
const Availability = require('../src/models/Availability');
const mailer = require('../src/services/mailer');
const { addDays, cabinetNow, cabinetStart } = require('../src/services/availability');
const { processNotifications } = require('../src/services/appointmentNotifications');
const { createUser } = require('./helpers');

const HOUR = 3600000;
const credentials = { accountSid: `AC${'a'.repeat(32)}`, authToken: 'test-token' };
const config = { host: env.smtp.host, twilio: env.twilioTest };

async function booking(phone = '06 12 34 56 78') {
  const dentist = await createUser('dentiste');
  const patient = await createUser('patient', { phone });
  const date = addDays(cabinetNow().date, 3);
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  await Availability.create({
    dentist: dentist.user.id, slotDuration: 30, weekly: [{ day, start: '14:00', end: '15:00' }]
  });
  const data = { dentist: dentist.user.id, date, start: '14:00', reason: 'Motif confidentiel fictif' };
  const { body } = await request(app).post('/api/appointments').set(patient.auth).send(data).expect(201);
  return { patient, appointment: body.appointment, data, instant: cabinetStart(date, '14:00') };
}

function at(instant, hours) {
  return () => new Date(instant.getTime() + hours * HOUR);
}

beforeAll(() => Appointment.init());

beforeEach(() => {
  env.smtp.host = 'smtp.test';
  env.twilioTest = credentials;
  jest.spyOn(mailer, 'sendMail').mockResolvedValue({ messageId: 'mail-1' });
  jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 201 }));
});

afterEach(() => {
  env.smtp.host = config.host;
  env.twilioTest = config.twilio;
  jest.restoreAllMocks();
});

it('confirme la réservation par e-mail puis envoie un seul rappel SMS à H-24', async () => {
  const { appointment, patient, instant } = await booking();
  expect(appointment).not.toHaveProperty('confirmationEmail');
  expect(appointment).not.toHaveProperty('reminderSms');
  await Promise.all([processNotifications(at(instant, -25)), processNotifications(at(instant, -25))]);
  const link = `/rendez-vous/${appointment.id}/annuler`;
  expect(mailer.sendMail).toHaveBeenCalledTimes(1);
  expect(mailer.sendMail).toHaveBeenCalledWith(expect.objectContaining({
    to: patient.user.email, text: expect.stringContaining(link)
  }));
  expect(mailer.sendMail.mock.calls[0][0].text).not.toContain('Motif confidentiel');
  expect(fetch).not.toHaveBeenCalled();

  await Promise.all([processNotifications(at(instant, -24)), processNotifications(at(instant, -24))]);
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe(`https://api.twilio.com/2010-04-01/Accounts/${credentials.accountSid}/Messages.json`);
  expect(options.method).toBe('POST');
  expect(options.body.get('From')).toBe('+15005550006');
  expect(options.body.get('To')).toBe('+212612345678');
  expect(options.body.get('Body')).toContain(link);
  expect(options.body.get('Body')).not.toContain('Motif confidentiel');
});

it('réserve l’annulation au patient concerné, neutralise le rappel et libère le créneau', async () => {
  const { patient, appointment, data, instant } = await booking();
  const path = `/api/appointments/${appointment.id}/cancellation`;
  const other = await createUser('patient');
  await request(app).get(path).expect(401);
  await request(app).patch(path).set(other.auth).expect(404);
  await request(app).get(path).set(patient.auth).expect(200, {
    appointment: { date: data.date, start: data.start, status: 'confirme', cancellable: true }
  });
  await request(app).patch(path).set(patient.auth).expect(204);
  await request(app).patch(path).set(patient.auth).expect(204);
  await processNotifications(at(instant, -24));
  expect(fetch).not.toHaveBeenCalled();
  expect(mailer.sendMail).not.toHaveBeenCalled();
  await request(app).post('/api/appointments').set(other.auth).send(data).expect(201);
});

it('réessaie le canal en échec sans faire dépendre la réservation du fournisseur', async () => {
  const { appointment, instant } = await booking();
  mailer.sendMail.mockRejectedValueOnce(new Error('SMTP indisponible'));
  await processNotifications(at(instant, -25));
  await processNotifications(at(instant, -25 + 1 / 60));
  expect(mailer.sendMail).toHaveBeenCalledTimes(1);
  await processNotifications(at(instant, -25 + 5 / 60));
  expect(mailer.sendMail).toHaveBeenCalledTimes(2);
  const stored = await Appointment.findById(appointment.id).select('+confirmationEmail').lean();
  expect(stored.status).toBe('confirme');
  expect(stored.confirmationEmail.attempts).toBe(2);
  expect(stored.confirmationEmail.sentAt).toBeInstanceOf(Date);
});

it('n’essaie pas de transmettre un rappel pour un numéro inexploitable ou un rendez-vous passé', async () => {
  const { instant } = await booking('123');
  await processNotifications(at(instant, -24));
  expect(fetch).not.toHaveBeenCalled();
  mailer.sendMail.mockClear();
  await booking();
  await processNotifications(at(instant, 1));
  expect(mailer.sendMail).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
