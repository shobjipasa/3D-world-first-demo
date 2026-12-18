import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// Dev-only: POST /__shot?name=x with a PNG data URL saves it to ./shots for visual QA.
export default {
  base: './', // relative URLs so the build works under the GitHub Pages /repo/ path
  plugins: [{
    name: 'shots',
    configureServer(server) {
      server.middlewares.use('/__shot', (req, res) => {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'shot').replace(/[^\w-]/g, '');
          const dir = resolve(server.config.root, 'shots'); mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, name + '.jpg'), Buffer.from(body.split(',')[1], 'base64'));
          res.end('ok');
        });
      });
    },
  }],
};
