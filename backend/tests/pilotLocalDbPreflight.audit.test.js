'use strict';
const { inspect, fixtures } = require('../scripts/pilot-local-db-preflight');
const exists = () => true;
describe('offline local DB preflight', () => {
  test.each(['postgres://user:secret@remote.example/mzaya_integration_test','postgres://user:secret@localhost/mzaya_test','postgres://user:secret@localhost/mzaya','postgres://user:secret@localhost/mzaya_demo'])('refuses non-isolated target %s', TEST_DB_URL => {
    const r = inspect({ TEST_DB_URL, NODE_ENV: 'test' }, exists);
    expect(r.databaseKind).toBe('refused');
    expect(r.findings.find(x => x.check.startsWith('TEST_DB_URL')).ok).toBe(false);
  });
  test('recognizes only the isolated integration target', () => {
    const r = inspect({ TEST_DB_URL: 'postgres://user:secret@localhost:5432/mzaya_integration_test', NODE_ENV: 'test' }, exists);
    expect(r.databaseKind).toBe('isolated-integration');
    expect(r.findings.every(x => x.ok)).toBe(true);
  });
  test('does not infer target from DB_URL', () => expect(inspect({ DB_URL: 'postgres://localhost/mzaya_integration_test', NODE_ENV: 'test' }, exists).databaseKind).toBe('refused'));
  test('reports missing fixtures', () => expect(inspect({}, () => false).findings.slice(0, fixtures.length).every(x => !x.ok)).toBe(true));
});
