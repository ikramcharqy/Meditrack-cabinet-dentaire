const { matchedData } = require('express-validator');
const Appointment = require('../models/Appointment');
const Availability = require('../models/Availability');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { buildSlots, cabinetStart } = require('../services/availability');
const { appointmentNotifications } = require('../services/appointmentNotifications');

const WHO = 'firstName lastName title';

/** Le patient reserve un creneau libre d'un dentiste. */
exports.create = async (req, res) => {
  const { dentist, date, start, reason } = matchedData(req, { locations: ['body'] });

  const exists = await User.exists({ _id: dentist, role: 'dentiste', active: { $ne: false } });
  if (!exists) throw ApiError.notFound('Dentiste introuvable');

  // Le creneau doit exister dans les disponibilites (jour ouvert, pas passe, heure d'un creneau)
  const availability = await Availability.findOne({ dentist }).lean();
  const [day] = availability ? buildSlots(availability, date, date) : [];
  const slot = day && day.slots.find((s) => s.start === start);
  if (!slot) throw ApiError.badRequest("Ce cr\u00e9neau n'est pas propos\u00e9 par le dentiste");
  const startsAt = cabinetStart(date, start);
  if (!startsAt || startsAt <= new Date()) throw ApiError.badRequest('Ce créneau n’est plus disponible.');

  let appointment;
  try {
    appointment = await Appointment.create({
      patient: req.user.id, dentist, date, start: slot.start, end: slot.end, reason, startsAt,
      ...appointmentNotifications(startsAt)
    });
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict("Ce cr\u00e9neau vient d'\u00eatre r\u00e9serv\u00e9. Choisissez-en un autre.");
    throw err;
  }
  await appointment.populate('dentist', WHO);
  res.set('Cache-Control', 'no-store').status(201).json({ appointment });
};

/** Les rendez-vous du patient connecte, du plus ancien au plus recent. */
exports.mine = async (req, res) => {
  const appointments = await Appointment.find({ patient: req.user.id })
    .sort({ date: 1, start: 1 }).limit(200).populate('dentist', WHO);
  res.set('Cache-Control', 'no-store').json({ appointments });
};

async function loadOwnAppointment(req) {
  const appointment = await Appointment.findOne({ _id: req.params.id, patient: req.user.id })
    .select('date start status +startsAt').lean();
  if (!appointment) throw ApiError.notFound('Rendez-vous introuvable.');
  return appointment;
}

function isCancellable({ date, start, status, startsAt }) {
  const instant = startsAt ?? cabinetStart(date, start);
  return status === 'confirme' && !!instant && instant > new Date();
}

exports.forCancellation = async (req, res) => {
  const appointment = await loadOwnAppointment(req);
  const { date, start, status } = appointment;
  res.set('Cache-Control', 'no-store').json({
    appointment: { date, start, status, cancellable: isCancellable(appointment) }
  });
};

exports.cancel = async (req, res) => {
  const appointment = await loadOwnAppointment(req);
  if (appointment.status !== 'annule') {
    if (!isCancellable(appointment)) throw ApiError.conflict('Ce rendez-vous ne peut plus être annulé.');
    const { _id, date, start } = appointment;
    const changed = await Appointment.updateOne(
      { _id, patient: req.user.id, date, start, status: 'confirme' },
      { $set: { status: 'annule' }, $unset: {
        'confirmationEmail.nextAttemptAt': 1, 'reminderSms.nextAttemptAt': 1
      } }
    );
    if (!changed.matchedCount && (await loadOwnAppointment(req)).status !== 'annule') {
      throw ApiError.conflict('Ce rendez-vous a changé. Rechargez la page.');
    }
  }
  res.set('Cache-Control', 'no-store').sendStatus(204);
};
