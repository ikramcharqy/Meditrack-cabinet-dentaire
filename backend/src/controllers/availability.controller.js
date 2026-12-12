const Appointment = require('../models/Appointment');
const Availability = require('../models/Availability');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { addDays, buildSlots, cabinetNow, toMinutes } = require('../services/availability');

const MAX_RANGE_DAYS = 31;
const EMPTY = { slotDuration: 30, weekly: [], closedDays: [] };

const sortConfig = ({ slotDuration, weekly, closedDays }) => ({
  slotDuration,
  weekly: [...weekly].sort((a, b) => a.day - b.day || toMinutes(a.start) - toMinutes(b.start)),
  closedDays: [...closedDays].sort((a, b) => a.date.localeCompare(b.date))
});

/** Disponibilités du dentiste connecté (configuration vide s'il n'a encore rien saisi). */
exports.getMine = async (req, res) => {
  const availability = await Availability.findOne({ dentist: req.user.id });
  res.json({ availability: availability || { ...EMPTY, dentist: req.user.id } });
};

/** Enregistre la semaine type, la durée des créneaux et les jours fermés du dentiste connecté. */
exports.updateMine = async (req, res) => {
  const { slotDuration, weekly, closedDays } = req.body;
  const config = sortConfig({
    slotDuration,
    weekly: weekly.map(({ day, start, end }) => ({ day, start, end })),
    closedDays: closedDays.map(({ date, reason }) => ({ date, reason: reason || undefined }))
  });
  const availability = await Availability.findOneAndUpdate(
    { dentist: req.user.id },
    { $set: config },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  res.json({ availability });
};

/** Créneaux libres d'un dentiste, jour par jour (7 jours par défaut, 31 au plus). */
exports.slots = async (req, res) => {
  const dentist = await User.exists({ _id: req.params.dentistId, role: 'dentiste', active: { $ne: false } });
  if (!dentist) throw ApiError.notFound('Dentiste introuvable');

  const today = cabinetNow().date;
  const from = req.query.from && req.query.from > today ? req.query.from : today;
  const to = req.query.to || addDays(from, 6);
  if (to < from) throw ApiError.badRequest('La date de fin doit suivre la date de début');
  if (to > addDays(from, MAX_RANGE_DAYS - 1)) throw ApiError.badRequest(`Période limitée à ${MAX_RANGE_DAYS} jours`);

  const availability = (await Availability.findOne({ dentist: req.params.dentistId }).lean()) || EMPTY;
    // Les creneaux deja reserves ne sont plus proposes
  const booked = await Appointment.find({
    dentist: req.params.dentistId, status: 'confirme', date: { $gte: from, $lte: to }
  }).select('date start').lean();
  const taken = new Set(booked.map((a) => `${a.date}|${a.start}`));
  const days = buildSlots(availability, from, to).map((day) => ({
    ...day,
    slots: day.slots.filter((slot) => !taken.has(`${day.date}|${slot.start}`))
  }));

  res.json({ slotDuration: availability.slotDuration, from, to, days });
};
