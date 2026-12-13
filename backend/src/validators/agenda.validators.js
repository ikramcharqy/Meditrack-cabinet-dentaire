const { body, param, query } = require('express-validator');
const { TIME_RE } = require('../services/availability');

const isoDate = (chain, message) => chain
  .isString().bail()
  .matches(/^\d{4}-\d{2}-\d{2}$/).bail()
  .isISO8601({ strict: true }).withMessage(message);

exports.list = [
  isoDate(query('from'), 'Date de début invalide (AAAA-MM-JJ)'),
  isoDate(query('to'), 'Date de fin invalide (AAAA-MM-JJ)')
];

exports.move = [
  param('id').isMongoId().withMessage('Identifiant invalide'),
  isoDate(body('date'), 'Date invalide (AAAA-MM-JJ)'),
  body('start').isString().bail().matches(TIME_RE).withMessage('Heure invalide (HH:MM)')
];
