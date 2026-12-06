import type { OrgId, RealtimeEvent } from "@repo/contracts";
import { formatSseFrame } from "./security.ts";

export interface RealtimeSubscriber {
  readonly id: string;
  readonly orgId: OrgId | null;
  readonly send: (event: RealtimeEvent) => void;
}

export interface RealtimeHub {
  publish(event: RealtimeEvent, targetOrgId?: OrgId): void;
  subscribe(orgId: OrgId | null, listener: (event: RealtimeEvent) => void): () => void;
  createSseResponse(request: Request, orgId: OrgId | null, once?: boolean): Response;
  recentEvents(orgId: OrgId | null): readonly RealtimeEvent[];
}

const MAX_RECENT_EVENTS = 50;

export function createRealtimeHub(): RealtimeHub {
  const subscribers = new Map<string, RealtimeSubscriber>();
  const recent: Array<{ readonly orgId: OrgId | null; readonly event: RealtimeEvent }> = [];
  let seq = 0;

  const publish = (event: RealtimeEvent, targetOrgId?: OrgId): void => {
    const resolvedOrg =
      targetOrgId ??
      ("orgId" in event ? event.orgId : null);
    recent.push({ orgId: resolvedOrg, event });
    if (recent.length > MAX_RECENT_EVENTS) {
      recent.splice(0, recent.length - MAX_RECENT_EVENTS);
    }
    for (const sub of subscribers.values()) {
      if (sub.orgId === null || resolvedOrg === null || sub.orgId === resolvedOrg) {
        sub.send(event);
      }
    }
  };

  const subscribe = (
    orgId: OrgId | null,
    listener: (event: RealtimeEvent) => void,
  ): (() => void) => {
    seq += 1;
    const id = `sub_${String(seq)}`;
    subscribers.set(id, { id, orgId, send: listener });
    return () => {
      subscribers.delete(id);
    };
  };

  const recentEvents = (orgId: OrgId | null): readonly RealtimeEvent[] =>
    recent
      .filter((item) => orgId === null || item.orgId === null || item.orgId === orgId)
      .map((item) => item.event);

  const createSseResponse = (request: Request, orgId: OrgId | null, once = false): Response => {
    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | null = null;
    let eventCounter = 0;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const enqueue = (event: RealtimeEvent): void => {
          eventCounter += 1;
          try {
            controller.enqueue(
              encoder.encode(formatSseFrame(event.type, event, String(eventCounter))),
            );
          } catch {
            if (unsubscribe) {
              unsubscribe();
              unsubscribe = null;
            }
          }
        };

        enqueue({ type: "heartbeat", ts: Date.now() });
        for (const item of recentEvents(orgId).slice(-10)) {
          enqueue(item);
        }
        if (once || request.signal.aborted) {
          controller.close();
          return;
        }
        unsubscribe = subscribe(orgId, enqueue);
        request.signal.addEventListener(
          "abort",
          () => {
            if (unsubscribe) {
              unsubscribe();
              unsubscribe = null;
            }
            try {
              controller.close();
            } catch {
              return;
            }
          },
          { once: true },
        );
      },
      cancel() {
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-content-type-options": "nosniff",
      },
    });
  };

  return {
    publish,
    subscribe,
    createSseResponse,
    recentEvents,
  };
}
