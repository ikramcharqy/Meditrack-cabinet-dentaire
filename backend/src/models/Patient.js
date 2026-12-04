const mongoose = require('mongoose');

// Numérotation FDI des dents permanentes. L'état initial ne suppose aucun diagnostic.
const toothNumbers = Array.from({ length: 32 }, (_, index) =>
  (Math.floor(index / 8) + 1) * 10 + (index % 8) + 1
);

const toothSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, enum: toothNumbers },
    status: { type: String, required: true, default: 'non-renseigne' }
  },
  { _id: false }
);

const medicalEntry = { type: String, required: true, trim: true, maxlength: 300 };

const patientSchema = new mongoose.Schema(
  {
    firstName: { type: String, required: true, trim: true, maxlength: 60 },
    lastName: { type: String, required: true, trim: true, maxlength: 60 },
    birthDate: { type: Date, required: true, max: () => new Date() },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    phone: {
      type: String,
      trim: true,
      maxlength: 20,
      required() { return !this.email; }
    },
    address: { type: String, trim: true, maxlength: 250 },
    medicalHistory: [medicalEntry],
    allergies: [medicalEntry],
    ongoingTreatments: [medicalEntry],
    odontogram: {
      type: [toothSchema],
      default: () => toothNumbers.map((number) => ({ number }))
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true, toJSON: { virtuals: true, versionKey: false } }
);

module.exports = mongoose.model('Patient', patientSchema);
