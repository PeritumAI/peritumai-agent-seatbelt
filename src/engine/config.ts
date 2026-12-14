import { existsSync, readFileSync } from 'node:fs';
import { readContentText } from '../bundled.js';
import { projectConfigPath, userConfigPath } from './paths.js';
import {
  actionRank,
  actionRefusal,
  isRuleAction,
  type BuiltinRule,
  type CustomRule,
  type LoosenedRule,
  type RuleAction,
  type RuleDefaults,
  type RulePatch,
  type RuleSet,
} from './rule-types.js';

export type { BuiltinRule, CustomRule, LoosenedRule, RuleAction, RuleDefaults, RuleSet };

interface BuiltinFile {
  rulesVersion: string;
  defaults: RuleDefaults;
  rules: BuiltinRule[];
}

interface ConfigLayer {
  rules?: Record<string, unknown>;
  customRules?: unknown[];
}

let cachedBuiltin: BuiltinFile | undefined;

function builtinFile(): BuiltinFile {
  if (!cachedBuiltin) {
    const parsed: unknown = JSON.parse(readContentText('default-rules.json'));
    if (!isObject(parsed) || !Array.isArray(parsed.rules)) {
      throw new Error('content/default-rules.json is not a rules file');
    }
    cachedBuiltin = parsed as unknown as BuiltinFile;
  }
  return cachedBuiltin;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readLayer(file: string, warnings: string[]): ConfigLayer | undefined {
  if (!existsSync(file)) return undefined;
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    warnings.push(`Seatbelt: ignoring ${file}: unreadable`);
    return undefined;
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    warnings.push(`Seatbelt: ignoring ${file}: invalid JSON`);
    return undefined;
  }
  if (!isObject(data)) {
    warnings.push(`Seatbelt: ignoring ${file}: expected an object`);
    return undefined;
  }
  if ('defaults' in data) warnings.push(`Seatbelt: ${file}: "defaults" is not overridable`);
  if (data.rules !== undefined && !isObject(data.rules)) {
    warnings.push(`Seatbelt: ignoring ${file}: rules must be an object`);
    return undefined;
  }
  if (data.customRules !== undefined && !Array.isArray(data.customRules)) {
    warnings.push(`Seatbelt: ignoring ${file}: customRules must be an array`);
    return undefined;
  }
  return { rules: data.rules as Record<string, unknown> | undefined, customRules: data.customRules };
}

function patchFrom(value: unknown): RulePatch | undefined {
  if (!isObject(value)) return undefined;
  const patch: RulePatch = {};
  if (value.action !== undefined) {
    if (!isRuleAction(value.action)) return undefined;
    patch.action = value.action;
  }
  if (value.enabled !== undefined) {
    if (typeof value.enabled !== 'boolean') return undefined;
    patch.enabled = value.enabled;
  }
  if (typeof value.override === 'string') patch.override = value.override;
  if (typeof value.reason === 'string') patch.reason = value.reason;
  return patch;
}

interface LoosenSources {
  action: Map<string, string>;
  enabled: Map<string, string>;
}
function applyLayer(
  rules: BuiltinRule[],
  baseline: Map<string, BuiltinRule>,
  layer: ConfigLayer | undefined,
  file: string,
  warnings: string[],
  sources: LoosenSources,
): void {
  if (!layer?.rules) return;
  for (const [id, raw] of Object.entries(layer.rules)) {
    const rule = rules.find((item) => item.id === id);
    const base = baseline.get(id);
    if (!rule || !base) {
      warnings.push(`Seatbelt: ${file}: unknown rule ${id}`);
      continue;
    }
    const patch = patchFrom(raw);
    if (!patch) {
      warnings.push(`Seatbelt: ${file}: refused ${id}: override must be an object`);
      continue;
    }
    const reasons: string[] = [];
    if (patch.enabled === false && base.failClosed) reasons.push('failClosed rules cannot be loosened');
    if (patch.action && patch.action !== base.action) {
      const why = actionRefusal(base.action, patch.action, base.failClosed === true, patch);
      if (why) reasons.push(why);
    }
    if (reasons.length > 0) {
      warnings.push(`Seatbelt: ${file}: refused ${id}: ${reasons[0]}`);
      continue;
    }
    if (patch.action) {
      if (patch.action !== base.action && actionRank(patch.action) < actionRank(base.action)) sources.action.set(id, file);
      else if (patch.action !== base.action) sources.action.delete(id);
      rule.action = patch.action;
    }
    if (patch.enabled !== undefined) {
      rule.enabled = patch.enabled;
      if (patch.enabled) sources.enabled.delete(id);
      else sources.enabled.set(id, file);
    }
    if (patch.override) rule.override = patch.override;
    if (patch.reason) rule.reason = patch.reason;
  }
}

