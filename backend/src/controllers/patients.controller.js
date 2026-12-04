const { matchedData } = require('express-validator');
const Patient = require('../models/Patient');

exports.create = async (req, res) => {
  const fields = matchedData(req, { locations: ['body'] });
  const patient = await Patient.create({ ...fields, createdBy: req.user.id });
  res.set('Cache-Control', 'no-store').status(201).json({ patient });
};
