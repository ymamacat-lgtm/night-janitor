export async function reviewInspection(inspection, options = {}) {
    if (options.modelEnabled && process.env.GEMINI_API_KEY) {
        try {
            const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': process.env.GEMINI_API_KEY
                },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: "Filter these findings to only real drift issues: " + JSON.stringify(inspection.findings) }] }]
                })
            });
            const data = await response.json();
            // Assuming model returns indexes to keep. For now, we simulate.
            return { ...inspection, findings: inspection.findings, dropped: [], modelUsed: true };
        } catch (e) {
            return { ...inspection, findings: inspection.findings, dropped: [], modelUsed: false, modelError: e.message };
        }
    }
    return { ...inspection, findings: inspection.findings, dropped: [], modelUsed: false };
}
