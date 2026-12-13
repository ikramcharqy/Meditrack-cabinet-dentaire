const Supply = require('../models/Supply');
const ApiError = require('../utils/ApiError');

const activeSupply = (id) => ({ _id: id, archived: false });
const missingSupply = () => ApiError.notFound('Fourniture introuvable');
const stockChanged = () => ApiError.conflict('Le stock a changé. Vérifiez la quantité avant de réessayer.');

function supplySummary({ _id, name, quantity, minimumQuantity, revision }) {
  return { id: _id, name, quantity, minimumQuantity, revision, belowMinimum: quantity < minimumQuantity };
}

exports.list = async (_req, res) => {
  const supplies = await Supply.find({ archived: false }).select('-movements').sort({ name: 1, _id: 1 });
  res.json({ supplies: supplies.map(supplySummary) });
};

exports.create = async (req, res) => {
  const { name, quantity, minimumQuantity } = req.body;
  const supply = await Supply.create({ name, quantity, minimumQuantity });
  res.status(201).json({ supply: supplySummary(supply) });
};

exports.update = async (req, res) => {
  const filter = activeSupply(req.params.id);
  const { name, quantity, minimumQuantity, revision } = req.body;
  const supply = await Supply.findOneAndUpdate(
    { ...filter, revision },
    { $set: { name, quantity, minimumQuantity }, $inc: { revision: 1 } },
    { new: true, runValidators: true, projection: { movements: 0 } }
  );
  if (!supply) {
    if (!await Supply.exists(filter)) throw missingSupply();
    throw stockChanged();
  }
  res.json({ supply: supplySummary(supply) });
};

exports.archive = async (req, res) => {
  const result = await Supply.updateOne(activeSupply(req.params.id), { $set: { archived: true } });
  if (!result.matchedCount) throw missingSupply();
  res.sendStatus(204);
};

exports.listMovements = async (req, res) => {
  const supply = await Supply.findById(req.params.id, { movements: { $slice: 50 } });
  if (!supply) throw missingSupply();
  const movements = supply.movements.map(({ _id, quantity, recordedByName, recordedAt }) => ({
    id: _id, quantity, recordedByName, recordedAt
  }));
  res.json({ movements });
};

exports.recordUsage = async (req, res) => {
  const filter = activeSupply(req.params.id);
  const { quantity, revision } = req.body;
  const movement = {
    quantity,
    recordedBy: req.user.id,
    recordedByName: [req.user.firstName, req.user.lastName].filter(Boolean).join(' '),
    recordedAt: new Date()
  };
  // Le débit et son historique sont écrits ensemble, même avec le MongoDB autonome de Docker.
  const supply = await Supply.findOneAndUpdate(
    { ...filter, revision, quantity: { $gte: quantity } },
    { $inc: { quantity: -quantity, revision: 1 }, $push: { movements: { $each: [movement], $position: 0 } } },
    { new: true, projection: { movements: 0 } }
  );
  if (!supply) {
    const current = await Supply.findOne(filter).select('quantity');
    if (!current) throw missingSupply();
    if (current.quantity < quantity) throw ApiError.conflict('Stock insuffisant pour cette sortie.');
    throw stockChanged();
  }
  res.status(201).json({ supply: supplySummary(supply) });
};
