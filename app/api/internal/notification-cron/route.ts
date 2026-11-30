
import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { POST as runNotificationWorker } from '../notification-emails/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function respond(
  body: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret || !/^[a-f0-9]{64}$/.test(cronSecret)) {
    return respond({
      success: false,
      error: 'Scheduler configuration unavailable',
    }, 503);
  }

  const authorization =
    request.headers.get('authorization') || '';

  const expected = Buffer.from(
    `Bearer ${cronSecret}`,
    'utf8'
  );

  const supplied = Buffer.from(
    authorization,
    'utf8'
  );

  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  ) {
    return respond({
      success: false,
      error: 'Unauthorized',
    }, 401);
  }

  if (process.env.VERCEL_ENV !== 'production') {
    return respond({
      success: true,
      delivery_enabled: false,
      message: 'Scheduling is inactive outside production.',
    });
  }

  if (process.env.NOTIFICATION_EMAILS_ENABLED !== 'true') {
    return respond({
      success: true,
      delivery_enabled: false,
      message: 'Notification email delivery is disabled.',
    });
  }

  const workerSecret =
    process.env.NOTIFICATION_WORKER_SECRET?.trim();

  if (
    !workerSecret ||
    !/^[a-f0-9]{64}$/.test(workerSecret) ||
    workerSecret === cronSecret
  ) {
    return respond({
      success: false,
      error: 'Worker configuration unavailable',
    }, 503);
  }

  const workerRequest = new NextRequest(
    new URL(
      '/api/internal/notification-emails',
      request.url
    ),
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${workerSecret}`,
      },
    }
  );

  return runNotificationWorker(workerRequest);
}
