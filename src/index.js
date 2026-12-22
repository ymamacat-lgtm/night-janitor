import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runWorkflow } from './workflow.js';
import { fetchSonarQubeQualityGate } from './sonarqube.js';

export async function runQueue(argv, options = {}) {
    let queueArg = 'queue.example.json';
    let outDir = '_logs';
    let delayMs = null;
    let resume = false;
    let maxProjects = Infinity;

    for (let i = 0; i < argv.length; i++) {
        if (argv[i].startsWith('--queue=')) {
            queueArg = argv[i].split('=')[1];
        } else if (argv[i] === '--queue') {
            queueArg = argv[++i];
        } else if (argv[i].startsWith('--out=')) {
            outDir = argv[i].split('=')[1];
        } else if (argv[i] === '--out') {
            outDir = argv[++i];
        } else if (argv[i].startsWith('--delay-ms=')) {
            delayMs = parseInt(argv[i].split('=')[1]);
        } else if (argv[i] === '--delay-ms') {
            delayMs = parseInt(argv[++i]);
        } else if (argv[i] === '--resume') {
            resume = true;
        } else if (argv[i].startsWith('--max-projects=')) {
            maxProjects = parseInt(argv[i].split('=')[1]);
        } else if (argv[i] === '--max-projects') {
            maxProjects = parseInt(argv[++i]);
        }
    }

    const queueData = JSON.parse(await fs.readFile(queueArg, 'utf-8'));
    const queue = queueData.projects || queueData;
    const effectiveDelay = delayMs ?? queueData.delayMs ?? 0;

    await fs.mkdir(path.join(outDir, 'reports'), { recursive: true });
    
    let checkpoint = { completed: [] };
    if (resume) {
        try {
            checkpoint = JSON.parse(await fs.readFile(path.join(outDir, 'checkpoint.json'), 'utf-8'));
        } catch {}
    }

    const logFile = path.join(outDir, 'night-janitor.log');
    const log = async (msg) => {
        const line = `${new Date().toISOString()} ${msg}\n`;
        await fs.appendFile(logFile, line);
        console.log(line.trim());
    };

    await log(resume && checkpoint.completed.length ? 'Run resumed' : 'Run start');
    const results = [];
    let processedThisSegment = 0;

    for (let i = 0; i < queue.length; i++) {
        const project = queue[i];
        const pPath = typeof project === 'string' ? project : project.path;
        const pName = typeof project === 'string' ? path.basename(pPath) : project.name;

        if (checkpoint.completed.includes(pName)) {
            await log(`Skipping ${pName}`);
            continue;
        }

        if (processedThisSegment >= maxProjects) break;

        await log(`Starting ${pName}`);
        let result;
        try {
            result = await runWorkflow(pPath);
        } catch (e) {
            await log(`Failed ${pName}: ${e.message || 'unknown'}`);
            await fs.writeFile(path.join(outDir, 'reports', `${pName}.md`), e.toString());
            checkpoint.completed.push(pName);
            await fs.writeFile(path.join(outDir, 'checkpoint.json.tmp'), JSON.stringify({ ...checkpoint, updatedAt: new Date().toISOString() }));
            await fs.rename(path.join(outDir, 'checkpoint.json.tmp'), path.join(outDir, 'checkpoint.json'));
            processedThisSegment++;
            continue;
        }

        if (!result || typeof result.markdown !== 'string') {
            await log(`Failed ${pName}: ${result && result.error ? result.error : 'unknown'}`);
            await fs.writeFile(path.join(outDir, 'reports', `${pName}.md`), result && result.error ? result.error : 'Failed workflow: no markdown returned');
        } else {
            await fs.writeFile(path.join(outDir, 'reports', `${pName}.md`), result.markdown);
            results.push({ ...result, name: pName });
        }

        checkpoint.completed.push(pName);
        await fs.writeFile(path.join(outDir, 'checkpoint.json.tmp'), JSON.stringify({ ...checkpoint, updatedAt: new Date().toISOString() }));
        await fs.rename(path.join(outDir, 'checkpoint.json.tmp'), path.join(outDir, 'checkpoint.json'));
        processedThisSegment++;
        await log(`Finished ${pName} with ${result.findings.length} findings`);

        if (i < queue.length - 1 && effectiveDelay > 0 && processedThisSegment < maxProjects) {
            await log(`Pacing wait ${effectiveDelay}ms`);
            await new Promise(r => setTimeout(r, effectiveDelay));
        }
    }

    const allNames = queue.map(p => typeof p === 'string' ? path.basename(p) : p.name);
    if (!allNames.every(n => checkpoint.completed.includes(n))) {
        await log(`Segment complete: ${checkpoint.completed.length}/${allNames.length} projects done`);
        return { results, summary: null, complete: false };
    }

    // Build the summary from every report on disk so a segmented/resumed
    // run reports all projects, not just the final segment's.
    let summary = `# Summary\n\n`;
    for (const name of allNames) {
        let findings = 0;
        let modelUsed = false;
        try {
            const report = await fs.readFile(path.join(outDir, 'reports', `${name}.md`), 'utf-8');
            const section = report.split('## Findings')[1]?.split('## Summary')[0] || '';
            findings = section.split('\n').filter(l => l.trim().startsWith('- [')).length;
            modelUsed = /Model Used: true/.test(report);
        } catch {}
        summary += `- ${name}: ${findings} findings, modelUsed: ${modelUsed}\n`;
    }

    if (process.env.SONAR_PROJECT_KEY) {
        const sonar = await fetchSonarQubeQualityGate(process.env.SONAR_PROJECT_KEY);
        summary += `\n## SonarQube\nStatus: ${sonar.status}\n`;
    }

    await fs.writeFile(path.join(outDir, 'summary.md'), summary);
    await log('Run complete');
    return { results, summary, complete: true };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    runQueue(process.argv.slice(2)).catch(console.error);
}
