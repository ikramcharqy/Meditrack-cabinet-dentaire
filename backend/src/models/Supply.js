const mongoose = require('mongoose');

const movementSchema = new mongoose.Schema({
  quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recordedByName: { type: String, required: true },
  recordedAt: { type: Date, required: true }
});

const supplySchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true, maxlength: 120 },
  quantity: { type: Number, required: true, min: 0, validate: Number.isInteger },
  minimumQuantity: { type: Number, required: true, min: 0, validate: Number.isInteger },
  archived: { type: Boolean, default: false },
  movements: { type: [movementSchema], default: [] }
}, { versionKey: 'revision' });

module.exports = mongoose.model('Supply', supplySchema);
