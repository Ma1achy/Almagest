import { worldsNear, type Near, type NearRequest } from './worlds-near';

const port = globalThis as unknown as { onmessage(event: MessageEvent<NearRequest>): void; postMessage(data: Near): void };
port.onmessage = ({ data }) => port.postMessage(worldsNear(data.stars, data.how));
