import { describe, expect, it } from 'vitest';
import { validateServiceForm } from './services/ServiceFormDialog';
import { validateRegistration } from './RegisterPage';

const validForm = {
  name: 'payments-api',
  description: '',
  environment: 'production' as const,
  team: 'Payments',
  url: '',
  thresholds: {
    cpu: { warning: '70', critical: '90' },
    memory: { warning: '75', critical: '90' },
    responseTimeMs: { warning: '500', critical: '1500' },
  },
};

describe('validateServiceForm', () => {
  it('accepts a valid service', () => {
    expect(validateServiceForm(validForm)).toEqual({});
  });

  it('rejects names that are not lowercase-hyphen identifiers', () => {
    expect(validateServiceForm({ ...validForm, name: 'Payments API' }).name).toBeDefined();
    expect(validateServiceForm({ ...validForm, name: '-bad' }).name).toBeDefined();
    expect(validateServiceForm({ ...validForm, name: 'ab' }).name).toBeDefined();
  });

  it('requires critical to be above warning and within range', () => {
    const errors = validateServiceForm({
      ...validForm,
      thresholds: { ...validForm.thresholds, cpu: { warning: '90', critical: '80' }, memory: { warning: '75', critical: '150' } },
    });
    expect(errors['thresholds.cpu.critical']).toBe('Must be above warning');
    expect(errors['thresholds.memory.critical']).toBe('Between 1 and 100');
  });

  it('rejects non-numeric thresholds and invalid URLs', () => {
    const errors = validateServiceForm({
      ...validForm,
      url: 'not a url',
      thresholds: { ...validForm.thresholds, responseTimeMs: { warning: 'abc', critical: '1500' } },
    });
    expect(errors.url).toBeDefined();
    expect(errors['thresholds.responseTimeMs.warning']).toBeDefined();
  });
});

describe('validateRegistration', () => {
  it('accepts valid input', () => {
    expect(validateRegistration({ name: 'Sam Lee', email: 'sam@example.com', password: 'Secur3pass' })).toEqual({});
  });

  it('enforces the same password rules as the server', () => {
    expect(validateRegistration({ name: 'Sam', email: 'sam@example.com', password: 'short1' }).password).toMatch(/at least 8/);
    expect(validateRegistration({ name: 'Sam', email: 'sam@example.com', password: 'onlyletters' }).password).toMatch(
      /letter and a number/,
    );
    expect(validateRegistration({ name: 'S', email: 'bad', password: 'Secur3pass' })).toMatchObject({
      name: expect.any(String),
      email: expect.any(String),
    });
  });
});
