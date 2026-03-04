import { describe, it, expect } from 'vitest';
import {
    mapLegacyTypeToCanonicalType,
    getNodeType,
    getAllNodeTypes,
    DEFAULT_NODE_TYPES,
    type CanonicalNodeType,
} from './nodeRegistry';

describe('nodeRegistry', () => {
    // ---------------------------------------------------------------------------
    // DEFAULT_NODE_TYPES catalogue
    // ---------------------------------------------------------------------------
    describe('DEFAULT_NODE_TYPES', () => {
        it('should contain exactly five canonical types', () => {
            const types = DEFAULT_NODE_TYPES.map((t) => t.type);
            expect(types).toEqual(['system', 'person', 'container', 'component', 'store']);
        });

        it('every entry should have required shape fields', () => {
            DEFAULT_NODE_TYPES.forEach((entry) => {
                expect(typeof entry.type).toBe('string');
                expect(typeof entry.label).toBe('string');
                expect(typeof entry.icon).toBe('string');
                expect(typeof entry.color).toBe('string');
                expect(entry.preferredWidth).toBeGreaterThan(0);
                expect(entry.preferredHeight).toBeGreaterThan(0);
                expect(entry.data).toBeDefined();
                expect(typeof entry.data!.label).toBe('string');
                expect(typeof entry.data!.c4Type).toBe('string');
            });
        });

        it('each node type should have a unique color to be visually distinct', () => {
            const colors = DEFAULT_NODE_TYPES.map((t) => t.color);
            const unique = new Set(colors);
            expect(unique.size).toBe(colors.length);
        });
    });

    // ---------------------------------------------------------------------------
    // getNodeType
    // ---------------------------------------------------------------------------
    describe('getNodeType', () => {
        it('should return the entry for each canonical type', () => {
            (['system', 'person', 'container', 'component', 'store'] as const).forEach((type) => {
                const entry = getNodeType(type);
                expect(entry).toBeDefined();
                expect(entry!.type).toBe(type);
            });
        });

        it('should return undefined for an unknown type', () => {
            expect(getNodeType('unknown-type')).toBeUndefined();
            expect(getNodeType('')).toBeUndefined();
        });
    });

    // ---------------------------------------------------------------------------
    // getAllNodeTypes
    // ---------------------------------------------------------------------------
    describe('getAllNodeTypes', () => {
        it('should return a copy of the DEFAULT_NODE_TYPES array', () => {
            const all = getAllNodeTypes();
            expect(all).toEqual(DEFAULT_NODE_TYPES);
            expect(all).not.toBe(DEFAULT_NODE_TYPES); // should be a defensive copy
        });

        it('should be safe to mutate without affecting the registry', () => {
            const all = getAllNodeTypes();
            all.pop();
            expect(getAllNodeTypes()).toHaveLength(5);
        });
    });

    // ---------------------------------------------------------------------------
    // mapLegacyTypeToCanonicalType
    // ---------------------------------------------------------------------------
    describe('mapLegacyTypeToCanonicalType', () => {
        // Direct canonical hits
        it.each<[string, CanonicalNodeType]>([
            ['system', 'system'],
            ['person', 'person'],
            ['container', 'container'],
            ['component', 'component'],
            ['store', 'store'],
        ])('should map canonical type "%s" to "%s"', (input, expected) => {
            expect(mapLegacyTypeToCanonicalType(input)).toBe(expected);
        });

        // Case-insensitive mapping
        it('should be case-insensitive', () => {
            expect(mapLegacyTypeToCanonicalType('System')).toBe('system');
            expect(mapLegacyTypeToCanonicalType('PERSON')).toBe('person');
            expect(mapLegacyTypeToCanonicalType('Container')).toBe('container');
            expect(mapLegacyTypeToCanonicalType('COMPONENT')).toBe('component');
        });

        // Person-family aliases
        it.each(['external', 'third-party', 'user', 'actor'])(
            'should map person alias "%s" → person',
            (alias) => {
                expect(mapLegacyTypeToCanonicalType(alias)).toBe('person');
            }
        );

        // System-family aliases
        it.each(['context', 'c4-context'])(
            'should map system alias "%s" → system',
            (alias) => {
                expect(mapLegacyTypeToCanonicalType(alias)).toBe('system');
            }
        );

        // Container-family aliases
        it.each([
            'service',
            'custom-service',
            'microservice',
            'api',
            'custom-api',
            'database',
            'custom-database',
            'cache',
            'queue',
            'worker',
            'custom-worker',
            'ui',
            'custom-ui',
            'frontend',
            'mobile',
            'server',
            'cloud',
            'network',
            'security',
        ])('should map container alias "%s" → container', (alias) => {
            expect(mapLegacyTypeToCanonicalType(alias)).toBe('container');
        });

        // Component-family aliases
        it.each(['code', 'file', 'module', 'class', 'function'])(
            'should map component alias "%s" → component',
            (alias) => {
                expect(mapLegacyTypeToCanonicalType(alias)).toBe('component');
            }
        );

        // Default fallback for unknown strings
        it('should fall back to "component" for unknown types', () => {
            expect(mapLegacyTypeToCanonicalType('random-unknown')).toBe('component');
            expect(mapLegacyTypeToCanonicalType('foobar')).toBe('component');
        });

        // undefined / empty
        it('should fall back to "component" when input is undefined', () => {
            expect(mapLegacyTypeToCanonicalType(undefined)).toBe('component');
        });

        it('should fall back to "component" for an empty string', () => {
            expect(mapLegacyTypeToCanonicalType('')).toBe('component');
        });
    });
});
