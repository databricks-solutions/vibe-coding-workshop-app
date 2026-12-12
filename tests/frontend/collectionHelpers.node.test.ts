import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  firstVisibleCollection,
  defaultCollapsedGroups,
} from '../../src/components/library/collectionHelpers.ts';

describe('firstVisibleCollection', () => {
  it('picks the first industry tab when Sample is absent', () => {
    const first = firstVisibleCollection([
      { value: '', label: 'Select...' },
      { value: 'retail', label: 'Retail', kind: 'industry' },
      { value: 'cpg', label: 'CPG', kind: 'industry' },
      { value: 'travel', label: 'Travel & Hospitality', kind: 'industry' },
    ]);
    assert.equal(first?.value, 'retail');
  });

  it('prefers industry kind over function/solution to match IndustryTabs default kind', () => {
    const first = firstVisibleCollection([
      { value: 'finance_ops', label: 'Finance', kind: 'function' },
      { value: 'retail', label: 'Retail', kind: 'industry' },
      { value: 'genai', label: 'GenAI', kind: 'solution' },
    ]);
    assert.equal(first?.value, 'retail');
  });

  it('falls back to function or solution when no industries exist', () => {
    const first = firstVisibleCollection([
      { value: 'genai', label: 'GenAI', kind: 'solution' },
      { value: 'finance_ops', label: 'Finance', kind: 'function' },
    ]);
    assert.equal(first?.value, 'finance_ops');
  });

  it('returns undefined for empty options', () => {
    assert.equal(firstVisibleCollection([]), undefined);
    assert.equal(firstVisibleCollection([{ value: '', label: '' }]), undefined);
  });
});

describe('defaultCollapsedGroups', () => {
  it('keeps Industries open and collapses Business Functions & Technical Solutions by default', () => {
    assert.deepEqual(defaultCollapsedGroups(), {
      industry: false,
      function: true,
      solution: true,
    });
  });

  it('also opens the active collection kind when deep-linking to a non-industry collection', () => {
    assert.deepEqual(defaultCollapsedGroups('function'), {
      industry: false,
      function: false,
      solution: true,
    });
    assert.deepEqual(defaultCollapsedGroups('solution'), {
      industry: false,
      function: true,
      solution: false,
    });
  });
});
