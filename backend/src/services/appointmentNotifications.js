const env = require('../config/env');
const Appointment = require('../models/Appointment');
const User = require('../models/User');
const mailer = require('./mailer');
const sms = require('./twilioTestSms');

const DAY = 24 * 60 * 60 * 1000;
const RETRY = 5 * 60 * 1000;
const LEASE = 20 * 60 * 1000;
const POLL = 15000;
const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 20;

function appointmentNotifications(startsAt, now = new Date()) {
  return {
    confirmationEmail: { nextAttemptAt: now },
    reminderSms: { nextAttemptAt: new Date(Math.max(now.getTime(), startsAt.getTime() - DAY)) }
  };
}

function details(appointment) {
  const date = appointment.date.split('-').reverse().join('/');
  const base = env.frontendUrl.split(',')[0].trim().replace(/\/+$/, '');
  return {
    when: `le ${date} à ${appointment.start} (heure du cabinet)`,
    link: `${base}/rendez-vous/${appointment._id}/annuler`
  };
}

const channels = [
  {
    field: 'confirmationEmail',
    enabled: () => Boolean(env.smtp.host),
    address: (patient) => patient.email,
    send: async (to, appointment) => {
      const { when, link } = details(appointment);
      await mailer.sendMail({
        to,
        subject: 'Confirmation de votre rendez-vous MediTrack',
        text: `Votre rendez-vous est confirmé ${when}.\n\nPour l’annuler, connectez-vous via ce lien :\n${link}`
      });
    }
  },
  {
    field: 'reminderSms',
    enabled: sms.isConfigured,
    address: (patient) => sms.normalizePhone(patient.phone),
    send: async (to, appointment) => {
      const { when, link } = details(appointment);
      await sms.sendSms(to, `MediTrack : rappel de votre rendez-vous ${when}. Annulation : ${link}`);
    }
  }
];

async function processChannel(channel, clock) {
  const { field, address, send } = channel;
  const next = `${field}.nextAttemptAt`;
  const attempts = `${field}.attempts`;
  for (let i = 0; i < BATCH_SIZE; i += 1) {
    const now = clock();
    const lease = new Date(now.getTime() + LEASE);
    const appointment = await Appointment.findOneAndUpdate(
      { status: 'confirme', startsAt: { $gt: now }, [next]: { $lte: now }, [attempts]: { $lt: MAX_ATTEMPTS } },
      { $set: { [next]: lease }, $inc: { [attempts]: 1 } },
      { new: true, sort: { [next]: 1 }, timestamps: false }
    ).select(`patient date start +startsAt +${field}`).lean();
    if (!appointment) return;

    const patient = await User.findOne({ _id: appointment.patient, role: 'patient', active: true })
      .select('email phone').lean();
    const destination = patient && address(patient);
    const claim = { _id: appointment._id, status: 'confirme', [next]: lease };
    if (!await Appointment.exists({ ...claim, startsAt: { $gt: clock() } })) continue;
    if (!destination) {
      await Appointment.updateOne(claim, { $unset: { [next]: 1 } }, { timestamps: false });
      continue;
    }

    let failed = false;
    try {
      await send(destination, appointment);
    } catch {
      failed = true;
    }
    const finishedAt = clock();
    const retry = failed && appointment[field].attempts < MAX_ATTEMPTS;
    const update = retry
      ? { $set: { [next]: new Date(finishedAt.getTime() + RETRY) } }
      : { $unset: { [next]: 1 }, $set: { [`${field}.${failed ? 'failedAt' : 'sentAt'}`]: finishedAt } };
    await Appointment.updateOne(claim, update, { timestamps: false });
    if (failed && !env.isTest) console.warn(`[rendez-vous] Échec de notification (${field}).`);
  }
}

async function processNotifications(clock = () => new Date()) {
  await Promise.all(channels.filter((channel) => channel.enabled()).map((channel) => processChannel(channel, clock)));
}

function startNotifications() {
  if (!channels.some((channel) => channel.enabled())) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await processNotifications();
    } catch {
      console.error('[rendez-vous] La vérification des notifications a échoué.');
    } finally {
      running = false;
    }
  };
  void tick();
  setInterval(tick, POLL).unref();
}

module.exports = { appointmentNotifications, processNotifications, startNotifications };
