export function generateReport(review) {
    const markdown = `# Report for ${review.project}
    
## Findings
${review.findings.map(f => `- [${f.type}] ${f.detail}`).join('\n')}

## Summary
Model Used: ${review.modelUsed}
`;
    return { ...review, markdown };
}
