import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const artifact = (file) => readFileSync(
  new URL(`../../docs/implementation-plans/artifacts/${file}`, import.meta.url),
  'utf8',
).replaceAll('\r\n', '\n');

test('section event SQL patch anchors each match the tracked writer body once', () => {
  const proposal = artifact('2026-12-01-section-event-log-PROPOSAL.sql');
  const legacy = artifact('2026-11-20-sections-post-section-rebuild.sql');
  const protectedWriter = artifact('2026-09-30-standalone-timed-writer.sql');
  const functionBodies = new Map();
  const edits = [...proposal.matchAll(/\('([^']+)'\s*,\s*\$old\$([\s\S]+?)\$old\$\s*,\s*\$new\$([\s\S]+?)\$new\$\)/g)];

  assert.equal(edits.length, 12);
  for (const [, signature, before, after] of edits) {
    const name = signature.split('(')[0];
    let body = functionBodies.get(name);
    if (body === undefined) {
      const source = name === 'public.close_standalone_section_v1' ? legacy : protectedWriter;
      const start = source.indexOf(`function ${name}(`);
      assert.notEqual(start, -1, signature);
      const startBody = source.indexOf('as $$', start);
      const endBody = source.indexOf('$$;', startBody + 'as $$'.length);
      assert(startBody > start && endBody > startBody, signature);
      body = source.slice(startBody + 'as $$'.length, endBody);
    }

    assert.equal(body.split(before).length - 1, 1, `${signature}: ${before}`);
    functionBodies.set(name, body.replace(before, after));
  }

  const legacyClose = functionBodies.get('public.close_standalone_section_v1');
  const commit = functionBodies.get('public.commit_timed_section_v1');
  const protectedClose = functionBodies.get('public.timed_section_close_v1');
  assert.match(legacyClose, /insert into public\.section_history\([\s\S]+?events_json/);
  assert.match(legacyClose, /on conflict \(client_sitting_id\) do nothing/);
  assert.match(commit, /timed_section_save_checkpoint_v1\(r,canonical->'payload',at_time\)/);
  assert.match(commit, /values\(actor,r\.id,cid,canonical,r\.revision,outcome\)/);
  assert.match(protectedClose, /insert into public\.section_history\([\s\S]+?events_json/);
  assert.equal(protectedClose.match(/insert into public\.section_history/g)?.length, 1);
  assert.doesNotMatch(proposal, /update\s+public\.section_history/i);
});
