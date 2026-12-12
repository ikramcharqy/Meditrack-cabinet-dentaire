const router = require('express').Router();
const { body, param } = require('express-validator');
const authenticate = require('../middlewares/authenticate');
const authorize = require('../middlewares/authorize');
const validate = require('../middlewares/validate');
const asyncHandler = require('../utils/asyncHandler');
const stock = require('../controllers/stock.controller');

const id = param('id').isMongoId().withMessage('Identifiant invalide');
const wholeNumber = (field, min = 0) => body(field)
  .custom((value) => Number.isSafeInteger(value) && value >= min)
  .withMessage(`Saisissez un nombre entier supérieur ou égal à ${min}.`);
const supplyFields = [
  body('name').isString().bail().trim().isLength({ min: 1, max: 120 })
    .withMessage('Saisissez un nom de 1 à 120 caractères.'),
  wholeNumber('quantity'),
  wholeNumber('minimumQuantity')
];

router.use(authenticate, authorize('assistant'));
router.get('/', asyncHandler(stock.list));
router.post('/', validate(supplyFields), asyncHandler(stock.create));
router.put('/:id', validate([id, ...supplyFields, wholeNumber('revision')]), asyncHandler(stock.update));
router.delete('/:id', validate([id]), asyncHandler(stock.archive));
router.get('/:id/movements', validate([id]), asyncHandler(stock.listMovements));
router.post('/:id/movements', validate([id, wholeNumber('quantity', 1), wholeNumber('revision')]),
  asyncHandler(stock.recordUsage));

module.exports = router;
