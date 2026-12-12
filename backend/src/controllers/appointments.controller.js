const { matchedData } = require('express-validator');
const Appointment = require('../models/Appointment');
const Availability = require('../models/Availability');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const { buildSlots } = require('../services/availability');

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

  let appointment;
  try {
    appointment = await Appointment.create({
      patient: req.user.id, dentist, date, start: slot.start, end: slot.end, reason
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