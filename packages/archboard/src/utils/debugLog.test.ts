import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { debugLog, debugError, debugWarn, setDebugMode, debug } from './debugLog';

describe('debugLog', () => {
    // In jsdom test environment, window exists and process.env.NODE_ENV is 'test'
    // We need to control debug mode via localStorage

    beforeEach(() => {
        // Clear localStorage debug flag before each test
        localStorage.removeItem('debug');
        // Spy on console methods
        vi.spyOn(console, 'log').mockImplementation(() => { });
        vi.spyOn(console, 'error').mockImplementation(() => { });
        vi.spyOn(console, 'warn').mockImplementation(() => { });
    });

    afterEach(() => {
        localStorage.removeItem('debug');
        vi.restoreAllMocks();
    });

    describe('setDebugMode', () => {
        it('should enable debug mode by setting localStorage', () => {
            setDebugMode(true);
            expect(localStorage.getItem('debug')).toBe('true');
        });

        it('should disable debug mode by removing localStorage key', () => {
            setDebugMode(true);
            setDebugMode(false);
            expect(localStorage.getItem('debug')).toBeNull();
        });
    });

    describe('debugLog', () => {
        it('should NOT log when debug is disabled', () => {
            debugLog('STORE', 'test message');
            // In test env NODE_ENV is 'test', not 'development', and localStorage debug is unset
            expect(console.log).not.toHaveBeenCalled();
        });

        it('should log when debug is enabled via localStorage', () => {
            setDebugMode(true);
            debugLog('STORE', 'test message');
            expect(console.log).toHaveBeenCalled();
        });

        it('should include category emoji prefix', () => {
            setDebugMode(true);
            debugLog('DRAG', 'dragging node');
            const callArgs = (console.log as any).mock.calls[0];
            expect(callArgs[0]).toContain('DRAG');
            expect(callArgs[0]).toContain('🎯');
        });

        it('should pass optional data argument', () => {
            setDebugMode(true);
            const data = { nodeId: 'x' };
            debugLog('ATTACH', 'attached', data);
            const callArgs = (console.log as any).mock.calls[0];
            expect(callArgs[2]).toBe(data);
        });
    });

    describe('debugError', () => {
        it('should NOT log when debug is disabled', () => {
            debugError('API', 'failed');
            expect(console.error).not.toHaveBeenCalled();
        });

        it('should log via console.error when enabled', () => {
            setDebugMode(true);
            debugError('API', 'failed', new Error('test'));
            expect(console.error).toHaveBeenCalled();
        });
    });

    describe('debugWarn', () => {
        it('should NOT log when debug is disabled', () => {
            debugWarn('EDGE', 'warning');
            expect(console.warn).not.toHaveBeenCalled();
        });

        it('should log via console.warn when enabled', () => {
            setDebugMode(true);
            debugWarn('EDGE', 'warning');
            expect(console.warn).toHaveBeenCalled();
        });
    });

    describe('debug convenience object', () => {
        it('should expose log, error, warn, and setEnabled methods', () => {
            expect(debug.log).toBe(debugLog);
            expect(debug.error).toBe(debugError);
            expect(debug.warn).toBe(debugWarn);
            expect(debug.setEnabled).toBe(setDebugMode);
        });
    });
});
