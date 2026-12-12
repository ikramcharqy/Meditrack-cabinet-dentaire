const mongoose = require('mongoose');

const STATUSES = ['confirme', 'annule'];

/** Rendez-vous pris par un patient chez un dentiste, sur un creneau de ses disponibilites. */
const appointmentSchema = new mongoose.Schema(
  {
    patient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    dentist: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    start: { type: String, required: true },
    end: { type: String, required: true },
    reason: { type: String, trim: true, maxlength: 200 },
    status: { type: String, enum: STATUSES, default: 'confirme' }
  },
  { timestamps: true }
);

// Un creneau ne peut etre confirme qu'une fois : meme en cas de deux demandes simultanees,
// la base refuse la seconde. Un rendez-vous annule libere le creneau.
appointmentSchema.index(
  { dentist: 1, date: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: 'confirme' } }
);

appointmentSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    return ret;
  }
});

module.exports = mongoose.model('Appointment', appointmentSchema);
module.exports.STATUSES = STATUSES;