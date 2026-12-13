const router = require('express').Router();
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const asyncHandler = require('../utils/asyncHandler');
const rules = require('../validators/agenda.validators');
const agenda = require('../controllers/agenda.controller');

// Agenda du dentiste connecté : ses propres rendez-vous uniquement
router.use(authenticate, authorize('dentiste'));

router.get('/', validate(rules.list), asyncHandler(agenda.list));
router.patch('/:id', validate(rules.move), asyncHandler(agenda.move));

module.exports = router;