const TOOLS = new Set(['bash', 'write', 'read', 'mcp']);
const FLAG = /^[imsu]*$/;

function parseCustom(raw: unknown, file: string, warnings: string[]): CustomRule | undefined {
  if (!isObject(raw)) {
    warnings.push(`Seatbelt: ${file}: ignored a custom rule that is not an object`);
    return undefined;
  }
  const id = raw.id;
  if (typeof id !== 'string' || !/^X-[A-Za-z0-9][A-Za-z0-9-]*$/.test(id)) {
    warnings.push(`Seatbelt: ${file}: ignored a custom rule with an invalid id`);
    return undefined;
  }
  if (typeof raw.tool !== 'string' || !TOOLS.has(raw.tool) || !isRuleAction(raw.action)) {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}`);
    return undefined;
  }
  if (typeof raw.regex !== 'string' || typeof raw.message !== 'string' || raw.message.length === 0) {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}`);
    return undefined;
  }
  if (raw.message.length > 240) {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}: message is over 240 characters`);
    return undefined;
  }
  if (raw.failMessage !== undefined && typeof raw.failMessage !== 'string') {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}: failMessage must be a string`);
    return undefined;
  }
  if (typeof raw.failMessage === 'string' && raw.failMessage.length > 240) {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}: failMessage is over 240 characters`);
    return undefined;
  }
  const flags = raw.flags === undefined ? undefined : raw.flags;
  if (flags !== undefined && (typeof flags !== 'string' || !FLAG.test(flags))) {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}: bad flags`);
    return undefined;
  }
  try {
    new RegExp(raw.regex, flags);
  } catch {
    warnings.push(`Seatbelt: ${file}: ignored custom rule ${id}: invalid regex`);
    return undefined;
  }
  return {
    id,
    tool: raw.tool as CustomRule['tool'],
    regex: raw.regex,
    ...(flags ? { flags } : {}),
    action: raw.action,
    message: raw.message,
    ...(typeof raw.failMessage === 'string' && raw.failMessage.length > 0 ? { failMessage: raw.failMessage } : {}),
    enabled: raw.enabled === undefined ? true : raw.enabled === true,
  };
}

function customFrom(layer: ConfigLayer | undefined, file: string, warnings: string[]): CustomRule[] {
  if (!layer?.customRules) return [];
  const out: CustomRule[] = [];
  for (const raw of layer.customRules) {
    const rule = parseCustom(raw, file, warnings);
    if (!rule) continue;
    const existing = out.findIndex((item) => item.id === rule.id);
    if (existing >= 0) out.splice(existing, 1);
    out.push(rule);
  }
  return out;
}

export interface LoadRulesOptions {
  projectRoot: string;
  userConfigDir?: string;
}

function loosenedOf(rules: BuiltinRule[], baseline: Map<string, BuiltinRule>, sources: LoosenSources): LoosenedRule[] {
  const out: LoosenedRule[] = [];
  for (const rule of rules) {
    const base = baseline.get(rule.id);
    if (!base) continue;
    const disabled = rule.enabled === false && base.enabled !== false;
    const looser = !disabled && actionRank(rule.action) < actionRank(base.action);
    const file = disabled ? sources.enabled.get(rule.id) : looser ? sources.action.get(rule.id) : undefined;
    if (file) out.push({ id: rule.id, from: base.action, to: disabled ? 'disabled' : rule.action, file });
  }
  return out;
}
export function loadRules(opts: LoadRulesOptions): RuleSet {
  const file = builtinFile();
  const rules = structuredClone(file.rules);
  const baseline = new Map(rules.map((rule) => [rule.id, structuredClone(rule)]));
  const warnings: string[] = [];
  const sources: LoosenSources = { action: new Map(), enabled: new Map() };
  const userFile = userConfigPath(opts.userConfigDir);
  const projectFile = projectConfigPath(opts.projectRoot);
  const user = readLayer(userFile, warnings);
  const project = readLayer(projectFile, warnings);
  applyLayer(rules, baseline, user, userFile, warnings, sources);
  applyLayer(rules, baseline, project, projectFile, warnings, sources);
  const customRules = [
    ...customFrom(user, userFile, warnings),
    ...customFrom(project, projectFile, warnings),
  ];
  const byId = new Map<string, CustomRule>();
  for (const rule of customRules) byId.set(rule.id, rule);
  return {
    rulesVersion: file.rulesVersion,
    defaults: structuredClone(file.defaults),
    rules,
    customRules: [...byId.values()],
    loosened: loosenedOf(rules, baseline, sources),
    warnings,
  };
}
