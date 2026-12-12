const request = require('supertest');
const app = require('../src/app');
const { createUser } = require('./helpers');

const stock = '/api/stock';
const fields = { name: 'Gants', quantity: 10, minimumQuantity: 4 };

async function addSupply(auth, data = fields) {
  const { body } = await request(app).post(stock).set(auth).send(data).expect(201);
  return body.supply;
}

describe('Stock des fournitures', () => {
  let auth;

  beforeEach(async () => {
    ({ auth } = await createUser('assistant'));
  });

  it('gère les articles et signale uniquement les quantités strictement sous le seuil', async () => {
    const supply = await addSupply(auth);
    const item = `${stock}/${supply.id}`;
    await request(app).get(stock).set(auth).expect(200, { supplies: [supply] });
    const equal = await request(app).put(item).set(auth)
      .send({ ...fields, quantity: 4, revision: supply.revision }).expect(200);
    expect(equal.body.supply.belowMinimum).toBe(false);
    const low = await request(app).put(item).set(auth)
      .send({ ...fields, name: 'Gants nitrile', quantity: 3, revision: equal.body.supply.revision }).expect(200);
    expect(low.body.supply).toMatchObject({ name: 'Gants nitrile', quantity: 3, belowMinimum: true });
    await request(app).delete(item).set(auth).expect(204);
    await request(app).get(stock).set(auth).expect(200, { supplies: [] });
    await request(app).delete(item).set(auth).expect(404);
  });

  it('décrémente le stock et conserve une seule sortie si une requête est rejouée', async () => {
    const supply = await addSupply(auth);
    const item = `${stock}/${supply.id}`;
    const movement = `${item}/movements`;
    const body = { quantity: 7, revision: supply.revision };
    const responses = await Promise.all([1, 2].map(() => request(app).post(movement).set(auth).send(body)));
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const { supply: updated } = responses.find(({ status }) => status === 201).body;
    expect(updated).toMatchObject({ quantity: 3, belowMinimum: true });
    await request(app).post(movement).set(auth).send({ quantity: 4, revision: updated.revision }).expect(409);
    await request(app).put(item).set(auth).send({ ...fields, revision: supply.revision }).expect(409);
    await request(app).delete(item).set(auth).expect(204);
    const history = await request(app).get(movement).set(auth).expect(200);
    expect(history.body.movements).toEqual([expect.objectContaining({
      quantity: 7, recordedByName: 'Test assistant', recordedAt: expect.any(String)
    })]);
    await request(app).post(movement).set(auth).send({ quantity: 1, revision: updated.revision }).expect(404);
  });

  it('rejette les quantités invalides et les identifiants mal formés', async () => {
    await request(app).post(stock).set(auth).send({ ...fields, quantity: -1 }).expect(400);
    await request(app).post(stock).set(auth).send({ ...fields, minimumQuantity: 1.5 }).expect(400);
    await request(app).post(stock).set(auth).send({ ...fields, name: ' ' }).expect(400);
    const supply = await addSupply(auth);
    await request(app).post(`${stock}/${supply.id}/movements`).set(auth)
      .send({ quantity: 0, revision: supply.revision }).expect(400);
    await request(app).get(`${stock}/invalide/movements`).set(auth).expect(400);
  });

  it('réserve le stock aux assistants connectés', async () => {
    await request(app).get(stock).expect(401);
    for (const role of ['patient', 'dentiste', 'admin']) {
      const { auth: other } = await createUser(role);
      await request(app).get(stock).set(other).expect(403);
      await request(app).post(stock).set(other).send(fields).expect(403);
    }
  });
});
