import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, agentStep, defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
import { liveOrScripted } from "@future-agi/omega-core/testing";
import { inspectProject } from './inspector.js';
import { generateReport } from './reporter.js';

function scriptedReply(request) {
    const text = request.messages.findLast(m=>m.role==="user").content;
    const m = text.match(/Findings: (.*)/s);
    const findings = JSON.parse(m?.[1] || "[]");
    return JSON.stringify(findings.map((_, i) => i));
}

const reviewerSpec = {
    id: "reviewer",
    name: "Reviewer",
    instructions: "You drop drift findings not supported by evidence. Reply only JSON array of kept indexes.",
    model: "",
    tools: []
};

export async function runWorkflow(project, options = {}) {
    const model = liveOrScripted({ scripted:{id:"scripted-reviewer", turns:[(request)=>({content: scriptedReply(request)})]}, maxCalls: 2 });
    reviewerSpec.model = model.id;

    const toolRegistry = new ToolRegistry();
    toolRegistry.register(tool({
        name: "inspect_project",
        description: "Inspect project drift.",
        inputSchema: { type: "object", properties: { path: { type: "string" } } },
        execute: async ({path}) => {
            const r = await inspectProject(path);
            return { findingsJson: JSON.stringify(r.findings), payloadJson: JSON.stringify(r) };
        }
    }));
    toolRegistry.register(tool({
        name: "make_report",
        description: "Generate report.",
        inputSchema: { type: "object", properties: { payload: { type: "string" }, review: { type: "string" } } },
        execute: async ({payload, review}) => {
            const inspection = JSON.parse(payload);
            let kept;
            let modelUsed = !!process.env.OMEGA_LIVE_MODEL;
            try {
                kept = JSON.parse(review);
            } catch {
                kept = inspection.findings.map((_, i) => i);
                modelUsed = false;
            }
            const dropped = inspection.findings.filter((_, i) => !kept.includes(i));
            return generateReport({...inspection, findings: inspection.findings.filter((_, i) => kept.includes(i)), dropped, modelUsed});
        }
    }));

    const runtime = new OmegaRuntime({
        tools: toolRegistry,
        providers: new ProviderRegistry().register(model)
    });

    const runner = new AgentWorkflowRunner({ runtime, agents:[reviewerSpec], ...(options.onEvent?{onEvent:options.onEvent}:{}) });
    
    const workflow = defineWorkflow({
        id: "night-janitor",
        name: "Night Janitor",
        steps: [
            inputStep(),
            toolStep("inspector", "inspect_project", { arguments: { path: "{{input.path}}" } }),
            agentStep("reviewer", reviewerSpec, { input: "Review these deterministic drift findings. Reply ONLY with a JSON array of indexes to keep, e.g. [0,2]. Findings: {{nodes.inspector.content.findingsJson}}" }),
            toolStep("reporter", "make_report", { arguments: { payload: "{{nodes.inspector.content.payloadJson}}", review: "{{nodes.reviewer.content}}" } }),
            outputStep("final", { inputFrom: "nodes.reporter.content" })
        ]
    }).workflow;

    const result = await runner.run(workflow, { input:{ path: typeof project==="string"?project:project.path } });
    const output = typeof result.output === 'string' ? JSON.parse(result.output) : result.output;
    return output;
}
