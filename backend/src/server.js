const env = require('./config/env');
const app = require('./app');
const { connectDB } = require('./config/db');
const encryptPatientMedicalFields = require('./migrations/encryptPatientMedicalFields');
const { startNotifications } = require('./services/appointmentNotifications');

try {
  env.assertSecrets();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

connectDB(env.mongoUri)
  .then(encryptPatientMedicalFields)
  .then((migrated) => {
    if (migrated > 0) console.log(`Migration des dossiers patients : ${migrated} dossier(s) chiffré(s)`);
    app.listen(env.port, () => console.log(`API MediTrack sur http://localhost:${env.port}`));
    startNotifications();
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
