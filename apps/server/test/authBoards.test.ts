import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { AuthSession, Board, Membership, User } from '../src/models/index.js';
import { createApp } from '../src/app.js';
import jwt from 'jsonwebtoken';
import { environment } from '../src/config/environment.js';

let mongo: MongoMemoryReplSet;
const origin = 'http://localhost:5173';
const app = createApp();
const owner = request.agent(app),
  editor = request.agent(app),
  viewer = request.agent(app),
  outsider = request.agent(app);
const register = (agent: typeof owner, email: string) =>
  agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .send({ email, password: 'test-password-123', displayName: email.split('@')[0] });
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(mongo.getUri());
  await Promise.all([User, Board, Membership, AuthSession].map((m) => m.createIndexes()));
}, 120000);
afterAll(async () => {
  await disconnectDatabase();
  if (mongo) await mongo.stop();
}, 30000);
describe('authentication and authorization', () => {
  let boardId: string;
  it('registers users, hashes passwords, and rejects invalid credentials and origins', async () => {
    const results = await Promise.all([
      register(owner, 'owner@example.test'),
      register(editor, 'editor@example.test'),
      register(viewer, 'viewer@example.test'),
      register(outsider, 'outsider@example.test'),
    ]);
    for (const r of results) {
      expect(r.status).toBe(201);
      expect(JSON.stringify(r.body)).not.toContain('test-password');
      const cookie = (r.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Strict/);
    }
    const stored = await User.findOne({ email: 'owner@example.test' })
      .select('+passwordHash')
      .lean();
    expect(stored?.passwordHash).not.toContain('test-password');
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', 'https://evil.test')
          .send({ email: 'owner@example.test', password: 'test-password-123' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .set('Origin', origin)
          .send({ email: 'owner@example.test', password: 'bad-password-123' })
      ).status,
    ).toBe(401);
    expect((await request(app).get('/api/boards')).status).toBe(401);
    const expired = jwt.sign({ sid: '000000000000000000000000' }, environment.JWT_SECRET, {
      subject: '000000000000000000000000',
      expiresIn: -1,
      issuer: 'sketchboard',
      audience: 'sketchboard-web',
    });
    expect(
      (
        await request(app)
          .get('/api/auth/me')
          .set('Cookie', 'access=' + expired)
      ).status,
    ).toBe(401);
  });
  it('enforces owner, editor, viewer and outsider roles on each board operation', async () => {
    const created = await owner
      .post('/api/boards')
      .set('Origin', origin)
      .send({ title: 'Private' });
    expect(created.status).toBe(201);
    boardId = created.body.id;
    expect((await outsider.get('/api/boards/' + boardId)).status).toBe(404);
    expect(
      (
        await outsider
          .post('/api/boards/' + boardId + '/duplicate')
          .set('Origin', origin)
          .send({})
      ).status,
    ).toBe(404);
    expect(
      (
        await owner
          .patch('/api/boards/' + boardId)
          .set('Origin', origin)
          .send({ title: '', ownerId: 'malicious' })
      ).status,
    ).toBe(400);
    expect(
      (
        await owner
          .post('/api/boards/' + boardId + '/share')
          .set('Origin', origin)
          .send({ email: 'editor@example.test', role: 'editor' })
      ).status,
    ).toBe(200);
    expect(
      (
        await owner
          .post('/api/boards/' + boardId + '/share')
          .set('Origin', origin)
          .send({ email: 'viewer@example.test', role: 'viewer' })
      ).status,
    ).toBe(200);
    expect((await editor.get('/api/boards/' + boardId)).body.role).toBe('editor');
    expect((await viewer.get('/api/boards/' + boardId)).body.role).toBe('viewer');
    expect(
      (
        await editor
          .patch('/api/boards/' + boardId)
          .set('Origin', origin)
          .send({ title: 'Updated' })
      ).status,
    ).toBe(200);
    expect(
      (
        await viewer
          .patch('/api/boards/' + boardId)
          .set('Origin', origin)
          .send({ title: 'No' })
      ).status,
    ).toBe(404);
    expect(
      (
        await editor
          .post('/api/boards/' + boardId + '/share')
          .set('Origin', origin)
          .send({ email: 'outsider@example.test', role: 'editor' })
      ).status,
    ).toBe(404);
    expect(
      (
        await viewer
          .delete('/api/boards/' + boardId)
          .set('Origin', origin)
          .send({})
      ).status,
    ).toBe(404);
    expect((await outsider.get('/api/boards')).body.items).toHaveLength(0);
    const copy = await viewer
      .post('/api/boards/' + boardId + '/duplicate')
      .set('Origin', origin)
      .send({});
    expect(copy.status).toBe(201);
    expect((await viewer.get('/api/boards/' + copy.body.id)).body.role).toBe('owner');
    expect(
      (
        await owner
          .post('/api/boards/' + boardId + '/share')
          .set('Origin', origin)
          .send({ email: 'editor@example.test', role: 'viewer' })
      ).status,
    ).toBe(200);
    expect(
      (
        await editor
          .patch('/api/boards/' + boardId)
          .set('Origin', origin)
          .send({ title: 'Forbidden' })
      ).status,
    ).toBe(404);
    expect(
      (
        await owner
          .delete('/api/boards/' + boardId)
          .set('Origin', origin)
          .send({})
      ).status,
    ).toBe(200);
    expect((await viewer.get('/api/boards/' + boardId)).status).toBe(404);
  });
  it('rotates refresh tokens once and revokes access on logout', async () => {
    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email: 'owner@example.test', password: 'test-password-123' });
    expect(login.status).toBe(200);
    const old = login.headers['set-cookie'] as unknown as string[];
    const oldRefresh = old.find((c) => c.startsWith('refresh='))!.split(';')[0]!;
    const refreshed = await agent.post('/api/auth/refresh').set('Origin', origin).send({});
    expect(refreshed.status).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/auth/refresh')
          .set('Origin', origin)
          .set('Cookie', oldRefresh)
          .send({})
      ).status,
    ).toBe(401);
    const access = (refreshed.headers['set-cookie'] as unknown as string[])
      .find((c) => c.startsWith('access='))!
      .split(';')[0]!;
    expect((await agent.post('/api/auth/logout').set('Origin', origin).send({})).status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', access)).status).toBe(401);
  });
});
