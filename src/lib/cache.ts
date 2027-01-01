import type { CallRecord, SmsMessage } from './types';

export const CACHE_REVALIDATE_MS = 5000;

export interface SmsListEntry {
  messages: SmsMessage[];
  nextId: number;
  at: number;
}

export interface CallListEntry {
  calls: CallRecord[];
  nextId: number;
  at: number;
}

export interface ThreadEntry {
  messages: SmsMessage[];
  at: number;
}

const smsLists = new Map<string, SmsListEntry>();
const threads = new Map<string, ThreadEntry>();
const callLists = new Map<string, CallListEntry>();

export function smsListKey(hostId: string, q: string, profileId: string): string {
  return `${hostId}|${q}|${profileId}`;
}

export function callListKey(hostId: string, profileId: string): string {
  return `${hostId}|${profileId}`;
}

export function threadKey(hostId: string, number: string): string {
  return `${hostId}|${number}`;
}

export function getSmsList(key: string): SmsListEntry | null {
  if (!key) return null;
  return smsLists.get(key) ?? null;
}

export function putSmsList(key: string, messages: SmsMessage[], nextId: number, fetchedAt?: number) {
  if (!key) return;
  const prev = smsLists.get(key);
  smsLists.set(key, { messages, nextId, at: fetchedAt ?? prev?.at ?? Date.now() });
}

export function getThread(key: string): ThreadEntry | null {
  if (!key) return null;
  return threads.get(key) ?? null;
}

export function putThread(key: string, messages: SmsMessage[], fetchedAt?: number) {
  if (!key) return;
  const prev = threads.get(key);
  threads.set(key, { messages, at: fetchedAt ?? prev?.at ?? Date.now() });
}

export function getCallList(key: string): CallListEntry | null {
  if (!key) return null;
  return callLists.get(key) ?? null;
}

export function putCallList(key: string, calls: CallRecord[], nextId: number, fetchedAt?: number) {
  if (!key) return;
  const prev = callLists.get(key);
  callLists.set(key, { calls, nextId, at: fetchedAt ?? prev?.at ?? Date.now() });
}

export function clearApiCaches() {
  smsLists.clear();
  threads.clear();
  callLists.clear();
}
