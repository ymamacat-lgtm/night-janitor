import http from 'node:http';
import https from 'node:https';
import { pathToFileURL } from 'node:url';

const port = process.env.PORT || 18787;

function startBridge(port) {
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/v1beta/openai/chat/completions') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        const data = JSON.parse(body);
        const options = {
          hostname: 'generativelanguage.googleapis.com',
          path: `/v1beta/models/${data.model}:generateContent`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': process.env.GEMINI_API_KEY
          }
        };

        const proxyReq = https.request(options, (proxyRes) => {
          let proxyData = '';
          proxyRes.on('data', chunk => proxyData += chunk);
          proxyRes.on('end', () => {
            const geminiResponse = JSON.parse(proxyData);
            const response = {
              id: 'chatcmpl-123',
              object: 'chat.completion',
              created: Math.floor(Date.now() / 1000),
              model: data.model,
              choices: [{
                message: {
                  role: 'assistant',
                  content: geminiResponse.candidates[0].content.parts[0].text
                }
              }]
            };
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(response));
          });
        });
        proxyReq.write(JSON.stringify({
          contents: data.messages.map(m => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }]
          }))
        }));
        proxyReq.end();
      });
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  server.listen(port);
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  startBridge(port);
  console.log(`Gemini bridge running on port ${port}`);
}

export { startBridge };
