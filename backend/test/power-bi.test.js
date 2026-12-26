import test from 'node:test';
import assert from 'node:assert/strict';
import { embedUrl, powerBiConfig } from '../src/reports/powerBi.js';

const base = 'https://app.powerbi.com/reportEmbed';
const report = base + '?reportId=11111111-2222-3333-4444-555555555555';

test('accepts only organizational embeds, strips unexpected parameters', () => {
  assert.equal(embedUrl('  '), null);
  assert.equal(embedUrl(report + '&filter=x&access_token=x'), report + '&autoAuth=true');
  for (const value of [base, report.replace('https:', 'http:'), report.replace('.com', '.com.example'),
    report.replace('reportEmbed', 'view'), report + '&ctid=bad', 'invalid']) assert.throws(() => embedUrl(value));
});

test('isolates management reports and distinguishes missing and invalid URLs', () => {
  const previous = process.env.POWER_BI_EMBED_URL;
  try {
    const run = (role, location) => {
      const response = { code: 200, set(k,v) { assert.match(v,/no-store/); },
        status(code) { this.code = code; return this; }, json(body) { return [this.code, body]; } };
      return powerBiConfig({user:{role,location}}, response);
    };
    process.env.POWER_BI_EMBED_URL = report;
    for (const role of ['Staff','WarehouseStaff', undefined]) assert.equal(run(role)[0],403);
    assert.equal(run('StoreManager','Central')[0],403);
    for (const [role,key,id] of [['StoreManager','POWER_BI_STORE_EMBED_URL','22222222'],
        ['WarehouseManager','POWER_BI_WAREHOUSE_EMBED_URL','33333333']]) {
      const saved = process.env[key];
      try {
        delete process.env[key];
        assert.deepEqual(run(role), [200,{url:null}]);
        const scoped = report.replace('11111111',id);
        process.env[key] = scoped;
        assert.deepEqual(run(role), [200,{url:scoped + '&autoAuth=true'}]);
        process.env[key] = 'invalid';
        assert.equal(run(role)[0],503);
      } finally {
        if (saved === undefined) delete process.env[key];
        else process.env[key] = saved;
      }
    }
    assert.equal(run('Admin')[1].url, report + '&autoAuth=true');
    delete process.env.POWER_BI_EMBED_URL;
    assert.deepEqual(run('Admin'), [200,{url:null}]);
    process.env.POWER_BI_EMBED_URL = 'invalid';
    assert.equal(run('Admin')[0],503);
  } finally {
    if (previous === undefined) delete process.env.POWER_BI_EMBED_URL;
    else process.env.POWER_BI_EMBED_URL = previous;
  }
});
