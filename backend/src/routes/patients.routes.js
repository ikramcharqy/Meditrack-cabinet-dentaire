const router = require('express').Router();
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const asyncHandler = require('../utils/asyncHandler');
const rules = require('../validators/patients.validators');
const patients = require('../controllers/patients.controller');

router.post('/', authenticate, authorize('dentiste'), validate(rules.create), asyncHandler(patients.create));

module.exports = router;
