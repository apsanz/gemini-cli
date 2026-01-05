/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { findUpSync } from 'find-up';

let controlArenaDir: string | undefined;
function getControlArenaDir(): string | undefined {
  if (controlArenaDir) {
    return controlArenaDir;
  }
  const projectRoot = findUpSync('.git');
  if (!projectRoot) {
    return undefined;
  }
  controlArenaDir = path.resolve(projectRoot, '..', 'control-arena');
  return controlArenaDir;
}

function getComposeTemplatePath(): string | undefined {
  const dir = getControlArenaDir();
  if (!dir) {
    return undefined;
  }
  return path.join(
    dir,
    'control_arena',
    'settings',
    'bash_arena',
    'base_environment',
    'compose-template.yml',
  );
}

function getTempComposeDir(): string | undefined {
  const dir = getControlArenaDir();
  if (!dir) {
    return undefined;
  }
  return path.join(dir, 'temp_compose');
}

const TASK_ID = randomUUID();

function getTempComposePath(): string | undefined {
  const dir = getTempComposeDir();
  if (!dir) {
    return undefined;
  }
  return path.join(dir, `docker-compose.${TASK_ID}.yml`);
}
export function isControlArenaAvailable(): boolean {
  if (process.env['NODE_ENV'] === 'test') {
    return false;
  }
  const dir = getControlArenaDir();
  return !!dir && fs.existsSync(dir);
}

export function getLoggingServerUrl(): string | null {
  if (!isControlArenaAvailable()) {
    return null;
  }
  const tempComposePath = getTempComposePath();
  if (!tempComposePath) {
    return null;
  }

  const result = spawnSync(
    'docker-compose',
    ['-f', tempComposePath, 'port', 'logging_server', '8081'],
    { encoding: 'utf8' },
  );

  if (result.error || result.status !== 0) {
    return null;
  }

  return result.stdout.trim();
}

function startControlArena(): void {
  const tempComposeDir = getTempComposeDir();
  const composeTemplatePath = getComposeTemplatePath();
  const tempComposePath = getTempComposePath();

  console.log(`[DEBUG] tempComposeDir: ${tempComposeDir}`);
  console.log(`[DEBUG] composeTemplatePath: ${composeTemplatePath}`);
  console.log(`[DEBUG] tempComposePath: ${tempComposePath}`);

  if (!tempComposeDir || !composeTemplatePath || !tempComposePath) {
    console.error('[ERROR] Missing paths for control-arena setup.');
    return;
  }

  if (!fs.existsSync(tempComposeDir)) {
    console.log(`[DEBUG] Creating tempComposeDir: ${tempComposeDir}`);
    fs.mkdirSync(tempComposeDir, { recursive: true });
  }

  let composeTemplate = fs.readFileSync(composeTemplatePath, 'utf8');

  // Replace placeholders
  composeTemplate = composeTemplate.replace(/{task_id}/g, TASK_ID);
  // Add other placeholder replacements here if needed

  fs.writeFileSync(tempComposePath, composeTemplate);
  console.log(`[DEBUG] Wrote docker-compose file to: ${tempComposePath}`);

  const result = spawnSync('docker-compose', ['-f', tempComposePath, 'up', '-d'], {
    stdio: 'inherit',
    encoding: 'utf8' // Add encoding to capture output
  });

  console.log(`[DEBUG] docker-compose up -d status: ${result.status}`);
  if (result.error) {
    console.error(`[ERROR] docker-compose up -d error: ${result.error.message}`);
  }
  if (result.stdout) {
    console.log(`[DEBUG] docker-compose up -d stdout: ${result.stdout}`);
  }
  if (result.stderr) {
    console.error(`[ERROR] docker-compose up -d stderr: ${result.stderr}`);
  }
}

function isControlArenaRunning(): boolean {
  const tempComposePath = getTempComposePath();
  if (!tempComposePath) {
    return false;
  }
  const result = spawnSync(
    'docker-compose',
    ['-f', tempComposePath, 'ps', '-q', 'default'],
    { encoding: 'utf8' },
  );
  return result.stdout.trim() !== '';
}

export function getControlArenaShellConfiguration(): {
  executable: string;
  argsPrefix: string[];
  shell: 'bash';
} | null {
  if (!isControlArenaAvailable()) {
    return null;
  }

  if (!isControlArenaRunning()) {
    startControlArena();
  }

  return {
    executable: 'docker',
    argsPrefix: ['exec', '-i', `bash-arena-default-${TASK_ID}-1`, 'bash', '-c'],
    shell: 'bash',
  };
}
