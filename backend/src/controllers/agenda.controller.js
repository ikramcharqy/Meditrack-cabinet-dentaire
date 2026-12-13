const Appointment = require('../models/Appointment');
const Availability = require('../models/Availability');
const ApiError = require('../utils/ApiError');
const { addDays, buildSlots, cabinetNow, toMinutes } = require('../services/availability');

const MAX_RANGE_DAYS = 62;
const PATIENT = 'firstName lastName';

/** Rendez-vous du dentiste connecté sur une période (vue jour, semaine ou mois), annulés compris. */
exports.list = async (req, res) => {
  const { from, to } = req.query;
  if (to < from) throw ApiError.badRequest('La date de fin doit suivre la date de début');
  if (to > addDays(from, MAX_RANGE_DAYS - 1)) throw ApiError.badRequest(`Période limitée à ${MAX_RANGE_DAYS} jours`);

  const appointments = await Appointment.find({ dentist: req.user.id, date: { $gte: from, $lte: to } })
    .sort({ date: 1, start: 1 }).limit(1000).populate('patient', PATIENT);
  res.set('Cache-Control', 'no-store').json({ appointments });
};

/** Le dentiste déplace un de ses rendez-vous à venir vers un autre créneau libre (glisser-déposer). */
exports.move = async (req, res) => {
  const { date, start } = req.body;
  const appointment = await Appointment.findOne({ _id: req.params.id, dentist: req.user.id });
  if (!appointment) throw ApiError.notFound('Rendez-vous introuvable');
  if (appointment.status !== 'confirme') throw ApiError.conflict('Un rendez-vous annulé ne peut pas être déplacé');

  const now = cabinetNow();
  const started = appointment.date < now.date || (appointment.date === now.date && toMinutes(appointment.start) <= now.minutes);
  if (started) throw ApiError.badRequest('Un rendez-vous déjà passé ne peut pas être déplacé');

  if (appointment.date === date && appointment.start === start) {
    await appointment.populate('patient', PATIENT);
    return res.json({ appointment });
  }

  // Le nouveau créneau doit faire partie des disponibilités du dentiste (jour ouvert, pas passé)
  const availability = await Availability.findOne({ dentist: req.user.id }).lean();
  const [day] = availability ? buildSlots(availability, date, date, now) : [];
  const slot = day && day.slots.find((s) => s.start === start);
  if (!slot) throw ApiError.badRequest("Ce créneau ne fait pas partie de vos disponibilités");

  appointment.date = date;
  appointment.start = slot.start;
  appointment.end = slot.end;
  try {
    await appointment.save();
  } catch (err) {
    if (err.code === 11000) throw ApiError.conflict('Ce créneau est déjà pris par un autre rendez-vous');
    throw err;
  }
  await appointment.populate('patient', PATIENT);
  res.json({ appointment });
};
