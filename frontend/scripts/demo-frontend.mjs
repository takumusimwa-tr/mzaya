import { createServer } from 'vite';
import process from 'node:process';
process.env.VITE_MZAYA_DEMO = 'true';
process.env.VITE_API_URL = 'http://127.0.0.1:5108/api';
process.env.VITE_SOCKET_URL = 'http://127.0.0.1:5108';
const server = await createServer({ server: { host: '127.0.0.1', port: 5178, strictPort: true } });
await server.listen();
server.printUrls();
