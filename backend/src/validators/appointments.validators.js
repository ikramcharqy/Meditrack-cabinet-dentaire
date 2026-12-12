const { body } = require('express-validator');
const { TIME_RE } = require('../services/availability');

exports.create = [
  body('dentist').isMongoId().withMessage('Dentiste invalide'),
  body('date')
    .isString().bail()
    .matches(/^\d{4}-\d{2}-\d{2}$/).bail()
    .isISO8601({ strict: true }).withMessage('Date invalide (AAAA-MM-JJ)'),
  body('start').isString().bail().matches(TIME_RE).withMessage('Heure invalide (HH:MM)'),
  body('reason').optional({ values: 'falsy' })
    .isString().bail().trim().isLength({ max: 200 }).withMessage('Motif trop long (200 caract\u00e8res maximum)')
];