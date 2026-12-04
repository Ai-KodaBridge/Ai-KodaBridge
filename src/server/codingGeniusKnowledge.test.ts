import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditWorkspaceCode,
  formatKnowledgeContext,
  getDefaultEngineeringSeedMemories,
  selectEngineeringKnowledge,
} from './codingGeniusKnowledge';

test('selectEngineeringKnowledge ranks security rules high for security persona and auth files', () => {
  const rules = selectEngineeringKnowledge('перевір на вразливості та xss', 'src/services/auth.ts', 'security', 3);
  assert.equal(rules.length, 3);
  const text = formatKnowledgeContext(rules, 'security');
  assert.equal(text.includes('OWASP'), true);
});

test('auditWorkspaceCode detects high-severity security risks and low-severity typing issues', () => {
  const findings = auditWorkspaceCode({
    'src/bad.ts': [
      'export function run(input: any) {',
      '  document.write(input);',
      '  return eval(input);',
      '}',
    ].join('\n'),
    'src/good.ts': 'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
  });

  assert.equal(findings.some((f) => f.severity === 'high' && f.category.includes('XSS')), true);
  assert.equal(findings.some((f) => f.severity === 'high' && f.category.includes('коду')), true);
  assert.equal(findings.some((f) => f.severity === 'low' && f.path === 'src/bad.ts'), true);
  assert.equal(findings.some((f) => f.path === 'src/good.ts'), false);
});

test('getDefaultEngineeringSeedMemories provides baseline best-practice memories', () => {
  const seeds = getDefaultEngineeringSeedMemories();
  assert.equal(seeds.length >= 3, true);
  assert.equal(seeds.every((s) => s.content.length > 20), true);
});
