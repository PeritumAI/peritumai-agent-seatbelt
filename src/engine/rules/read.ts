import { isSecretPath } from './locate.js';
import { stringList, type Matcher } from './types.js';

const FALLBACK = ['.env', '.env.*', '!.env.example', '!.env.sample', 'id_rsa*', '*.pem', '*.key', 'credentials.json'];

export const readSecrets: Matcher = {
  id: 'SB-READ-SECRETS',
  match(subject, _ctx, params) {
    if (subject.kind !== 'read' || !subject.filePath) return null;
    const globs = stringList(params, 'secretGlobs', FALLBACK);
    return isSecretPath(subject.filePath, globs) ? { targets: [subject.filePath] } : null;
  },
};

export const readMatchers: Matcher[] = [readSecrets];
