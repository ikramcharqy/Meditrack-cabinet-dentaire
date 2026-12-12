const router = require('express').Router();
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

module.exports = router;