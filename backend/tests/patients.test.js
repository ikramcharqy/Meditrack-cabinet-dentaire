const request = require('supertest');
const app = require('../src/app');
const Patient = require('../src/models/Patient');
const { createUser } = require('./helpers');

const valid = {
  firstName: ' Camille ',
  lastName: 'Exemple',
  birthDate: '1998-02-28',
  email: 'CAMILLE@EXAMPLE.COM',
  phone: '+212 600 000 000',
  address: 'Adresse de test',
  medicalHistory: ['Antécédent fictif'],
  allergies: ['Allergie fictive'],
  ongoingTreatments: ['Traitement fictif']
};

describe('POST /api/patients', () => {
  it('enregistre le dossier, son créateur et les 32 dents FDI à initialiser', async () => {
    const { user, auth } = await createUser('dentiste');
    const { body, headers } = await request(app).post('/api/patients').set(auth)
      .send({ ...valid, odontogram: [], createdBy: null }).expect(201);

    expect(headers['cache-control']).toBe('no-store');
    expect(body.patient).toMatchObject({
      ...valid,
      firstName: 'Camille',
      email: 'camille@example.com',
      birthDate: '1998-02-28T00:00:00.000Z',
      createdBy: user.id
    });
    expect(body.patient.odontogram.map(({ number }) => number)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18,
      21, 22, 23, 24, 25, 26, 27, 28,
      31, 32, 33, 34, 35, 36, 37, 38,
      41, 42, 43, 44, 45, 46, 47, 48
    ]);
    expect(body.patient.odontogram.every(({ status }) => status === 'non-renseigne')).toBe(true);
    const saved = await Patient.findById(body.patient.id);
    expect(JSON.parse(JSON.stringify(saved))).toEqual(body.patient);
  });

  it('accepte les coordonnées par téléphone seul et les rubriques médicales vides', async () => {
    const { auth } = await createUser('dentiste');
    const { body } = await request(app).post('/api/patients').set(auth).send({
      firstName: 'Camille', lastName: 'Exemple', birthDate: '1998-02-28', phone: '0600000000'
    }).expect(201);
    expect(body.patient).toMatchObject({ medicalHistory: [], allergies: [], ongoingTreatments: [] });
  });

  it('accepte les coordonnées par e-mail seul', async () => {
    const { auth } = await createUser('dentiste');
    const { phone, ...data } = valid;
    await request(app).post('/api/patients').set(auth).send(data).expect(201);
  });

  it('signale les champs obligatoires, dont un moyen de contact', async () => {
    const { auth } = await createUser('dentiste');
    const { body } = await request(app).post('/api/patients').set(auth).send({ firstName: ' ' }).expect(400);
    expect(body.details.map(({ field }) => field)).toEqual(
      expect.arrayContaining(['firstName', 'lastName', 'birthDate', 'phone'])
    );
    expect(await Patient.countDocuments()).toBe(0);
  });

  it('refuse une date impossible ou future et des entrées médicales invalides', async () => {
    const { auth } = await createUser('dentiste');
    for (const fields of [
      { birthDate: '2023-02-29' },
      { birthDate: '9999-01-01' },
      { allergies: 'Texte libre' },
      { ongoingTreatments: [{}] }
    ]) {
      await request(app).post('/api/patients').set(auth).send({ ...valid, ...fields }).expect(400);
    }
    expect(await Patient.countDocuments()).toBe(0);
  });

  it('répond 401 sans connexion et ne crée aucun dossier', async () => {
    await request(app).post('/api/patients').send(valid).expect(401);
    expect(await Patient.countDocuments()).toBe(0);
  });

  it.each(['assistant', 'patient', 'admin'])('refuse la création au rôle %s', async (role) => {
    const { auth } = await createUser(role);
    await request(app).post('/api/patients').set(auth).send(valid).expect(403);
    expect(await Patient.countDocuments()).toBe(0);
  });
});
