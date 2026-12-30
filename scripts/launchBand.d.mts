import type { IncomingMessage, ServerResponse } from 'node:http'

export function launchBand(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void>
