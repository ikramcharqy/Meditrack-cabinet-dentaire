const router = require('express').Router();
const { param } = require('express-validator');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const asyncHandler = require('../utils/asyncHandler');
const rules = require('../validators/appointments.validators');
const appointments = require('../controllers/appointments.controller');

router.use(authenticate);

// Le patient reserve et consulte ses propres rendez-vous
router.post('/', authorize('patient'), validate(rules.create), asyncHandler(appointments.create));
router.get('/mine', authorize('patient'), asyncHandler(appointments.mine));
const appointmentId = validate([param('id').isMongoId().withMessage('Identifiant de rendez-vous invalide')]);
router.get('/:id/cancellation', authorize('patient'), appointmentId, asyncHandler(appointments.forCancellation));
router.patch('/:id/cancellation', authorize('patient'), appointmentId, asyncHandler(appointments.cancel));

module.exports = router;
