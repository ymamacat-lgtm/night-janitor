import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';
import path from 'node:path';
import { inspectProject } from '../src/inspector.js';
import { runQueue } from '../src/index.js';
import { runWorkflow } from '../src/workflow.js';

test('inspector finds drifts', async (t) => {
    const clean = await inspectProject('fixtures/clean-project');
    assert.strictEqual(clean.findings.length, 0);

    const env = await inspectProject('fixtures/env-committed');
    assert.ok(env.findings.some(f => f.type === 'env-committed'));
});

test('runQueue tests', async (t) => {
    const out = 'test/run-output';
    await fs.rm(out, { recursive: true, force: true });
    
    await runQueue(['--queue', 'queue.example.json', '--out', out, '--delay-ms', '10']);
    
    assert.ok((await fs.stat(path.join(out, 'checkpoint.json'))).isFile());
    assert.ok((await fs.stat(path.join(out, 'night-janitor.log'))).isFile());
    
    const log = await fs.readFile(path.join(out, 'night-janitor.log'), 'utf-8');
    assert.ok(log.includes('Finished'));
    
    // Resume test
    await runQueue(['--queue', 'queue.example.json', '--out', out, '--resume']);
    const log2 = await fs.readFile(path.join(out, 'night-janitor.log'), 'utf-8');
    assert.ok(log2.includes('Skipping'));
});

test('runWorkflow on missing-script', async (t) => {
    const result = await runWorkflow('fixtures/missing-script');
    assert.ok(result.findings.some(f => f.type === 'missing-script'));
    assert.ok(result.markdown.includes('missing-script'));
});

test('segmented run resumes and summary covers all projects', async () => {
    const out = 'test/run-output-segmented';
    await fs.rm(out, { recursive: true, force: true });
    const first = await runQueue(['--queue', 'queue.example.json', '--out', out, '--delay-ms', '0', '--max-projects', '2']);
    assert.strictEqual(first.complete, false);
    const log1 = await fs.readFile(path.join(out, 'night-janitor.log'), 'utf-8');
    assert.ok(log1.includes('Segment complete: 2/5'));
    const second = await runQueue(['--queue', 'queue.example.json', '--out', out, '--delay-ms', '0', '--resume']);
    assert.strictEqual(second.complete, true);
    const summary = await fs.readFile(path.join(out, 'summary.md'), 'utf-8');
    for (const name of ['clean-project','missing-script','license-mismatch','env-committed','stale-todo']) {
        assert.ok(summary.includes(`- ${name}:`), `summary missing ${name}`);
    }
});
