import { spawn } from 'node:child_process';

const child = spawn('npx', ['electron', '.'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    ELECTRON_START_URL: process.env.ELECTRON_START_URL || 'http://localhost:3000',
  },
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
