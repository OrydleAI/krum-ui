import { describe, it, expect } from 'vitest';
import { GRID_SIZE, snapToGrid, snapValueToGrid } from './grid';

describe('grid utilities', () => {
    describe('GRID_SIZE constant', () => {
        it('should be a positive finite number so layout calculations are valid', () => {
            // Assert
            expect(GRID_SIZE).toBeGreaterThan(0);
            expect(Number.isFinite(GRID_SIZE)).toBe(true);
        });

        it('should equal 12.5 to match the design system grid', () => {
            // Assert
            expect(GRID_SIZE).toBe(12.5);
        });
    });

    describe('snapValueToGrid', () => {
        it('should return 0 when value is 0', () => {
            // Act
            const result = snapValueToGrid(0);

            // Assert
            expect(result).toBe(0);
        });

        it('should keep values unchanged when they are already on the grid', () => {
            // Act & Assert
            expect(snapValueToGrid(12.5)).toBe(12.5);
            expect(snapValueToGrid(25)).toBe(25);
            expect(snapValueToGrid(50)).toBe(50);
            expect(snapValueToGrid(100)).toBe(100);
        });

        it('should round a value to the nearest grid step', () => {
            // Arrange — 7 / 12.5 = 0.56 → rounds to 1 → 12.5
            // Act & Assert
            expect(snapValueToGrid(7)).toBe(12.5);
            // 5 / 12.5 = 0.4 → rounds to 0 → 0
            expect(snapValueToGrid(5)).toBe(0);
        });

        it('should snap negative values to the nearest grid step below zero', () => {
            // Act & Assert
            expect(snapValueToGrid(-12.5)).toBe(-12.5);
            expect(snapValueToGrid(-7)).toBe(-12.5);
            // Math.round(-0.4) → -0 in JS; numerically correct (rounds toward 0)
            expect(snapValueToGrid(-5) + 0).toBe(0);
        });

        it('should handle large values without precision loss', () => {
            // Arrange
            const largeValue = 10000;

            // Act
            const snapped = snapValueToGrid(largeValue);

            // Assert — result is a multiple of GRID_SIZE
            expect(snapped % GRID_SIZE).toBe(0);
            expect(snapped).toBe(10000); // 10000 is an exact multiple of 12.5
        });
    });

    describe('snapToGrid', () => {
        it('should snap both x and y coordinates to the grid', () => {
            // Act
            const result = snapToGrid({ x: 7, y: 18 });

            // Assert
            expect(result.x).toBe(12.5);
            expect(result.y).toBe(12.5);
        });

        it('should return {0, 0} for the origin', () => {
            // Act
            const result = snapToGrid({ x: 0, y: 0 });

            // Assert
            expect(result).toEqual({ x: 0, y: 0 });
        });

        it('should keep aligned positions unchanged', () => {
            // Act
            const result = snapToGrid({ x: 25, y: 50 });

            // Assert
            expect(result).toEqual({ x: 25, y: 50 });
        });

        it('should handle negative coordinates correctly', () => {
            // Act
            const result = snapToGrid({ x: -30, y: -18 });

            // Assert — outputs must be multiples of GRID_SIZE
            expect(result.x % GRID_SIZE + 0).toBe(0);
            expect(result.y % GRID_SIZE + 0).toBe(0);
        });

        it('should handle mixed positive and negative coordinates', () => {
            // Act
            const result = snapToGrid({ x: 7, y: -7 });

            // Assert
            expect(result.x).toBe(12.5);
            expect(result.y).toBe(-12.5);
        });

        it('should return a new object so the input is not mutated', () => {
            // Arrange
            const input = { x: 7, y: 18 };

            // Act
            const result = snapToGrid(input);

            // Assert
            expect(result).not.toBe(input);
            expect(input.x).toBe(7);
            expect(input.y).toBe(18);
        });
    });
});
