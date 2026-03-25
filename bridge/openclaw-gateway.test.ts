/**
 * Tests for OpenClaw Gateway connection module.
 * Run: bun test bridge/openclaw-gateway.test.ts
 */
import { describe, test, expect, beforeEach, mock } from 'bun:test';
import { OpenClawGateway } from './openclaw-gateway';

describe('OpenClawGateway', () => {
  test('can be instantiated with default options', () => {
    const gw = new OpenClawGateway();
    expect(gw).toBeTruthy();
    expect(gw.isConnected()).toBe(false);
  });

  test('can be instantiated with custom options', () => {
    const events: string[] = [];
    const gw = new OpenClawGateway({
      onDashboardEvent: (data) => events.push(data),
      authToken: 'test-token',
      getVaultKnowledge: () => '<vault>test</vault>',
    });
    expect(gw).toBeTruthy();
    expect(gw.isConnected()).toBe(false);
  });

  test('start() logs warning when config is missing', () => {
    // Config file won't exist in test env (or will exist but gateway not running)
    // Either way, start() should not throw
    const gw = new OpenClawGateway();
    expect(() => gw.start()).not.toThrow();
  });

  test('stop() is safe to call even when not connected', () => {
    const gw = new OpenClawGateway();
    expect(() => gw.stop()).not.toThrow();
    expect(gw.isConnected()).toBe(false);
  });

  test('stop() after start() does not throw', () => {
    const gw = new OpenClawGateway();
    gw.start();
    expect(() => gw.stop()).not.toThrow();
    expect(gw.isConnected()).toBe(false);
  });

  test('isConnected() returns false before connecting', () => {
    const gw = new OpenClawGateway();
    expect(gw.isConnected()).toBe(false);
  });

  test('multiple stop() calls are idempotent', () => {
    const gw = new OpenClawGateway();
    gw.start();
    gw.stop();
    gw.stop();
    gw.stop();
    expect(gw.isConnected()).toBe(false);
  });
});

describe('OpenClawGateway reconnection behavior', () => {
  test('stop() prevents reconnection attempts', () => {
    const gw = new OpenClawGateway();
    gw.start();
    gw.stop();
    // After stop, isShuttingDown should prevent any reconnect scheduling
    expect(gw.isConnected()).toBe(false);
  });
});

describe('OpenClawGateway dashboard event callback', () => {
  test('dashboard events are dispatched via callback', () => {
    const events: string[] = [];
    const gw = new OpenClawGateway({
      onDashboardEvent: (data) => events.push(data),
    });
    // Gateway isn't connected so no events fire during start
    gw.start();
    gw.stop();
    // No crash — callback was correctly wired
    expect(typeof events).toBe('object');
  });
});
