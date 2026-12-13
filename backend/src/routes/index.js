const router = require('express').Router();

router.use('/health', require('./health.routes'));
router.use('/auth', require('./auth.routes'));
router.use('/users', require('./users.routes'));
router.use('/patients/:id/account', require('./patientAccount.routes'));
router.use('/patients', require('./patients.routes'));
router.use('/me', require('./me.routes'));
router.use('/availability', require('./availability.routes'));
router.use('/appointments', require('./appointments.routes'));
router.use('/stock', require('./stock.routes'));
router.use('/agenda', require('./agenda.routes'));

module.exports = router;
