import { describe, it, expect } from 'vitest';
import { calculerDelta, estEnAlerte } from '../../api/modules/stock/logique.js';

describe('calculerDelta', () => {
  it('une entrée augmente le stock', () => {
    expect(calculerDelta('entree', 5)).toBe(5);
  });
  it('une sortie diminue le stock', () => {
    expect(calculerDelta('sortie', 3)).toBe(-3);
  });
  it('un ajustement garde son signe', () => {
    expect(calculerDelta('ajustement', -2)).toBe(-2);
    expect(calculerDelta('ajustement', 4)).toBe(4);
  });
  it('refuse les quantités invalides', () => {
    expect(calculerDelta('sortie', -1)).toBeNull();
    expect(calculerDelta('entree', 0)).toBeNull();
    expect(calculerDelta('entree', '5')).toBeNull();
    expect(calculerDelta('entree', NaN)).toBeNull();
  });
  it('refuse un type inconnu', () => {
    expect(calculerDelta('vol', 2)).toBeNull();
  });
});

describe('estEnAlerte', () => {
  it('alerte quand le stock est égal au seuil', () => {
    expect(estEnAlerte({ stock: 5, seuilAlerte: 5 })).toBe(true);
  });
  it('alerte quand le stock est sous le seuil', () => {
    expect(estEnAlerte({ stock: 4, seuilAlerte: 5 })).toBe(true);
  });
  it('pas d\'alerte au-dessus du seuil', () => {
    expect(estEnAlerte({ stock: 6, seuilAlerte: 5 })).toBe(false);
  });
});
