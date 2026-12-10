export interface Stdio {
  stdout: { write(chunk: string): void };
  stderr: { write(chunk: string): void };
  env: NodeJS.ProcessEnv;
  cwd: string;
  isTTY: boolean;
  columns: number;
  readLine(): string;
}
